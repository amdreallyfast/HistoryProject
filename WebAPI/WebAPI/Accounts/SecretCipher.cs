using System.Security.Cryptography;
using System.Text;

namespace WebAPI.Accounts;

// The old way, replaced by a Key Vault key (LoginSecrets). To be removed once no server uses it.
//
// Encrypts what must not be readable in the database: 2FA keys, recovery codes, and the keys that
// encrypt login tokens (claudePlans/15, D8). The key is the Account:EncryptionKey setting, so a
// copy of the database is not enough to sign in.
//
// Without a usable setting everything is stored readable, as before it existed. That is for local
// development. Elsewhere the account menu warns about it (see Problem), and Setup refuses to
// create a production account. It doesn't stop the app: reading events needs no login.
internal class SecretCipher
{
    public const int MinKeyLength = 32;
    // Marks an encrypted value, and which method made it.
    private const string Prefix = "enc1:";

    private readonly byte[]? key;

    public SecretCipher(IConfiguration config)
    {
        var setting = config["Account:EncryptionKey"];
        if (string.IsNullOrEmpty(setting))
        {
            Problem = "Login secrets are not encrypted: this server has no Account__KeyVaultKey setting.";
            return;
        }
        if (setting.Length < MinKeyLength)
        {
            Problem = $"Login secrets are not encrypted: the Account__EncryptionKey setting is shorter than {MinKeyLength} characters.";
            return;
        }
        // The setting is long and random, so it needs no slow password hashing.
        key = HKDF.DeriveKey(HashAlgorithmName.SHA256, Encoding.UTF8.GetBytes(setting), 32,
            info: "HistoryProject.SecretCipher.v1"u8.ToArray());
    }

    public bool IsOn => key is not null;

    // Why encryption is off, for people. Null when it is on.
    public string? Problem { get; }

    public static bool IsEncrypted(string value) => value.StartsWith(Prefix, StringComparison.Ordinal);

    // `purpose` says what the value is and whose. Decrypting needs the same one, so an encrypted
    // value can't be moved to another account or field.
    public string Encrypt(string value, string purpose)
    {
        if (key is null) return value;

        var nonce = RandomNumberGenerator.GetBytes(AesGcm.NonceByteSizes.MaxSize);
        var plain = Encoding.UTF8.GetBytes(value);
        var encrypted = new byte[plain.Length];
        var tag = new byte[AesGcm.TagByteSizes.MaxSize];
        using var aes = new AesGcm(key, tag.Length);
        aes.Encrypt(nonce, plain, encrypted, tag, Encoding.UTF8.GetBytes(purpose));
        return Prefix + Convert.ToBase64String([.. nonce, .. tag, .. encrypted]);
    }

    // Values from before the setting existed come back as they are.
    public string Decrypt(string value, string purpose)
    {
        if (!IsEncrypted(value)) return value;
        if (key is null)
        {
            throw new CryptographicException("The database holds encrypted values, but there is no usable Account:EncryptionKey.");
        }

        var bytes = Convert.FromBase64String(value[Prefix.Length..]).AsSpan();
        int nonceSize = AesGcm.NonceByteSizes.MaxSize, tagSize = AesGcm.TagByteSizes.MaxSize;
        var plain = new byte[bytes.Length - nonceSize - tagSize];
        using var aes = new AesGcm(key, tagSize);
        // Throws if the key or the purpose is wrong, or the value was changed.
        aes.Decrypt(bytes[..nonceSize], bytes[(nonceSize + tagSize)..], bytes.Slice(nonceSize, tagSize), plain,
            Encoding.UTF8.GetBytes(purpose));
        return Encoding.UTF8.GetString(plain);
    }
}
