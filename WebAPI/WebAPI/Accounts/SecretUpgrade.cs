using System.Security.Cryptography;
using Microsoft.AspNetCore.DataProtection.EntityFrameworkCore;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using WebAPI.Models;

namespace WebAPI.Accounts;

// Runs at startup, before any login key is read. If the server got a better way of encrypting
// since the login secrets were stored (none -> Account:EncryptionKey -> Account:KeyVaultKey), this
// moves them to it. Accounts keep working: same password, same authenticator app entry, same
// recovery codes.
internal class SecretUpgrade(HistoryProjectDbContext db, LoginSecrets secrets, ILogger<SecretUpgrade> logger)
{
    public async Task RunAsync()
    {
        var problem = secrets.FindProblem();
        if (problem is not null) logger.LogWarning("{Problem}", problem);

        try
        {
            var tokens = await db.UserTokens.Where(x => x.Value != null).ToListAsync();
            var oldKeys = (await db.DataProtectionKeys.ToListAsync()).Where(IsOutdated).ToList();
            // With a vault that doesn't work, everything stays as it is until a later start.
            if (problem is null || !secrets.UsesVault)
            {
                await MoveAsync([.. tokens.Where(IsOutdated)], oldKeys);
                oldKeys.Clear();
            }
            secrets.OldKeysAreGone = oldKeys.Count == 0;
            CheckKey(tokens.Find(x => LoginSecrets.IsEncrypted(x.Value!)));
        }
        catch (Exception ex)
        {
            // E.g. production before its migration is run. Reading events must keep working.
            logger.LogError(ex, "Could not check or encrypt the login secrets in the database");
        }
    }

    private bool IsOutdated(IdentityUserToken<Guid> token)
        => secrets.UsesVault ? !LoginSecrets.IsCurrent(token.Value!)
            : secrets.Encrypts && !LoginSecrets.IsEncrypted(token.Value!);

    // A login key that was stored readable, or locked with a key that could be copied.
    private bool IsOutdated(DataProtectionKey key)
    {
        bool lockedByVault = key.Xml?.Contains("AzureKeyVaultXmlDecryptor") == true;
        return secrets.UsesVault ? !lockedByVault
            : secrets.Encrypts && !lockedByVault && key.Xml?.Contains(nameof(KeyRingDecryptor)) != true;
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

    private async Task MoveAsync(List<IdentityUserToken<Guid>> outdated, List<DataProtectionKey> oldKeys)
    {
        // First, so that nothing changes if the old key is missing.
        var values = outdated.Select(x => secrets.Decrypt(x.Value!, Purpose(x))).ToList();

        // The old login keys may have been copied, so they are dropped rather than moved. That signs
        // everyone out once. It is saved before encrypting, which needs a new login key. If the app
        // stops in between, the next start finishes.
        db.DataProtectionKeys.RemoveRange(oldKeys);
        await db.SaveChangesAsync();
        secrets.OldKeysAreGone = true;

        foreach (var (token, value) in outdated.Zip(values))
        {
            token.Value = secrets.Encrypt(value, Purpose(token));
        }
        await db.SaveChangesAsync();

        if (oldKeys.Count + outdated.Count > 0)
        {
            logger.LogInformation("Encrypted {Tokens} account secrets and dropped {Keys} old login keys",
                outdated.Count, oldKeys.Count);
        }
    }

    private static string Purpose(IdentityUserToken<Guid> token) => EncryptingUserStore.Purpose(token.UserId, token.Name);
}
