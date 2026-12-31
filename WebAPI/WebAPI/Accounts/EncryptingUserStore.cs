using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Identity.EntityFrameworkCore;
using WebAPI.Models;

namespace WebAPI.Accounts;

// Identity keeps the 2FA key and the recovery codes as "tokens" of the user, readable by default.
// This store encrypts them on the way into the database and decrypts them on the way out.
internal class EncryptingUserStore(HistoryProjectDbContext db, LoginSecrets secrets, IdentityErrorDescriber? describer = null)
    : UserStore<AppUser, IdentityRole<Guid>, HistoryProjectDbContext, Guid>(db, describer)
{
    public override Task SetTokenAsync(
        AppUser user, string loginProvider, string name, string? value, CancellationToken cancellationToken)
        => base.SetTokenAsync(user, loginProvider, name,
            value is null ? null : secrets.Encrypt(value, Purpose(user.Id, name)), cancellationToken);

    public override async Task<string?> GetTokenAsync(
        AppUser user, string loginProvider, string name, CancellationToken cancellationToken)
        => await base.GetTokenAsync(user, loginProvider, name, cancellationToken) is { } stored
            ? secrets.Decrypt(stored, Purpose(user.Id, name))
            : null;

    public static string Purpose(Guid userId, string name) => $"user {userId} {name}";
}
