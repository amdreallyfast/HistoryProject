using System.Security.Cryptography;
using Microsoft.AspNetCore.DataProtection.EntityFrameworkCore;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using WebAPI.Models;

namespace WebAPI.Accounts;

// Runs at startup, before any login key is read. If Account:KeyVaultKey was added after accounts
// were made, this encrypts what is already in the database. Accounts keep working: same password,
// same authenticator app entry, same recovery codes.
internal class SecretUpgrade(HistoryProjectDbContext db, LoginSecrets secrets, ILogger<SecretUpgrade> logger)
{
    public async Task RunAsync()
    {
        var problem = secrets.FindProblem();
        if (problem is not null) logger.LogWarning("{Problem}", problem);

        try
        {
            var tokens = await db.UserTokens.Where(x => x.Value != null).ToListAsync();
            if (secrets.UsesVault)
            {
                var readableKeys = (await db.DataProtectionKeys.ToListAsync())
                    .Where(x => x.Xml?.Contains("AzureKeyVaultXmlDecryptor") != true).ToList();
                // With a vault that doesn't work, everything stays as it is until a later start.
                if (problem is null)
                {
                    await EncryptAsync([.. tokens.Where(x => !LoginSecrets.IsEncrypted(x.Value!))], readableKeys);
                }
                else
                {
                    secrets.OldKeysAreGone = readableKeys.Count == 0;
                }
            }
            CheckKey(tokens.Find(x => LoginSecrets.IsEncrypted(x.Value!)));
        }
        catch (Exception ex)
        {
            // E.g. production before its migration is run. Reading events must keep working.
            logger.LogError(ex, "Could not check or encrypt the login secrets in the database");
        }
    }

    private void CheckKey(IdentityUserToken<Guid>? encrypted)
    {
        if (encrypted is null) return;
        try
        {
            secrets.Decrypt(encrypted.Value!, Purpose(encrypted));
        }
        catch (CryptographicException ex)
        {
            logger.LogError(ex, "The login secrets can't be decrypted with this server's key. Signing in with 2FA fails until the right one is restored");
        }
    }

    private async Task EncryptAsync(List<IdentityUserToken<Guid>> readableTokens, List<DataProtectionKey> readableKeys)
    {
        // A login key that was stored readable may have been copied, so it is dropped rather than
        // encrypted. That signs everyone out once. It is saved before encrypting, which needs a new
        // login key. If the app stops in between, the next start finishes.
        db.DataProtectionKeys.RemoveRange(readableKeys);
        await db.SaveChangesAsync();
        secrets.OldKeysAreGone = true;

        foreach (var token in readableTokens)
        {
            token.Value = secrets.Encrypt(token.Value!, Purpose(token));
        }
        await db.SaveChangesAsync();

        if (readableKeys.Count + readableTokens.Count > 0)
        {
            logger.LogInformation("Encrypted {Tokens} account secrets and dropped {Keys} readable login keys",
                readableTokens.Count, readableKeys.Count);
        }
    }

    private static string Purpose(IdentityUserToken<Guid> token) => EncryptingUserStore.Purpose(token.UserId, token.Name);
}
