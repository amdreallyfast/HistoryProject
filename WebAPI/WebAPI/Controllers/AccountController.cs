using System.Security.Cryptography;
using System.Text;
using Microsoft.AspNetCore.Authentication.BearerToken;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Options;
using WebAPI.Accounts;
using WebAPI.ModelDTOs;
using WebAPI.Models;

namespace WebAPI.Controllers
{
    // Login, 2FA and the one-time creation of the owner's account (claudePlans/15).
    //
    // Login, Refresh and everything that ends the older logins answer with ASP.NET's bearer token response, whose names
    // are camelCase unlike the rest of the API: accessToken, expiresIn, refreshToken, tokenType.
    [Route("api/[controller]")]
    [ApiController]
    public class AccountController : ControllerBase
    {
        private const string AuthenticatorIssuer = "HistoryProject";
        private const int MinSetupCodeLength = 20;
        private const int RecoveryCodeCount = 10;

        private readonly UserManager<AppUser> users;
        private readonly SignInManager<AppUser> signIn;
        private readonly IServiceProvider services;
        private readonly IConfiguration config;
        private readonly IWebHostEnvironment environment;

        public AccountController(
            UserManager<AppUser> users,
            SignInManager<AppUser> signIn,
            IServiceProvider services,
            IConfiguration config,
            IWebHostEnvironment environment)
        {
            this.users = users;
            this.signIn = signIn;
            this.services = services;
            this.config = config;
            this.environment = environment;
        }

        // Creates the owner's account. Works only while there is no admin account, and only for someone
        // who knows Account:SetupCode, a setting on the server. Remove the setting afterwards.
        [Route("Setup")]
        [HttpPost]
        public async Task<ActionResult> Setup(SetupRequest request)
        {
            var expectedCode = config["Account:SetupCode"];
            if (string.IsNullOrEmpty(expectedCode))
            {
                return StatusCode(StatusCodes.Status403Forbidden, new AccountError("SetupDisabled",
                    "Account setup is off: this server has no Account__SetupCode setting. If you added it, check that it was applied and that the app restarted."));
            }
            if (expectedCode.Length < MinSetupCodeLength)
            {
                return StatusCode(StatusCodes.Status403Forbidden, new AccountError("SetupCodeTooShort",
                    $"Account setup is off: the server's Account__SetupCode setting is shorter than {MinSetupCodeLength} characters."));
            }
            if (environment.IsProduction() && services.GetRequiredService<SecretCipher>().Problem is { } problem)
            {
                return StatusCode(StatusCodes.Status403Forbidden,
                    new AccountError("NoEncryptionKey", $"Account setup is off. {problem}"));
            }
            if (!CryptographicOperations.FixedTimeEquals(
                SHA256.HashData(Encoding.UTF8.GetBytes(request.SetupCode)),
                SHA256.HashData(Encoding.UTF8.GetBytes(expectedCode))))
            {
                return StatusCode(StatusCodes.Status403Forbidden,
                    new AccountError("WrongSetupCode", "That setup code is not correct."));
            }
            // Not "no accounts at all": the test site also has the live tests' account.
            if ((await users.GetUsersInRoleAsync(AccountSetup.AdminRole)).Count > 0)
            {
                return Conflict(new AccountError("AlreadySetUp", "An account already exists."));
            }

            var result = await services.GetRequiredService<AccountCreator>()
                .CreateAdminAsync(request.Email, request.Password, request.DisplayName);
            if (!result.Succeeded)
            {
                return UnprocessableEntity(new AccountError("InvalidAccount",
                    string.Join(" ", result.Errors.Select(x => x.Description))));
            }
            return Ok();
        }

        [Route("Login")]
        [HttpPost]
        public async Task<ActionResult> Login(LoginRequest request)
        {
            var user = await users.FindByEmailAsync(request.Email);
            if (user is null)
            {
                return Unauthorized(WrongLogin()); // the same answer as for a wrong password
            }

            if (await CheckLoginAsync(user, request.Password, request.TwoFactorCode, request.RecoveryCode) is { } error)
            {
                return Unauthorized(error);
            }
            return await IssueTokensAsync(user);
        }

        // Trades a refresh token for new tokens. The new refresh token lasts the full inactivity
        // limit again, which is what keeps a regular visitor signed in.
        [Route("Refresh")]
        [HttpPost]
        public async Task<ActionResult> Refresh(
            RefreshRequest request,
            [FromServices] IOptionsMonitor<BearerTokenOptions> bearerOptions,
            [FromServices] TimeProvider clock)
        {
            var ticket = bearerOptions.Get(IdentityConstants.BearerScheme)
                .RefreshTokenProtector.Unprotect(request.RefreshToken);

            // The security stamp check rejects tokens from before a password or 2FA change.
            if (ticket?.Properties.ExpiresUtc is not { } expires
                || clock.GetUtcNow() >= expires
                || await signIn.ValidateSecurityStampAsync(ticket.Principal) is not { } user)
            {
                return Unauthorized(new AccountError("LoginExpired", "Please sign in again."));
            }
            return await IssueTokensAsync(user);
        }

        [Route("Me")]
        [HttpGet]
        [Authorize]
        public async Task<ActionResult<AccountInfo>> Me([FromServices] IAuthorizationService authorization)
        {
            var user = await users.GetUserAsync(User);
            if (user is null)
            {
                return Unauthorized();
            }
            var isAdmin = await users.IsInRoleAsync(user, AccountSetup.AdminRole);
            return Ok(new AccountInfo(
                user.Email!,
                user.DisplayName,
                isAdmin,
                (await authorization.AuthorizeAsync(User, AccountSetup.CanEdit)).Succeeded,
                user.TwoFactorEnabled,
                await users.CountRecoveryCodesAsync(user),
                isAdmin && !environment.IsDevelopment() ? services.GetRequiredService<SecretCipher>().Problem : null));
        }

        // The key to add to an authenticator app. 2FA is off until Enable gets a code made with it.
        [Route("TwoFactor/Setup")]
        [HttpPost]
        [Authorize]
        public async Task<ActionResult<TwoFactorSetupInfo>> TwoFactorSetup()
        {
            var user = await users.GetUserAsync(User);
            if (user is null)
            {
                return Unauthorized();
            }
            // The key is a secret. Once it's in use, a stolen token must not be able to read it.
            if (user.TwoFactorEnabled)
            {
                return TwoFactorAlreadyOn();
            }

            var key = await users.GetAuthenticatorKeyAsync(user)
                ?? throw new InvalidOperationException("The account has no authenticator key; AccountCreator should have made one.");

            // Named per environment, so test and production are told apart in the app.
            var issuer = environment.IsProduction()
                ? AuthenticatorIssuer
                : $"{AuthenticatorIssuer} {environment.EnvironmentName}";
            var uri = $"otpauth://totp/{Uri.EscapeDataString(issuer)}:{Uri.EscapeDataString(user.Email!)}"
                + $"?secret={key}&issuer={Uri.EscapeDataString(issuer)}&digits=6";
            return Ok(new TwoFactorSetupInfo(key, uri));
        }

        // Turns 2FA on. That ends every existing login, so new tokens are returned for this one.
        [Route("TwoFactor/Enable")]
        [HttpPost]
        [Authorize]
        public async Task<ActionResult> EnableTwoFactor(EnableTwoFactorRequest request)
        {
            var user = await users.GetUserAsync(User);
            if (user is null)
            {
                return Unauthorized();
            }
            if (user.TwoFactorEnabled)
            {
                return TwoFactorAlreadyOn();
            }
            if (!await IsAuthenticatorCodeAsync(user, request.Code))
            {
                return UnprocessableEntity(new AccountError("WrongCode", "That code is not correct."));
            }

            ThrowIfFailed(await users.SetTwoFactorEnabledAsync(user, true));
            return await IssueTokensAsync(user);
        }

        // Makes new one-time recovery codes and cancels the old ones. They can't be shown again.
        [Route("TwoFactor/RecoveryCodes")]
        [HttpPost]
        [Authorize]
        public async Task<ActionResult<RecoveryCodes>> NewRecoveryCodes()
        {
            var user = await users.GetUserAsync(User);
            if (user is null)
            {
                return Unauthorized();
            }
            if (!user.TwoFactorEnabled)
            {
                return Conflict(TwoFactorOff());
            }
            var codes = await users.GenerateNewTwoFactorRecoveryCodesAsync(user, RecoveryCodeCount)
                ?? throw new InvalidOperationException("Could not make recovery codes.");
            return Ok(new RecoveryCodes(codes.ToList()));
        }

        // Changing the password ends every other login, so new tokens are returned for this one.
        [Route("Password")]
        [HttpPost]
        [Authorize]
        public async Task<ActionResult> ChangePassword(ChangePasswordRequest request)
        {
            var user = await users.GetUserAsync(User);
            if (user is null)
            {
                return Unauthorized();
            }
            // Counts wrong tries, unlike ChangePasswordAsync: someone at an unlocked computer
            // shouldn't be able to guess the password here.
            if (await CheckPasswordAsync(user, request.CurrentPassword, "WrongPassword", "The current password is not correct.") is { } error)
            {
                return UnprocessableEntity(error);
            }
            var result = await users.ChangePasswordAsync(user, request.CurrentPassword, request.NewPassword);
            if (!result.Succeeded)
            {
                return UnprocessableEntity(new AccountError("InvalidPassword",
                    string.Join(" ", result.Errors.Select(x => x.Description))));
            }
            return await IssueTokensAsync(user);
        }

        // Turns 2FA off and throws away its key and recovery codes, to set it up again on another
        // phone. Asks for the whole login: a stolen token must not be enough to replace the phone.
        [Route("TwoFactor/Reset")]
        [HttpPost]
        [Authorize]
        public async Task<ActionResult> ResetTwoFactor(ResetTwoFactorRequest request)
        {
            var user = await users.GetUserAsync(User);
            if (user is null)
            {
                return Unauthorized();
            }
            if (!user.TwoFactorEnabled)
            {
                return Conflict(TwoFactorOff());
            }
            if (await CheckLoginAsync(user, request.Password, request.TwoFactorCode, request.RecoveryCode) is { } error)
            {
                return UnprocessableEntity(error.Error == "WrongLogin"
                    ? new AccountError("WrongPassword", "The password is not correct.")
                    : error);
            }

            // Off first: stopping halfway then leaves an account that can sign in and set it up again.
            ThrowIfFailed(await users.SetTwoFactorEnabledAsync(user, false));
            ThrowIfFailed(await users.ResetAuthenticatorKeyAsync(user));
            await users.GenerateNewTwoFactorRecoveryCodesAsync(user, 0);
            return await IssueTokensAsync(user);
        }

        // Ends every other login; this one goes on with the tokens returned. The others can't renew
        // any more, so they stop at the latest when their access token runs out, within the hour.
        [Route("SignOutOthers")]
        [HttpPost]
        [Authorize]
        public async Task<ActionResult> SignOutOthers()
        {
            var user = await users.GetUserAsync(User);
            if (user is null)
            {
                return Unauthorized();
            }
            ThrowIfFailed(await users.UpdateSecurityStampAsync(user));
            return await IssueTokensAsync(user);
        }

        // The password, and the code if 2FA is on. Null if they are right. Wrong tries count
        // towards the lockout.
        private async Task<AccountError?> CheckLoginAsync(AppUser user, string password, string? twoFactorCode, string? recoveryCode)
        {
            if (await CheckPasswordAsync(user, password, WrongLogin().Error, WrongLogin().Message) is { } error)
            {
                return error;
            }
            if (!await users.GetTwoFactorEnabledAsync(user))
            {
                return null;
            }
            if (string.IsNullOrWhiteSpace(twoFactorCode) && string.IsNullOrWhiteSpace(recoveryCode))
            {
                return new AccountError("RequiresTwoFactor", "Enter the code from your authenticator app.");
            }

            var codeIsRight = string.IsNullOrWhiteSpace(twoFactorCode)
                ? (await users.RedeemTwoFactorRecoveryCodeAsync(user, recoveryCode!.Trim())).Succeeded
                : await IsAuthenticatorCodeAsync(user, twoFactorCode);
            if (!codeIsRight)
            {
                await users.AccessFailedAsync(user);
                return await users.IsLockedOutAsync(user)
                    ? LockedOut()
                    : new AccountError("WrongCode", "That code is not correct.");
            }
            await users.ResetAccessFailedCountAsync(user);
            return null;
        }

        private async Task<AccountError?> CheckPasswordAsync(AppUser user, string password, string wrongError, string wrongMessage)
        {
            var check = await signIn.CheckPasswordSignInAsync(user, password, lockoutOnFailure: true);
            if (check.IsLockedOut)
            {
                return LockedOut();
            }
            return check.Succeeded ? null : new AccountError(wrongError, wrongMessage);
        }

        private static void ThrowIfFailed(IdentityResult result)
        {
            if (!result.Succeeded)
            {
                throw new InvalidOperationException(
                    $"Could not change the account: {string.Join(" ", result.Errors.Select(x => x.Description))}");
            }
        }

        // Apps show codes as "123 456", so spaces and dashes are allowed.
        private Task<bool> IsAuthenticatorCodeAsync(AppUser user, string code)
            => users.VerifyTwoFactorTokenAsync(
                user,
                users.Options.Tokens.AuthenticatorTokenProvider,
                code.Replace(" ", "").Replace("-", ""));

        private async Task<ActionResult> IssueTokensAsync(AppUser user)
            => SignIn(await signIn.CreateUserPrincipalAsync(user), IdentityConstants.BearerScheme);

        private static AccountError WrongLogin()
            => new("WrongLogin", "The email or password is not correct.");

        private static AccountError LockedOut()
            => new("LockedOut", "Too many wrong attempts. Try again in a few minutes.");

        private static AccountError TwoFactorOff()
            => new("TwoFactorOff", "Turn on two-factor sign-in first.");

        private ActionResult TwoFactorAlreadyOn()
            => Conflict(new AccountError("TwoFactorAlreadyOn", "Two-factor sign-in is already on."));
    }
}
