using System.Security.Cryptography;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using WebAPI.Models;

namespace WebAPI.Accounts;

// Runs at startup, before any login key is read. If Account:EncryptionKey was added after accounts
// were made, this encrypts what is already in the database. Accounts keep working: same password,
// same authenticator app entry, same recovery codes.
internal class SecretUpgrade(HistoryProjectDbContext db, SecretCipher cipher, ILogger<SecretUpgrade> logger)
{
    public async Task RunAsync()
    {
        if (cipher.Problem is { } problem) logger.LogWarning("{Problem}", problem);

        try
        {
            var tokens = await db.UserTokens.Where(x => x.Value != null).ToListAsync();
            CheckKey(tokens.Find(x => SecretCipher.IsEncrypted(x.Value!)));
            if (cipher.IsOn) await EncryptAsync([.. tokens.Where(x => !SecretCipher.IsEncrypted(x.Value!))]);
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
            cipher.Decrypt(encrypted.Value!, EncryptingUserStore.Purpose(encrypted.UserId, encrypted.Name));
        }
        catch (CryptographicException ex)
        {
            logger.LogError(ex, "Account:EncryptionKey is not the one the login secrets were encrypted with. Signing in with 2FA fails until it is restored");
        }
    }

    private async Task EncryptAsync(List<IdentityUserToken<Guid>> readableTokens)
    {
        // A login key that was stored readable may have been copied, so it is dropped rather than
        // encrypted. That signs everyone out once.
        var readableKeys = (await db.DataProtectionKeys.ToListAsync())
            .Where(x => x.Xml?.Contains(nameof(KeyRingDecryptor)) != true).ToList();
        db.DataProtectionKeys.RemoveRange(readableKeys);

        foreach (var token in readableTokens)
        {
            token.Value = cipher.Encrypt(token.Value!, EncryptingUserStore.Purpose(token.UserId, token.Name));
        }

        await db.SaveChangesAsync();
        if (readableKeys.Count + readableTokens.Count > 0)
        {
            logger.LogInformation("Encrypted {Tokens} account secrets and dropped {Keys} readable login keys",
                readableTokens.Count, readableKeys.Count);
        }
    }
}
