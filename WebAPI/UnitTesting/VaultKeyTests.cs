using System.Net;
using System.Security.Cryptography;
using System.Xml.Linq;
using Microsoft.AspNetCore.DataProtection.KeyManagement;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;
using Microsoft.Extensions.DependencyInjection;
using Newtonsoft.Json.Linq;
using WebAPI.Accounts;
using WebAPI.Models;

namespace WebAPI.Tests
{
    // The login secrets are unreadable in the database, locked by a Key Vault key, and neither its
    // rotation nor adding it later loses anything.
    [TestClass]
    public class VaultKeyTests : AccountTestBase
    {
        private readonly FakeVault vault = new();

        private AccountApp NewApp(
            FakeVault? vault, InMemoryDatabaseRoot database, string environment = "UnitTest", string? e2ePassword = null)
            => new(SetupCode, environment, database, e2ePassword, vault);

        private void Use(AccountApp next)
        {
            app.Dispose();
            app = next;
            client = NewClient(app);
        }

        private void Restart(FakeVault? vault) => Use(NewApp(vault, app.Database));

        private async Task<(JObject Tokens, string Key, List<string> Codes)> SetupWithTwoFactorAsync()
        {
            Assert.AreEqual(HttpStatusCode.OK, (await SetupAsync(client)).StatusCode);
            var (tokens, key) = await EnableTwoFactorAsync(await LoginOkAsync());
            var reply = await ReadAsync(await SendAsync(HttpMethod.Post, "TwoFactor/RecoveryCodes", new { }, Access(tokens)));
            return (tokens, key, reply["Codes"]!.Values<string>().ToList()!);
        }

        private async Task AssertCanSignInAsync(string key, string recoveryCode)
        {
            Assert.AreEqual(HttpStatusCode.OK, (await LoginAsync(twoFactorCode: Totp(key))).StatusCode, "2FA code");
            Assert.AreEqual(HttpStatusCode.OK, (await LoginAsync(recoveryCode: recoveryCode)).StatusCode, "recovery code");
        }

        private async Task<(List<string> Secrets, List<string> Keys)> StoredAsync()
        {
            using var scope = app.Services.CreateScope();
            var db = scope.ServiceProvider.GetRequiredService<HistoryProjectDbContext>();
            return (await db.UserTokens.Select(x => x.Value!).ToListAsync(),
                await db.DataProtectionKeys.Select(x => x.Xml!).ToListAsync());
        }

        private static List<string> VaultVersions(IEnumerable<string> keys)
            => [.. keys.Select(x => XElement.Parse(x).Descendants("kid").Single().Value)];

        private async Task AssertAllInVaultAsync()
        {
            var (secrets, keys) = await StoredAsync();
            Assert.IsTrue(secrets.Count >= 2 && secrets.All(x => x.StartsWith("dp1:")), string.Join("\n", secrets));
            Assert.IsTrue(keys.Count >= 1 && !keys.Any(x => x.Contains("<masterKey")));
            foreach (var id in VaultVersions(keys)) StringAssert.StartsWith(id, FakeVault.Key + "/");
        }

        private void AddLoginKey()
        {
            var now = DateTimeOffset.UtcNow;
            app.Services.GetRequiredService<IKeyManager>().CreateNewKey(now, now.AddDays(100));
        }

        [TestMethod]
        public async Task NothingIsReadable_AndLoginsSurviveARestart()
        {
            Restart(vault);
            var (tokens, key, codes) = await SetupWithTwoFactorAsync();
            await AssertAllInVaultAsync();

            Restart(vault);
            Assert.AreEqual(HttpStatusCode.OK, (await RefreshAsync(tokens)).StatusCode);
            await AssertCanSignInAsync(key, codes[0]);
        }

        [TestMethod]
        public async Task AfterRotatingBothKeys_OlderDataStillOpens()
        {
            Restart(vault);
            var (tokens, key, codes) = await SetupWithTwoFactorAsync();

            vault.Rotate();
            AddLoginKey();
            Restart(vault);
            Assert.AreEqual(HttpStatusCode.OK, (await RefreshAsync(tokens)).StatusCode);
            await AssertCanSignInAsync(key, codes[0]);

            var versions = VaultVersions((await StoredAsync()).Keys);
            Assert.AreEqual(2, versions.Distinct().Count(), "each login key names the version that locked it");
        }

        // The certificate problem: one machine has the new key, another started before it existed.
        [TestMethod]
        public async Task AMachineFromBeforeARotation_AndOneFromAfterIt_ReadEachOthersData()
        {
            Restart(vault);
            var (tokens, key, codes) = await SetupWithTwoFactorAsync();

            vault.Rotate();
            var older = client;
            using var newerApp = NewApp(vault, app.Database);
            var newer = NewClient(newerApp);

            client = newer;
            var fromNewer = await RefreshAsync(tokens);
            Assert.AreEqual(HttpStatusCode.OK, fromNewer.StatusCode);
            await AssertCanSignInAsync(key, codes[0]); // rewrites the recovery codes

            client = older;
            Assert.AreEqual(HttpStatusCode.OK, (await RefreshAsync(await ReadAsync(fromNewer))).StatusCode);
            await AssertCanSignInAsync(key, codes[1]);
        }

        [TestMethod]
        public async Task AddingTheVaultLater_EncryptsWhatIsThere_AndKeepsTheAccount()
        {
            var (tokens, key, codes) = await SetupWithTwoFactorAsync();
            var before = await StoredAsync();
            Assert.IsTrue(before.Secrets.Contains(key) && before.Keys.Any(x => x.Contains("<masterKey")), "readable without a vault");

            Restart(vault);
            await AssertAllInVaultAsync();
            // The old login key may have been copied, so logins made with it end.
            await AssertError(await RefreshAsync(tokens), HttpStatusCode.Unauthorized, "LoginExpired");
            await AssertCanSignInAsync(key, codes[0]);
        }

        [TestMethod]
        public async Task AnInterruptedMove_IsFinishedByTheNextStart()
        {
            var (_, key, codes) = await SetupWithTwoFactorAsync();

            // Stopped after dropping the old login keys, before the secrets were saved.
            using (var scope = app.Services.CreateScope())
            {
                var db = scope.ServiceProvider.GetRequiredService<HistoryProjectDbContext>();
                db.DataProtectionKeys.RemoveRange(db.DataProtectionKeys);
                await db.SaveChangesAsync();
            }

            Restart(vault);
            await AssertAllInVaultAsync();
            await AssertCanSignInAsync(key, codes[0]);
        }

        // Until the move is done, a login key that will be dropped must not encrypt anything lasting.
        [TestMethod]
        public async Task WhenTheVaultFailsDuringTheMove_NothingIsLost()
        {
            var (_, key, codes) = await SetupWithTwoFactorAsync();
            var before = await StoredAsync();

            vault.IsDown = true;
            Restart(vault);
            vault.IsDown = false;
            // Using up a recovery code would save the others.
            Assert.AreNotEqual(HttpStatusCode.OK, await TryAsync(() => LoginAsync(recoveryCode: codes[0])));
            CollectionAssert.AreEquivalent(before.Secrets, (await StoredAsync()).Secrets);

            Restart(vault);
            await AssertAllInVaultAsync();
            await AssertCanSignInAsync(key, codes[0]);
        }

        [TestMethod]
        public async Task AtStartup_EncryptingComesBeforeAnythingUsesALoginKey()
        {
            // The live test account's changed password uses one while the app starts.
            const string oldPassword = "the-old-live-test-password", newPassword = "the-new-live-test-password";
            Use(NewApp(null, app.Database, "Testing", oldPassword));
            Assert.AreEqual(HttpStatusCode.OK, (await LoginAsync(AccountCreator.LiveTestEmail, oldPassword)).StatusCode);

            Use(NewApp(vault, app.Database, "Testing", newPassword));
            var login = await LoginAsync(AccountCreator.LiveTestEmail, newPassword);
            Assert.AreEqual(HttpStatusCode.OK, login.StatusCode);

            Use(NewApp(vault, app.Database, "Testing", newPassword));
            Assert.AreEqual(HttpStatusCode.OK, (await RefreshAsync(await ReadAsync(login))).StatusCode);
        }

        [TestMethod]
        public void AnEncryptedValue_CantBeMovedOrChanged()
        {
            Restart(vault);
            var secrets = app.Services.GetRequiredService<LoginSecrets>();
            var encrypted = secrets.Encrypt("secret", "user 1");
            Assert.AreEqual("secret", secrets.Decrypt(encrypted, "user 1"));
            Assert.AreNotEqual(encrypted, secrets.Encrypt("secret", "user 1"), "each time different");

            var changed = encrypted[..^5] + (encrypted[^5] == 'A' ? 'B' : 'A') + encrypted[^4..];
            foreach (var (value, purpose) in new[] { (encrypted, "user 2"), (changed, "user 1") })
            {
                Assert.ThrowsException<CryptographicException>(() => secrets.Decrypt(value, purpose));
            }
        }

        [TestMethod]
        public async Task WithoutAVault_TheAdminIsWarned_AndProductionSetupIsBlocked()
        {
            await SetupAsync(client);
            var me = await ReadAsync(await SendAsync(HttpMethod.Get, "Me", token: Access(await LoginOkAsync())));
            StringAssert.Contains((string?)me["Warning"], "has no Account__KeyVaultKey");

            Use(NewApp(null, new(), "Production"));
            await AssertError(await SetupAsync(client), HttpStatusCode.Forbidden, "NoEncryptionKey");
        }

        [TestMethod]
        public async Task WithoutTheVault_EventsLoad_NothingIsSavedReadable_AndSignInReturnsWithIt()
        {
            Restart(vault);
            var (_, key, codes) = await SetupWithTwoFactorAsync();
            var before = await StoredAsync();

            vault.IsDown = true;
            await AssertCanSignInAsync(key, codes[0]); // already running: the keys are in memory

            Restart(vault);
            Assert.AreEqual(HttpStatusCode.OK, (await SendToAsync(HttpMethod.Get, "api/HistoricalEvent/GetFirst100")).StatusCode);
            Assert.AreNotEqual(HttpStatusCode.OK, await TryAsync(() => LoginAsync(twoFactorCode: Totp(key))));
            CollectionAssert.AreEquivalent(before.Keys, (await StoredAsync()).Keys);

            vault.IsDown = false;
            Assert.AreEqual(HttpStatusCode.OK, await TryAsync(() => LoginAsync(twoFactorCode: Totp(key))));
        }

        // The test server passes on what a real one answers with status 500.
        private static async Task<HttpStatusCode> TryAsync(Func<Task<HttpResponseMessage>> send)
        {
            try { return (await send()).StatusCode; }
            catch (Exception) { return HttpStatusCode.InternalServerError; }
        }

        [TestMethod]
        public async Task ProductionSetup_NeedsAVaultKeyThatWorks_AndNamesItsVersion()
        {
            vault.IsDown = true;
            Use(NewApp(vault, new(), "Production"));
            await AssertError(await SetupAsync(client), HttpStatusCode.Forbidden, "NoEncryptionKey");

            vault.IsDown = false;
            vault.HidesVersion = true;
            await AssertError(await SetupAsync(client), HttpStatusCode.Forbidden, "NoEncryptionKey");

            vault.HidesVersion = false;
            Assert.AreEqual(HttpStatusCode.OK, (await SetupAsync(client)).StatusCode);
            var me = await ReadAsync(await SendAsync(HttpMethod.Get, "Me", token: Access(await LoginOkAsync())));
            Assert.IsNull((string?)me["Warning"]);
        }
    }
}
