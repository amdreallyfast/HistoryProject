using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Security.Cryptography;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Newtonsoft.Json.Linq;
using WebAPI.Models;

namespace WebAPI.Tests
{
    // The account endpoints over HTTP against the real pipeline, with an in-memory database.
    [TestClass]
    public class AccountTests
    {
        private const string SetupCode = "a-setup-code-that-is-long-enough";
        private const string Email = "owner@example.com";
        private const string Password = "correct horse battery";

        private AccountApp app = default!;
        private HttpClient client = default!;

        [TestInitialize]
        public void Start()
        {
            app = new AccountApp(SetupCode);
            client = NewClient(app);
        }

        [TestCleanup]
        public void Stop() => app.Dispose();

        // ---- Setup ----

        [TestMethod]
        public async Task Setup_IsOff_WithoutASetupCodeOnTheServer()
        {
            using var noCode = new AccountApp(setupCode: null);
            await AssertError(await SetupAsync(NewClient(noCode)), HttpStatusCode.Forbidden, "SetupDisabled");
        }

        [TestMethod]
        public async Task Setup_IsOff_WithAShortSetupCodeOnTheServer()
        {
            using var shortCode = new AccountApp("short");
            await AssertError(await SetupAsync(NewClient(shortCode), code: "short"), HttpStatusCode.Forbidden, "SetupCodeTooShort");
        }

        [TestMethod]
        public async Task Setup_RejectsAWrongCode()
            => await AssertError(await SetupAsync(client, code: "not-the-code"), HttpStatusCode.Forbidden, "WrongSetupCode");

        [TestMethod]
        public async Task Setup_RejectsAShortPassword_AndCanBeRetried()
        {
            await AssertError(await SetupAsync(client, password: "short"), HttpStatusCode.UnprocessableEntity, "InvalidAccount");
            Assert.AreEqual(HttpStatusCode.OK, (await SetupAsync(client)).StatusCode);
        }

        [TestMethod]
        public async Task Setup_WorksOnlyOnce()
        {
            Assert.AreEqual(HttpStatusCode.OK, (await SetupAsync(client)).StatusCode);
            await AssertError(await SetupAsync(client, email: "other@example.com"), HttpStatusCode.Conflict, "AlreadySetUp");
        }

        // ---- Login ----

        [TestMethod]
        public async Task Login_ThenMe_DescribesTheAccount()
        {
            await SetupAsync(client);
            var tokens = await LoginOkAsync();
            var me = await ReadAsync(await SendAsync(HttpMethod.Get, "Me", token: Access(tokens)));

            Assert.AreEqual(Email, (string?)me["Email"]);
            Assert.AreEqual("owner", (string?)me["DisplayName"]);
            Assert.IsTrue((bool)me["IsAdmin"]!);
            Assert.IsFalse((bool)me["TwoFactorEnabled"]!);
            Assert.IsNull(me["PasswordHash"]);
        }

        [TestMethod]
        public async Task Login_AnswersTheSame_ForAWrongPasswordAndAnUnknownEmail()
        {
            await SetupAsync(client);
            var wrongPassword = await LoginAsync(password: "wrong password");
            var unknownEmail = await LoginAsync(email: "nobody@example.com");

            await AssertError(wrongPassword, HttpStatusCode.Unauthorized, "WrongLogin");
            Assert.AreEqual(await wrongPassword.Content.ReadAsStringAsync(), await unknownEmail.Content.ReadAsStringAsync());
        }

        [TestMethod]
        public async Task Login_LocksAfterFiveWrongPasswords()
        {
            await SetupAsync(client);
            for (int i = 0; i < 5; i++) await LoginAsync(password: "wrong password");
            await AssertError(await LoginAsync(), HttpStatusCode.Unauthorized, "LockedOut");
        }

        [TestMethod]
        public async Task Me_NeedsALogin()
        {
            Assert.AreEqual(HttpStatusCode.Unauthorized, (await SendAsync(HttpMethod.Get, "Me")).StatusCode);
            Assert.AreEqual(HttpStatusCode.Unauthorized, (await SendAsync(HttpMethod.Get, "Me", token: "nonsense")).StatusCode);
        }

        // ---- Staying signed in ----

        [TestMethod]
        public async Task AccessToken_LastsAnHour()
        {
            await SetupAsync(client);
            var tokens = await LoginOkAsync();
            app.Clock.Offset = TimeSpan.FromMinutes(59);
            Assert.AreEqual(HttpStatusCode.OK, (await SendAsync(HttpMethod.Get, "Me", token: Access(tokens))).StatusCode);
            app.Clock.Offset = TimeSpan.FromMinutes(61);
            Assert.AreEqual(HttpStatusCode.Unauthorized, (await SendAsync(HttpMethod.Get, "Me", token: Access(tokens))).StatusCode);
        }

        [TestMethod]
        public async Task Refresh_FailsAfterTenDaysOfInactivity()
        {
            await SetupAsync(client);
            var tokens = await LoginOkAsync();
            app.Clock.Offset = TimeSpan.FromDays(10) + TimeSpan.FromMinutes(1);
            await AssertError(await RefreshAsync(tokens), HttpStatusCode.Unauthorized, "LoginExpired");
        }

        [TestMethod]
        public async Task Refresh_StartsANewTenDays()
        {
            await SetupAsync(client);
            var tokens = await LoginOkAsync();
            // 36 days in total, never 10 without a visit.
            for (int visit = 1; visit <= 4; visit++)
            {
                app.Clock.Offset = TimeSpan.FromDays(9 * visit);
                var response = await RefreshAsync(tokens);
                Assert.AreEqual(HttpStatusCode.OK, response.StatusCode, $"visit {visit}");
                tokens = await ReadAsync(response);
            }
            Assert.AreEqual(HttpStatusCode.OK, (await SendAsync(HttpMethod.Get, "Me", token: Access(tokens))).StatusCode);
        }

        [TestMethod]
        public async Task Refresh_RejectsNonsenseAndAccessTokens()
        {
            await SetupAsync(client);
            var tokens = await LoginOkAsync();
            await AssertError(await SendAsync(HttpMethod.Post, "Refresh", new { RefreshToken = "nonsense" }),
                HttpStatusCode.Unauthorized, "LoginExpired");
            await AssertError(await SendAsync(HttpMethod.Post, "Refresh", new { RefreshToken = Access(tokens) }),
                HttpStatusCode.Unauthorized, "LoginExpired");
        }

        // ---- 2FA ----

        [TestMethod]
        public async Task TwoFactorSetup_GivesAKeyAndAUriForTheApp()
        {
            await SetupAsync(client);
            var tokens = await LoginOkAsync();
            var setup = await ReadAsync(await SendAsync(HttpMethod.Post, "TwoFactor/Setup", token: Access(tokens)));
            var key = (string)setup["SharedKey"]!;

            StringAssert.StartsWith((string)setup["AuthenticatorUri"]!, "otpauth://totp/HistoryProject%20UnitTest:owner%40example.com?secret=" + key);
            // Looking at the key must not end the login.
            Assert.AreEqual(HttpStatusCode.OK, (await RefreshAsync(tokens)).StatusCode);
        }

        [TestMethod]
        public async Task TwoFactorEnable_RejectsAWrongCode()
        {
            await SetupAsync(client);
            var tokens = await LoginOkAsync();
            await AssertError(await SendAsync(HttpMethod.Post, "TwoFactor/Enable", new { Code = "abcdef" }, Access(tokens)),
                HttpStatusCode.UnprocessableEntity, "WrongCode");
            Assert.AreEqual(HttpStatusCode.OK, (await LoginAsync()).StatusCode);
        }

        [TestMethod]
        public async Task TwoFactorEnable_EndsOldLogins_AndReturnsAWorkingOne()
        {
            await SetupAsync(client);
            var before = await LoginOkAsync();
            var (after, _) = await EnableTwoFactorAsync(before);

            await AssertError(await RefreshAsync(before), HttpStatusCode.Unauthorized, "LoginExpired");
            Assert.AreEqual(HttpStatusCode.OK, (await RefreshAsync(after)).StatusCode);
            var me = await ReadAsync(await SendAsync(HttpMethod.Get, "Me", token: Access(after)));
            Assert.IsTrue((bool)me["TwoFactorEnabled"]!);
        }

        [TestMethod]
        public async Task TwoFactorKey_CannotBeReadOnceOn()
        {
            await SetupAsync(client);
            var (tokens, _) = await EnableTwoFactorAsync(await LoginOkAsync());
            await AssertError(await SendAsync(HttpMethod.Post, "TwoFactor/Setup", token: Access(tokens)),
                HttpStatusCode.Conflict, "TwoFactorAlreadyOn");
        }

        [TestMethod]
        public async Task Login_WithTwoFactorOn_NeedsTheCode()
        {
            await SetupAsync(client);
            var (_, key) = await EnableTwoFactorAsync(await LoginOkAsync());

            await AssertError(await LoginAsync(), HttpStatusCode.Unauthorized, "RequiresTwoFactor");
            await AssertError(await LoginAsync(twoFactorCode: "abcdef"), HttpStatusCode.Unauthorized, "WrongCode");
            var code = Totp(key);
            Assert.AreEqual(HttpStatusCode.OK, (await LoginAsync(twoFactorCode: $"{code[..3]} {code[3..]}")).StatusCode);
        }

        [TestMethod]
        public async Task Login_LocksAfterFiveWrongCodes()
        {
            await SetupAsync(client);
            var (_, key) = await EnableTwoFactorAsync(await LoginOkAsync());
            for (int i = 0; i < 5; i++) await LoginAsync(twoFactorCode: "abcdef");
            await AssertError(await LoginAsync(twoFactorCode: Totp(key)), HttpStatusCode.Unauthorized, "LockedOut");
        }

        [TestMethod]
        public async Task RecoveryCode_WorksOnce()
        {
            await SetupAsync(client);
            var (tokens, _) = await EnableTwoFactorAsync(await LoginOkAsync());
            var reply = await ReadAsync(await SendAsync(HttpMethod.Post, "TwoFactor/RecoveryCodes", token: Access(tokens)));
            var codes = reply["Codes"]!.Values<string>().ToList();
            Assert.AreEqual(10, codes.Count);

            Assert.AreEqual(HttpStatusCode.OK, (await LoginAsync(recoveryCode: codes[0])).StatusCode);
            await AssertError(await LoginAsync(recoveryCode: codes[0]), HttpStatusCode.Unauthorized, "WrongCode");
            var me = await ReadAsync(await SendAsync(HttpMethod.Get, "Me", token: Access(tokens)));
            Assert.AreEqual(9, (int)me["RecoveryCodesLeft"]!);
        }

        // ---- Helpers ----

        private static HttpClient NewClient(AccountApp app)
            => app.CreateClient(new WebApplicationFactoryClientOptions { BaseAddress = new Uri("https://localhost") });

        private static Task<HttpResponseMessage> SetupAsync(
            HttpClient client, string code = SetupCode, string email = Email, string password = Password)
            => client.PostAsJsonAsync("api/Account/Setup",
                new { SetupCode = code, Email = email, Password = password, DisplayName = "owner" });

        private Task<HttpResponseMessage> LoginAsync(
            string email = Email, string password = Password, string? twoFactorCode = null, string? recoveryCode = null)
            => SendAsync(HttpMethod.Post, "Login",
                new { Email = email, Password = password, TwoFactorCode = twoFactorCode, RecoveryCode = recoveryCode });

        private async Task<JObject> LoginOkAsync()
        {
            var response = await LoginAsync();
            Assert.AreEqual(HttpStatusCode.OK, response.StatusCode);
            return await ReadAsync(response);
        }

        private Task<HttpResponseMessage> RefreshAsync(JObject tokens)
            => SendAsync(HttpMethod.Post, "Refresh", new { RefreshToken = (string)tokens["refreshToken"]! });

        private async Task<(JObject Tokens, string Key)> EnableTwoFactorAsync(JObject tokens)
        {
            var setup = await ReadAsync(await SendAsync(HttpMethod.Post, "TwoFactor/Setup", token: Access(tokens)));
            var key = (string)setup["SharedKey"]!;
            var response = await SendAsync(HttpMethod.Post, "TwoFactor/Enable", new { Code = Totp(key) }, Access(tokens));
            Assert.AreEqual(HttpStatusCode.OK, response.StatusCode);
            return (await ReadAsync(response), key);
        }

        private Task<HttpResponseMessage> SendAsync(HttpMethod method, string path, object? body = null, string? token = null)
        {
            var request = new HttpRequestMessage(method, $"api/Account/{path}");
            if (body is not null) request.Content = JsonContent.Create(body);
            if (token is not null) request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
            return client.SendAsync(request);
        }

        private static string Access(JObject tokens) => (string)tokens["accessToken"]!;

        private static async Task<JObject> ReadAsync(HttpResponseMessage response)
            => JObject.Parse(await response.Content.ReadAsStringAsync());

        private static async Task AssertError(HttpResponseMessage response, HttpStatusCode status, string error)
        {
            var body = await response.Content.ReadAsStringAsync();
            Assert.AreEqual(status, response.StatusCode, body);
            Assert.AreEqual(error, (string?)JObject.Parse(body)["Error"]);
        }

        // What an authenticator app computes (RFC 6238: SHA-1, 30 seconds, 6 digits). Written out
        // here so the tests check the server against the standard rather than against itself.
        private static string Totp(string base32Key)
        {
            const string alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
            var key = new List<byte>();
            int buffer = 0, bits = 0;
            foreach (var c in base32Key)
            {
                buffer = ((buffer << 5) | alphabet.IndexOf(c)) & 0xFFFF;
                bits += 5;
                if (bits >= 8) { bits -= 8; key.Add((byte)(buffer >> bits)); }
            }
            var counter = BitConverter.GetBytes(DateTimeOffset.UtcNow.ToUnixTimeSeconds() / 30);
            if (BitConverter.IsLittleEndian) Array.Reverse(counter);
            var hash = HMACSHA1.HashData(key.ToArray(), counter);
            int offset = hash[^1] & 0xF;
            int value = ((hash[offset] & 0x7F) << 24) | (hash[offset + 1] << 16) | (hash[offset + 2] << 8) | hash[offset + 3];
            return (value % 1_000_000).ToString("D6");
        }

        private sealed class ShiftedClock : TimeProvider
        {
            public TimeSpan Offset { get; set; }
            public override DateTimeOffset GetUtcNow() => base.GetUtcNow() + Offset;
        }

        // Its own environment name, so Program.cs neither migrates nor seeds.
        private sealed class AccountApp(string? setupCode) : WebApplicationFactory<Program>
        {
            private readonly string dbName = Guid.NewGuid().ToString();
            public ShiftedClock Clock { get; } = new();

            protected override void ConfigureWebHost(IWebHostBuilder builder)
            {
                builder.UseEnvironment("UnitTest");
                builder.UseSetting("Account:SetupCode", setupCode);
                builder.ConfigureTestServices(services =>
                {
                    services.RemoveAll<IDbContextOptionsConfiguration<HistoryProjectDbContext>>();
                    services.RemoveAll<DbContextOptions<HistoryProjectDbContext>>();
                    services.AddDbContext<HistoryProjectDbContext>(options => options
                        .UseInMemoryDatabase(dbName)
                        .ConfigureWarnings(x => x.Ignore(InMemoryEventId.TransactionIgnoredWarning)));
                    services.Replace(ServiceDescriptor.Singleton<TimeProvider>(Clock));
                });
            }
        }
    }
}
