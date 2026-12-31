using System.Security.Cryptography;
using Azure.Core.Cryptography;
using Microsoft.AspNetCore.DataProtection;

namespace WebAPI.Accounts;

// Encrypts the 2FA keys and recovery codes stored in the database (claudePlans/16).
//
// ASP.NET Data Protection does it. Its keys are in the DataProtectionKeys table, each locked by an
// Azure Key Vault key that never leaves the vault (the Account:KeyVaultKey setting). Both kinds
// rotate, and everything encrypted names the key it needs, so older values stay readable.
// NEVER delete rows from DataProtectionKeys: the 2FA keys and recovery codes would be lost.
//
// Without the setting everything is stored readable. That is for local development. Elsewhere the
// account menu warns about it (see FindProblem), and Setup refuses to create a production account.
// It doesn't stop the app: reading events needs no login.
internal class LoginSecrets(IServiceProvider services, IConfiguration config, ILogger<LoginSecrets> logger)
{
    public const string VaultKeySetting = "Account:KeyVaultKey";

    // Marks an encrypted value, and which method made it.
    private const string Prefix = "dp1:";
    private static readonly byte[] TestKey = new byte[32];

    private readonly string? vaultKey = config[VaultKeySetting];
    private volatile bool vaultWorked;

    public bool UsesVault => !string.IsNullOrEmpty(vaultKey);

    // Set at startup, once no readable login key is left (SecretUpgrade). Until then Data
    // Protection may still use such a key, and whatever it encrypts is lost when it is dropped.
    public bool OldKeysAreGone { get; set; }

    public static bool IsEncrypted(string value) => value.StartsWith(Prefix, StringComparison.Ordinal);

    // `purpose` says what the value is and whose. Decrypting needs the same one, so an encrypted
    // value can't be moved to another account or field.
    public string Encrypt(string value, string purpose)
    {
        if (!UsesVault) return value;
        // Never readable on a server that is meant to have a vault.
        if (!OldKeysAreGone)
        {
            throw new CryptographicException("The login secrets haven't been encrypted with the Key Vault key yet. Restart the app once it works.");
        }
        return Prefix + Protector(purpose).Protect(value);
    }

    // Values from before the setting existed come back as they are.
    public string Decrypt(string value, string purpose)
        => IsEncrypted(value) ? Protector(purpose).Unprotect(value[Prefix.Length..]) : value;

    // Why the secrets are not protected as they should be, for people. Null when they are.
    // Asks the vault until it has worked once.
    public string? FindProblem()
    {
        if (!UsesVault) return "Login secrets are not encrypted: this server has no Account__KeyVaultKey setting.";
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
