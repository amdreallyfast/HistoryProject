using System.Xml.Linq;
using Microsoft.AspNetCore.DataProtection.XmlEncryption;

namespace WebAPI.Accounts;

// Encrypts the keys behind login tokens before Data Protection stores them in the database.
// Whoever could read those keys could make a login for any account.
internal class KeyRingEncryptor(SecretCipher cipher) : IXmlEncryptor
{
    internal const string Purpose = "data protection key";

    public EncryptedXmlInfo Encrypt(XElement plaintextElement)
        => new(new XElement("secretCipher", cipher.Encrypt(plaintextElement.ToString(SaveOptions.DisableFormatting), Purpose)),
            typeof(KeyRingDecryptor));
}

// Data Protection creates this by the type name stored with each key, so it can't be renamed or
// moved without ending every login.
internal class KeyRingDecryptor(IServiceProvider services) : IXmlDecryptor
{
    public XElement Decrypt(XElement encryptedElement)
        => XElement.Parse(services.GetRequiredService<SecretCipher>().Decrypt(encryptedElement.Value, KeyRingEncryptor.Purpose));
}
