using System.Security.Cryptography;
using Azure.Core.Cryptography;
using Microsoft.AspNetCore.DataProtection;

namespace WebAPI.Accounts;

// Encrypts the 2FA keys and recovery codes stored in the database (claudePlans/16).
//
// With the Account:KeyVaultKey setting, ASP.NET Data Protection does it. Its keys are in the
// DataProtectionKeys table, each locked by an Azure Key Vault key that never leaves the vault. Both
// kinds rotate, and everything encrypted names the key it needs, so older values stay readable.
// NEVER delete rows from DataProtectionKeys: the 2FA keys and recovery codes would be lost.
//
// Without it, SecretCipher and its static key are used, as before. That is only for a server that
// hasn't moved to Key Vault yet, and for local development, which has neither.
internal class LoginSecrets(
    SecretCipher oldCipher, IServiceProvider services, IConfiguration config, ILogger<LoginSecrets> logger)
{
    public const string VaultKeySetting = "Account:KeyVaultKey";

    // Marks a value encrypted by Data Protection.
    private const string Prefix = "dp1:";
    private static readonly byte[] TestKey = new byte[32];

    private readonly string? vaultKey = config[VaultKeySetting];
    private volatile bool vaultWorked;

    public bool UsesVault => !string.IsNullOrEmpty(vaultKey);

    // Set at startup, once no login key from before the vault is left (SecretUpgrade). Until then
    // Data Protection may still use such a key, and whatever it encrypts is lost when it is dropped.
    public bool OldKeysAreGone { get; set; }

    public bool Encrypts => UsesVault || oldCipher.IsOn;

    public static bool IsEncrypted(string value) => IsCurrent(value) || SecretCipher.IsEncrypted(value);
    public static bool IsCurrent(string value) => value.StartsWith(Prefix, StringComparison.Ordinal);

    // `purpose` says what the value is and whose. Decrypting needs the same one, so an encrypted
    // value can't be moved to another account or field.
    public string Encrypt(string value, string purpose)
    {
        if (UsesVault && OldKeysAreGone) return Prefix + Protector(purpose).Protect(value);
        // Never readable on a server that is meant to have a vault.
        if (UsesVault && !oldCipher.IsOn)
        {
            throw new CryptographicException("The login secrets haven't been moved to the Key Vault key yet. Restart the app once it works.");
        }
        return oldCipher.Encrypt(value, purpose);
    }

    public string Decrypt(string value, string purpose)
        => IsCurrent(value) ? Protector(purpose).Unprotect(value[Prefix.Length..]) : oldCipher.Decrypt(value, purpose);

    // Why the secrets are not protected as they should be, for people. Null when they are.
    // Asks the vault until it has worked once.
    public string? FindProblem()
    {
        if (!UsesVault) return oldCipher.Problem;
        if (vaultWorked) return null;
        try
        {
            var key = services.GetRequiredService<IKeyEncryptionKeyResolver>().Resolve(vaultKey!);
            var locked = key.WrapKey("RSA-OAEP", TestKey);
            if (!CryptographicOperations.FixedTimeEquals(key.UnwrapKey("RSA-OAEP", locked), TestKey))
            {
                throw new CryptographicException("Key Vault returned something else than what was locked.");
            }
            vaultWorked = true;
            return null;
        }
        catch (Exception ex)
        {
            logger.LogError(ex, "The Key Vault key in Account__KeyVaultKey can't be used");
            return "The Key Vault key in the Account__KeyVaultKey setting can't be used. The server's log says why.";
        }
    }

    // Looked up when needed: creating it reads the options that decide how its keys are locked.
    private IDataProtector Protector(string purpose)
        => services.GetRequiredService<IDataProtectionProvider>().CreateProtector("HistoryProject.LoginSecrets", purpose);
}
