using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using WebAPI.Models;

namespace WebAPI.Accounts;

// Creates accounts. There is no sign-up: the only callers are the one-time Setup endpoint, the
// Development account and the test site's account for the live tests.
internal class AccountCreator(
    HistoryProjectDbContext db,
    UserManager<AppUser> users,
    RoleManager<IdentityRole<Guid>> roles,
    ILogger<AccountCreator> logger)
{
    // Development only, and only ever created in the local database.
    public const string DevEmail = "dev@localhost";
    public const string DevPassword = "local-development";

    // Test site only. LiveE2ETests signs in with it.
    public const string LiveTestEmail = "e2e@historyproject.test";

    public Task<IdentityResult> CreateAdminAsync(string email, string password, string displayName)
        => CreateAsync(email, password, displayName, AccountSetup.AdminRole);

    private async Task<IdentityResult> CreateAsync(string email, string password, string displayName, string role)
    {
        // All or nothing: a half-made account would block Setup, which only works with none.
        // The execution strategy is needed because retries are on (see Program.cs).
        return await db.Database.CreateExecutionStrategy().ExecuteAsync(async () =>
        {
            db.ChangeTracker.Clear();
            await using var transaction = await db.Database.BeginTransactionAsync();

            if (!await roles.RoleExistsAsync(role))
            {
                var roleResult = await roles.CreateAsync(new IdentityRole<Guid>(role));
                if (!roleResult.Succeeded) return roleResult;
            }

            var user = new AppUser { UserName = email, Email = email, DisplayName = displayName };
            var result = await users.CreateAsync(user, password);
            if (!result.Succeeded) return result;

            // The 2FA key is made now because making one changes the security stamp, which would
            // end the login of someone halfway through setting up 2FA.
            result = await users.ResetAuthenticatorKeyAsync(user);
            if (!result.Succeeded) return result;

            result = await users.AddToRoleAsync(user, role);
            if (!result.Succeeded) return result;

            await transaction.CommitAsync();
            return result;
        });
    }

    public async Task EnsureDevAccountAsync()
    {
        if (await users.FindByEmailAsync(DevEmail) is not null) return;

        var result = await CreateAdminAsync(DevEmail, DevPassword, "amdreallyfast");
        if (!result.Succeeded)
        {
            throw new InvalidOperationException(
                $"Could not create the development account: {string.Join(" ", result.Errors.Select(x => x.Description))}");
        }
    }

    // Makes the account match the Account:E2EPassword setting. A problem here is logged rather
    // than thrown: it should fail the live tests, not take down the test site.
    public async Task EnsureLiveTestAccountAsync(string? password)
    {
        // It has no 2FA, so the password has to be a strong one.
        if (password is null || password.Length < 20)
        {
            logger.LogWarning("No live test account: Account:E2EPassword is not set, or is shorter than 20 characters");
            return;
        }

        try
        {
            var user = await users.FindByEmailAsync(LiveTestEmail);
            if (user is null)
            {
                Check(await CreateAsync(LiveTestEmail, password, "e2e", AccountSetup.LiveTestRole));
            }
            else if (!await users.CheckPasswordAsync(user, password))
            {
                Check(await users.ResetPasswordAsync(user, await users.GeneratePasswordResetTokenAsync(user), password));
                // Tries with the new password while the previous app still ran must not lock it.
                Check(await users.SetLockoutEndDateAsync(user, null));
                Check(await users.ResetAccessFailedCountAsync(user));
            }
        }
        catch (Exception ex)
        {
            logger.LogError(ex, "Could not set up the live test account");
        }

        static void Check(IdentityResult result)
        {
            if (!result.Succeeded)
            {
                throw new InvalidOperationException(string.Join(" ", result.Errors.Select(x => x.Description)));
            }
        }
    }
}
