using System.Security.Cryptography;
using Azure.Core.Cryptography;

namespace WebAPI.Tests
{
    // Behaves like Azure Key Vault for one key: it has versions, using it without naming one means
    // the newest, and a locked value opens only with the version that locked it.
    internal sealed class FakeVault : IKeyEncryptionKeyResolver
    {
        public const string Key = "https://fake.vault.azure.net/keys/login-secrets";

        private readonly Dictionary<string, RSA> versions = [];
        private string newest = "";

        public FakeVault() => Rotate();

        public bool IsDown { get; set; }
        // The app may use the key but not read it, so the version stays unknown.
        public bool HidesVersion { get; set; }

        public void Rotate()
        {
            newest = Guid.NewGuid().ToString("N");
            versions[newest] = RSA.Create(2048);
        }

        public IKeyEncryptionKey Resolve(string keyId, CancellationToken cancellationToken = default)
        {
            if (IsDown) throw new HttpRequestException("The vault is down.");
            var version = keyId == Key ? newest : keyId[(Key.Length + 1)..];
            return new VaultKey(this, HidesVersion ? Key : $"{Key}/{version}", versions[version]);
        }

        public Task<IKeyEncryptionKey> ResolveAsync(string keyId, CancellationToken cancellationToken = default)
            => Task.FromResult(Resolve(keyId, cancellationToken));

        private sealed class VaultKey(FakeVault vault, string id, RSA rsa) : IKeyEncryptionKey
        {
            public string KeyId => id;

            public byte[] WrapKey(string algorithm, ReadOnlyMemory<byte> key, CancellationToken cancellationToken = default)
                => rsa.Encrypt(key.Span, RSAEncryptionPadding.OaepSHA1);

            public byte[] UnwrapKey(string algorithm, ReadOnlyMemory<byte> encryptedKey, CancellationToken cancellationToken = default)
                => vault.IsDown ? throw new HttpRequestException("The vault is down.")
                    : rsa.Decrypt(encryptedKey.Span, RSAEncryptionPadding.OaepSHA1);

            public Task<byte[]> WrapKeyAsync(string algorithm, ReadOnlyMemory<byte> key, CancellationToken cancellationToken = default)
                => Task.FromResult(WrapKey(algorithm, key, cancellationToken));

            public Task<byte[]> UnwrapKeyAsync(string algorithm, ReadOnlyMemory<byte> encryptedKey, CancellationToken cancellationToken = default)
                => Task.FromResult(UnwrapKey(algorithm, encryptedKey, cancellationToken));
        }
    }
}
