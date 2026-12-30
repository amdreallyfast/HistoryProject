using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using WebAPI.Models;

namespace WebAPI.Accounts;

// Creates accounts. There is no sign-up: the only callers are the one-time Setup endpoint and the
// Development account.
internal class AccountCreator(
    HistoryProjectDbContext db,
    UserManager<AppUser> users,
    RoleManager<IdentityRole<Guid>> roles)
{
    // Development only, and only ever created in the local database.
    public const string DevEmail = "dev@localhost";
    public const string DevPassword = "local-development";

    public async Task<IdentityResult> CreateAdminAsync(string email, string password, string displayName)
    {
        // All or nothing: a half-made account would block Setup, which only works with none.
        // The execution strategy is needed because retries are on (see Program.cs).
        return await db.Database.CreateExecutionStrategy().ExecuteAsync(async () =>
        {
            db.ChangeTracker.Clear();
            await using var transaction = await db.Database.BeginTransactionAsync();

            if (!await roles.RoleExistsAsync(AccountSetup.AdminRole))
            {
                var roleResult = await roles.CreateAsync(new IdentityRole<Guid>(AccountSetup.AdminRole));
                if (!roleResult.Succeeded) return roleResult;
            }

            var user = new AppUser { UserName = email, Email = email, DisplayName = displayName };
            var result = await users.CreateAsync(user, password);
            if (!result.Succeeded) return result;

            // The 2FA key is made now because making one changes the security stamp, which would
            // end the login of someone halfway through setting up 2FA.
            result = await users.ResetAuthenticatorKeyAsync(user);
            if (!result.Succeeded) return result;

            result = await users.AddToRoleAsync(user, AccountSetup.AdminRole);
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
}
