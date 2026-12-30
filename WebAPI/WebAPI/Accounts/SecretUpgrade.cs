using Microsoft.EntityFrameworkCore;
using WebAPI.Models;

namespace WebAPI.Accounts;

// Runs at startup, before any login token is read. If Account:EncryptionKey was added after
// accounts were made, this brings the values already in the database up to date. Accounts keep
// working: same password, same authenticator app entry, same recovery codes.
internal class SecretUpgrade(HistoryProjectDbContext db, SecretCipher cipher, EncryptingUserStore store, ILogger<SecretUpgrade> logger)
{
    public async Task RunAsync()
    {
        if (!cipher.IsOn) return;

        try
        {
            // A key that was stored readable may have been copied, so it is dropped rather than
            // encrypted. That signs everyone out once.
            var keys = await db.DataProtectionKeys.ToListAsync();
            var readableKeys = keys.Where(x => x.Xml is null || !x.Xml.Contains(nameof(KeyRingDecryptor))).ToList();
            db.DataProtectionKeys.RemoveRange(readableKeys);

            var readableTokens = (await db.UserTokens.ToListAsync())
                .Where(x => x.Value is not null && !SecretCipher.IsEncrypted(x.Value)).ToList();
            foreach (var token in readableTokens)
            {
                var user = await db.Users.SingleAsync(x => x.Id == token.UserId);
                await store.SetTokenAsync(user, token.LoginProvider, token.Name, token.Value, default);
            }

            await db.SaveChangesAsync();
            if (readableKeys.Count + readableTokens.Count > 0)
            {
                logger.LogInformation("Encrypted {Tokens} account secrets and dropped {Keys} readable login keys",
                    readableTokens.Count, readableKeys.Count);
            }
        }
        catch (Exception ex)
        {
            // E.g. production before its migration is run. Reading events must keep working.
            logger.LogError(ex, "Could not encrypt the login secrets already in the database");
        }
    }
}
