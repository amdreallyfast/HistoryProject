using System.Net;
using System.Security.Cryptography;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Newtonsoft.Json.Linq;
using WebAPI.Accounts;
using WebAPI.Models;

namespace WebAPI.Tests
{
    // The login secrets are unreadable in the database, and adding the key later keeps accounts working.
    [TestClass]
    public class SecretEncryptionTests : AccountTestBase
    {
        private const string Key = "an-encryption-key-with-32-characters-or-more";
        private const string OtherKey = "another-encryption-key-with-32-characters-or-more";

        private void Restart(string? key, string environment = "UnitTest", InMemoryDatabaseRoot? database = null, string? e2ePassword = null)
        {
            var before = app;
            app = new AccountApp(SetupCode, environment, key, database ?? before.Database, e2ePassword);
            before.Dispose();
            client = NewClient(app);
        }

        private async Task<(JObject Tokens, string Key, List<string> Codes)> SetupWithTwoFactorAsync()
        {
            Assert.AreEqual(HttpStatusCode.OK, (await SetupAsync(client)).StatusCode);
            var (tokens, key) = await EnableTwoFactorAsync(await LoginOkAsync());
            var reply = await ReadAsync(await SendAsync(HttpMethod.Post, "TwoFactor/RecoveryCodes", new { }, Access(tokens)));
            return (tokens, key, reply["Codes"]!.Values<string>().ToList()!);
        }

        // Everything the database holds that could be used to sign in, except the password hash.
        private async Task<string> StoredSecretsAsync()
        {
            using var scope = app.Services.CreateScope();
            var db = scope.ServiceProvider.GetRequiredService<HistoryProjectDbContext>();
            var tokens = await db.UserTokens.Select(x => x.Value).ToListAsync();
            var keys = await db.DataProtectionKeys.Select(x => x.Xml).ToListAsync();
            Assert.IsTrue(tokens.Count >= 2 && keys.Count >= 1, "expected a 2FA key, recovery codes and a login key");
            return string.Join("\n", tokens.Concat(keys));
        }

        private async Task AssertUnreadableAsync(string key, List<string> codes)
        {
            var stored = await StoredSecretsAsync();
            Assert.IsFalse(stored.Contains(key), "2FA key");
            Assert.IsFalse(codes.Any(stored.Contains), "recovery codes");
            Assert.IsFalse(stored.Contains("<masterKey"), "login key");
        }

        [TestMethod]
        public async Task WithAKey_NothingIsReadable_AndLoginsSurviveARestart()
        {
            Restart(Key);
            var (tokens, key, codes) = await SetupWithTwoFactorAsync();
            await AssertUnreadableAsync(key, codes);

            Restart(Key);
            Assert.AreEqual(HttpStatusCode.OK, (await RefreshAsync(tokens)).StatusCode);
            Assert.AreEqual(HttpStatusCode.OK, (await LoginAsync(twoFactorCode: Totp(key))).StatusCode);
            Assert.AreEqual(HttpStatusCode.OK, (await LoginAsync(recoveryCode: codes[0])).StatusCode);
            await AssertError(await LoginAsync(recoveryCode: codes[0]), HttpStatusCode.Unauthorized, "WrongCode");
        }

        [TestMethod]
        public async Task AddingTheKeyLater_EncryptsWhatIsThere_AndKeepsTheAccount()
        {
            var (tokens, key, codes) = await SetupWithTwoFactorAsync();
            var before = await StoredSecretsAsync();
            Assert.IsTrue(before.Contains(key) && before.Contains(codes[0]) && before.Contains("<masterKey"), "readable without the setting");

            Restart(Key);
            // The old login key may have been copied, so logins made with it end.
            await AssertError(await RefreshAsync(tokens), HttpStatusCode.Unauthorized, "LoginExpired");
            Assert.AreEqual(HttpStatusCode.OK, (await LoginAsync(twoFactorCode: Totp(key))).StatusCode);
            Assert.AreEqual(HttpStatusCode.OK, (await LoginAsync(recoveryCode: codes[0])).StatusCode);
            await AssertUnreadableAsync(key, codes);
        }

        [TestMethod]
        public async Task AtStartup_EncryptingComesBeforeAnythingUsesALoginKey()
        {
            // The live test account's changed password uses one while the app starts.
            const string oldPassword = "the-old-live-test-password", newPassword = "the-new-live-test-password";
            Restart(null, "Testing", e2ePassword: oldPassword);
            Assert.AreEqual(HttpStatusCode.OK, (await LoginAsync(AccountCreator.LiveTestEmail, oldPassword)).StatusCode);

            Restart(Key, "Testing", e2ePassword: newPassword);
            var login = await LoginAsync(AccountCreator.LiveTestEmail, newPassword);
            Assert.AreEqual(HttpStatusCode.OK, login.StatusCode);

            Restart(Key, "Testing", e2ePassword: newPassword);
            Assert.AreEqual(HttpStatusCode.OK, (await RefreshAsync(await ReadAsync(login))).StatusCode);
        }

        [TestMethod]
        public async Task AMissingOrShortKey_WarnsTheAdmin_AndBlocksProductionSetup()
        {
            foreach (var (key, problem) in new[] { (null, "has no Account__EncryptionKey"), ("short", "shorter than 32") })
            {
                Restart(key, database: new());
                await SetupAsync(client);
                var me = await ReadAsync(await SendAsync(HttpMethod.Get, "Me", token: Access(await LoginOkAsync())));
                StringAssert.Contains((string?)me["Warning"], problem);

                Restart(key, "Production", new());
                await AssertError(await SetupAsync(client), HttpStatusCode.Forbidden, "NoEncryptionKey");
            }

            Restart(Key, "Production", new());
            Assert.AreEqual(HttpStatusCode.OK, (await SetupAsync(client)).StatusCode);
            var ok = await ReadAsync(await SendAsync(HttpMethod.Get, "Me", token: Access(await LoginOkAsync())));
            Assert.IsNull((string?)ok["Warning"]);
        }

        [TestMethod]
        public async Task AWrongKey_KeepsTheAppRunning()
        {
            Restart(Key);
            await SetupWithTwoFactorAsync();
            Restart(OtherKey);
            Assert.AreEqual(HttpStatusCode.OK, (await SendToAsync(HttpMethod.Get, "api/HistoricalEvent/GetFirst100")).StatusCode);
        }

        [TestMethod]
        public void Cipher_RejectsAnotherKey_AnotherPurpose_AndChangedValues()
        {
            var cipher = Cipher(Key);
            var encrypted = cipher.Encrypt("secret", "user 1");
            Assert.AreEqual("secret", cipher.Decrypt(encrypted, "user 1"));
            Assert.AreNotEqual(encrypted, cipher.Encrypt("secret", "user 1"), "each time different");

            var changed = Convert.FromBase64String(encrypted[5..]);
            changed[^1] ^= 1;
            AssertRejected(() => Cipher(OtherKey).Decrypt(encrypted, "user 1"));
            AssertRejected(() => cipher.Decrypt(encrypted, "user 2"));
            AssertRejected(() => cipher.Decrypt("enc1:" + Convert.ToBase64String(changed), "user 1"));
            AssertRejected(() => Cipher(null).Decrypt(encrypted, "user 1"));
        }

        private static void AssertRejected(Action decrypt)
        {
            try { decrypt(); }
            catch (CryptographicException) { return; }
            Assert.Fail("should not decrypt");
        }

        private static SecretCipher Cipher(string? key)
            => new(new ConfigurationBuilder().AddInMemoryCollection([new("Account:EncryptionKey", key)]).Build());
    }
}
