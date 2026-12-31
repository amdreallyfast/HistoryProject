using Microsoft.AspNetCore.Identity;
using WebAPI.Models;

namespace WebAPI.Accounts;

// Counts tries at a password or code towards the lockout (see AccountSetup). A try is counted
// BEFORE it is checked, and taken back if it was right, so tries sent at the same moment can't all
// be checked before the first one is counted.
//
// The counting is safe between requests because of the account's ConcurrencyStamp: of two requests
// that read the same count, only one can save, and the other reads again.
internal class LoginAttempts(HistoryProjectDbContext db, UserManager<AppUser> users)
{
    // Requests that keep colliding for this long are not a person signing in.
    private const int MaxCollisions = 10;

    // False if the account is locked. The last try allowed locks it in advance.
    public Task<bool> TryBeginAsync(AppUser user)
        => SaveAsync(user, async () => await users.IsLockedOutAsync(user) ? null : await users.AccessFailedAsync(user));

    // The try was right: start counting from zero. False if the login changed while it was being
    // checked (e.g. a new password), or if there were too many collisions. Then it doesn't count.
    public Task<bool> SucceededAsync(AppUser user)
        => SaveAsync(user, async () =>
        {
            user.AccessFailedCount = 0;
            user.LockoutEnd = null;
            return await users.UpdateAsync(user);
        });

    // The try was neither right nor wrong: the password was right, but the code wasn't entered yet.
    // If another request saved meanwhile, the try just stays counted.
    public async Task TakeBackAsync(AppUser user)
    {
        // Locking sets the count to zero, so if this try locked the account, it was the last one.
        user.AccessFailedCount = user.AccessFailedCount == 0
            ? users.Options.Lockout.MaxFailedAccessAttempts - 1
            : user.AccessFailedCount - 1;
        user.LockoutEnd = null;
        if (!(await users.UpdateAsync(user)).Succeeded) await db.Entry(user).ReloadAsync();
    }

    // Runs `change`, again on fresh data if another request saved first. False if it returned null
    // or never got through, or if the password or 2FA was changed by the other request.
    private async Task<bool> SaveAsync(AppUser user, Func<Task<IdentityResult?>> change)
    {
        var stamp = user.SecurityStamp;
        for (int i = 0; i < MaxCollisions; i++)
        {
            if (await change() is not { } result) return false;
            if (result.Succeeded) return true;
            await db.Entry(user).ReloadAsync();
            if (user.SecurityStamp != stamp) return false;
        }
        return false;
    }
}
