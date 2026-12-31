using System.Net;
using System.Xml.Linq;
using Microsoft.AspNetCore.DataProtection.KeyManagement;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;
using Microsoft.Extensions.DependencyInjection;
using Newtonsoft.Json.Linq;
using WebAPI.Models;

namespace WebAPI.Tests
{
    // The login secrets are locked by a Key Vault key, and neither its rotation nor moving to it
    // loses anything.
    [TestClass]
    public class VaultKeyTests : AccountTestBase
    {
        private const string OldKey = "an-encryption-key-with-32-characters-or-more";
        private readonly FakeVault vault = new();

        private AccountApp NewApp(
            FakeVault? vault, InMemoryDatabaseRoot database, string? oldKey = null, string environment = "UnitTest")
            => new(SetupCode, environment, oldKey, database, vault: vault);

        private void Use(AccountApp next)
        {
            app.Dispose();
            app = next;
            client = NewClient(app);
        }

        private void Restart(FakeVault? vault, string? oldKey = null) => Use(NewApp(vault, app.Database, oldKey));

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
        public async Task MovingFromTheOldKey_KeepsTheAccount_AndThenNeedsNoOldKey()
        {
            Restart(null, OldKey);
            var (tokens, key, codes) = await SetupWithTwoFactorAsync();

            Restart(vault, OldKey);
            await AssertAllInVaultAsync();
            await AssertError(await RefreshAsync(tokens), HttpStatusCode.Unauthorized, "LoginExpired");
            await AssertCanSignInAsync(key, codes[0]);

            Restart(vault);
            await AssertCanSignInAsync(key, codes[1]);
        }

        [TestMethod]
        public async Task AnInterruptedMove_IsFinishedByTheNextStart()
        {
            Restart(null, OldKey);
            var (_, key, codes) = await SetupWithTwoFactorAsync();

            // Stopped after dropping the old login keys, before the secrets were saved.
            using (var scope = app.Services.CreateScope())
            {
                var db = scope.ServiceProvider.GetRequiredService<HistoryProjectDbContext>();
                db.DataProtectionKeys.RemoveRange(db.DataProtectionKeys);
                await db.SaveChangesAsync();
            }

            Restart(vault, OldKey);
            await AssertAllInVaultAsync();
            await AssertCanSignInAsync(key, codes[0]);
        }

        [TestMethod]
        public async Task MovingWithoutTheOldKey_ChangesNothing()
        {
            Restart(null, OldKey);
            var (_, key, codes) = await SetupWithTwoFactorAsync();
            var before = await StoredAsync();

            Restart(vault);
            var after = await StoredAsync();
            CollectionAssert.AreEquivalent(before.Secrets, after.Secrets);
            Assert.IsTrue(before.Keys.All(after.Keys.Contains));

            Restart(vault, OldKey);
            await AssertCanSignInAsync(key, codes[0]);
        }

        // Until the move is done, a login key that will be dropped must not encrypt anything lasting.
        [TestMethod]
        public async Task WhenTheVaultFailsDuringTheMove_ChangesMadeMeanwhileSurvive()
        {
            Restart(null, OldKey);
            var (_, key, codes) = await SetupWithTwoFactorAsync();

            vault.IsDown = true;
            Restart(vault, OldKey);
            await AssertCanSignInAsync(key, codes[0]); // rewrites the recovery codes
            vault.IsDown = false;
            await AssertCanSignInAsync(key, codes[1]);

            Restart(vault, OldKey);
            await AssertAllInVaultAsync();
            await AssertCanSignInAsync(key, codes[2]);
            await AssertError(await LoginAsync(recoveryCode: codes[1]), HttpStatusCode.Unauthorized, "WrongCode");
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
            var login = await TryLoginAsync(key);
            Assert.AreNotEqual(HttpStatusCode.OK, login);
            CollectionAssert.AreEquivalent(before.Keys, (await StoredAsync()).Keys);

            vault.IsDown = false;
            Assert.AreEqual(HttpStatusCode.OK, await TryLoginAsync(key));
        }

        // The test server passes on what a real one answers with status 500.
        private async Task<HttpStatusCode> TryLoginAsync(string key)
        {
            try { return (await LoginAsync(twoFactorCode: Totp(key))).StatusCode; }
            catch (Exception) { return HttpStatusCode.InternalServerError; }
        }

        [TestMethod]
        public async Task ProductionSetup_NeedsAVaultKeyThatWorks_AndNamesItsVersion()
        {
            vault.IsDown = true;
            Use(NewApp(vault, new(), environment: "Production"));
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
