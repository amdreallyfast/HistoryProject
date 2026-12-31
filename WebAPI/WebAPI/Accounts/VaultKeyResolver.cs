using Azure.Core.Cryptography;

namespace WebAPI.Accounts;

// Finds the Key Vault key that locks the login keys, and insists on knowing its exact version.
//
// The version is stored with each login key, which is what keeps older data readable after the
// vault key rotates. If the app may use the vault key but not read it, Microsoft's resolver
// returns a key without a version. Everything would work until the next rotation, and then nothing
// stored before it could be opened. So that is refused before anything is saved.
internal class VaultKeyResolver(IKeyEncryptionKeyResolver inner) : IKeyEncryptionKeyResolver
{
    public IKeyEncryptionKey Resolve(string keyId, CancellationToken cancellationToken = default)
        => WithVersion(inner.Resolve(keyId, cancellationToken));

    public async Task<IKeyEncryptionKey> ResolveAsync(string keyId, CancellationToken cancellationToken = default)
        => WithVersion(await inner.ResolveAsync(keyId, cancellationToken));

    private static IKeyEncryptionKey WithVersion(IKeyEncryptionKey key)
        // https://{vault}/keys/{name}/{version}
        => new Uri(key.KeyId).Segments.Length == 4
            ? key
            : throw new InvalidOperationException(
                "Key Vault didn't say which version of the key it used. The app needs permission to read the key, not only to use it.");
}
