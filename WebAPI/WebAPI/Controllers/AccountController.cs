using System.Security.Cryptography;
using System.Text;
using Microsoft.AspNetCore.Authentication.BearerToken;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using WebAPI.Accounts;
using WebAPI.ModelDTOs;
using WebAPI.Models;

namespace WebAPI.Controllers
{
    // Login, 2FA and the one-time creation of the owner's account (claudePlans/15).
    //
    // Login, Refresh and TwoFactor/Enable answer with ASP.NET's bearer token response, whose names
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

        // Creates the owner's account. Works only while there are no accounts, and only for someone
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
            var cipher = services.GetRequiredService<SecretCipher>();
            if (environment.IsProduction() && !cipher.IsOn)
            {
                return StatusCode(StatusCodes.Status403Forbidden, new AccountError("NoEncryptionKey",
                    $"Account setup is off: set Account__EncryptionKey (at least {SecretCipher.MinKeyLength} random characters) on the server first."));
            }
            if (!CryptographicOperations.FixedTimeEquals(
                SHA256.HashData(Encoding.UTF8.GetBytes(request.SetupCode)),
                SHA256.HashData(Encoding.UTF8.GetBytes(expectedCode))))
            {
                return StatusCode(StatusCodes.Status403Forbidden,
                    new AccountError("WrongSetupCode", "That setup code is not correct."));
            }
            if (await users.Users.AnyAsync())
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
            // An unknown email and a wrong password get the same answer.
            var wrongLogin = Unauthorized(new AccountError("WrongLogin", "The email or password is not correct."));

            var user = await users.FindByEmailAsync(request.Email);
            if (user is null)
            {
                return wrongLogin;
            }

            var passwordCheck = await signIn.CheckPasswordSignInAsync(user, request.Password, lockoutOnFailure: true);
            if (passwordCheck.IsLockedOut)
            {
                return LockedOut();
            }
            if (!passwordCheck.Succeeded)
            {
                return wrongLogin;
            }

            if (await users.GetTwoFactorEnabledAsync(user))
            {
                if (string.IsNullOrWhiteSpace(request.TwoFactorCode) && string.IsNullOrWhiteSpace(request.RecoveryCode))
                {
                    return Unauthorized(new AccountError("RequiresTwoFactor", "Enter the code from your authenticator app."));
                }

                var codeIsRight = string.IsNullOrWhiteSpace(request.TwoFactorCode)
                    ? (await users.RedeemTwoFactorRecoveryCodeAsync(user, request.RecoveryCode!.Trim())).Succeeded
                    : await IsAuthenticatorCodeAsync(user, request.TwoFactorCode);
                if (!codeIsRight)
                {
                    await users.AccessFailedAsync(user);
                    return await users.IsLockedOutAsync(user)
                        ? LockedOut()
                        : Unauthorized(new AccountError("WrongCode", "That code is not correct."));
                }
                await users.ResetAccessFailedCountAsync(user);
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
        public async Task<ActionResult<AccountInfo>> Me()
        {
            var user = await users.GetUserAsync(User);
            if (user is null)
            {
                return Unauthorized();
            }
            return Ok(new AccountInfo(
                user.Email!,
                user.DisplayName,
                await users.IsInRoleAsync(user, AccountSetup.AdminRole),
                user.TwoFactorEnabled,
                await users.CountRecoveryCodesAsync(user)));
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

            var result = await users.SetTwoFactorEnabledAsync(user, true);
            if (!result.Succeeded)
            {
                throw new InvalidOperationException(
                    $"Could not turn on 2FA: {string.Join(" ", result.Errors.Select(x => x.Description))}");
            }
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
                return Conflict(new AccountError("TwoFactorOff", "Turn on two-factor sign-in first."));
            }
            var codes = await users.GenerateNewTwoFactorRecoveryCodesAsync(user, RecoveryCodeCount)
                ?? throw new InvalidOperationException("Could not make recovery codes.");
            return Ok(new RecoveryCodes(codes.ToList()));
        }

        // Apps show codes as "123 456", so spaces and dashes are allowed.
        private Task<bool> IsAuthenticatorCodeAsync(AppUser user, string code)
            => users.VerifyTwoFactorTokenAsync(
                user,
                users.Options.Tokens.AuthenticatorTokenProvider,
                code.Replace(" ", "").Replace("-", ""));

        private async Task<ActionResult> IssueTokensAsync(AppUser user)
            => SignIn(await signIn.CreateUserPrincipalAsync(user), IdentityConstants.BearerScheme);

        private ActionResult LockedOut()
            => Unauthorized(new AccountError("LockedOut", "Too many wrong attempts. Try again in a few minutes."));

        private ActionResult TwoFactorAlreadyOn()
            => Conflict(new AccountError("TwoFactorAlreadyOn", "Two-factor sign-in is already on."));
    }
}
