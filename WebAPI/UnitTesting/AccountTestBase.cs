using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Security.Cryptography;
using Azure.Core.Cryptography;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Storage;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Newtonsoft.Json.Linq;
using WebAPI.Accounts;
using WebAPI.Models;

namespace WebAPI.Tests
{
    // The real request pipeline over HTTP with an in-memory database, and what a client does to
    // create the owner's account, sign in and set up 2FA.
    public abstract class AccountTestBase
    {
        protected const string SetupCode = "a-setup-code-that-is-long-enough";
        protected const string Email = "owner@example.com";
        protected const string Password = "correct horse battery";

        private protected AccountApp app = default!;
        protected HttpClient client = default!;

        [TestInitialize]
        public void Start()
        {
            app = new AccountApp(SetupCode);
            client = NewClient(app);
        }

        [TestCleanup]
        public void Stop() => app.Dispose();

        private protected static HttpClient NewClient(AccountApp app)
            => app.CreateClient(new WebApplicationFactoryClientOptions { BaseAddress = new Uri("https://localhost") });

        protected static Task<HttpResponseMessage> SetupAsync(
            HttpClient client, string code = SetupCode, string email = Email, string password = Password)
            => client.PostAsJsonAsync("api/Account/Setup",
                new { SetupCode = code, Email = email, Password = password, DisplayName = "owner" });

        protected Task<HttpResponseMessage> LoginAsync(
            string email = Email, string password = Password, string? twoFactorCode = null, string? recoveryCode = null)
            => SendAsync(HttpMethod.Post, "Login",
                new { Email = email, Password = password, TwoFactorCode = twoFactorCode, RecoveryCode = recoveryCode });

        protected async Task<JObject> LoginOkAsync()
        {
            var response = await LoginAsync();
            Assert.AreEqual(HttpStatusCode.OK, response.StatusCode);
            return await ReadAsync(response);
        }

        protected Task<HttpResponseMessage> RefreshAsync(JObject tokens)
            => SendAsync(HttpMethod.Post, "Refresh", new { RefreshToken = (string)tokens["refreshToken"]! });

        protected async Task<(JObject Tokens, string Key)> EnableTwoFactorAsync(JObject tokens)
        {
            var setup = await ReadAsync(await SendAsync(HttpMethod.Post, "TwoFactor/Setup", token: Access(tokens)));
            var key = (string)setup["SharedKey"]!;
            var response = await SendAsync(HttpMethod.Post, "TwoFactor/Enable", new { Code = Totp(key) }, Access(tokens));
            Assert.AreEqual(HttpStatusCode.OK, response.StatusCode);
            return (await ReadAsync(response), key);
        }

        protected Task<HttpResponseMessage> SendAsync(HttpMethod method, string path, object? body = null, string? token = null)
            => SendToAsync(method, $"api/Account/{path}", body, token);

        protected Task<HttpResponseMessage> SendToAsync(HttpMethod method, string url, object? body = null, string? token = null)
        {
            var request = new HttpRequestMessage(method, url);
            if (body is not null) request.Content = JsonContent.Create(body);
            if (token is not null) request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
            return client.SendAsync(request);
        }

        protected static string Access(JObject tokens) => (string)tokens["accessToken"]!;

        protected static async Task<JObject> ReadAsync(HttpResponseMessage response)
            => JObject.Parse(await response.Content.ReadAsStringAsync());

        protected static async Task AssertError(HttpResponseMessage response, HttpStatusCode status, string error)
        {
            var body = await response.Content.ReadAsStringAsync();
            Assert.AreEqual(status, response.StatusCode, body);
            Assert.AreEqual(error, (string?)JObject.Parse(body)["Error"]);
        }

        // What an authenticator app computes (RFC 6238: SHA-1, 30 seconds, 6 digits). Written out
        // here so the tests check the server against the standard rather than against itself.
        protected static string Totp(string base32Key, int secondsAgo = 0)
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
            var counter = BitConverter.GetBytes((DateTimeOffset.UtcNow.ToUnixTimeSeconds() - secondsAgo) / 30);
            if (BitConverter.IsLittleEndian) Array.Reverse(counter);
            var hash = HMACSHA1.HashData(key.ToArray(), counter);
            int offset = hash[^1] & 0xF;
            int value = ((hash[offset] & 0x7F) << 24) | (hash[offset + 1] << 16) | (hash[offset + 2] << 8) | hash[offset + 3];
            return (value % 1_000_000).ToString("D6");
        }

        internal sealed class ShiftedClock : TimeProvider
        {
            public TimeSpan Offset { get; set; }
            public override DateTimeOffset GetUtcNow() => base.GetUtcNow() + Offset;
        }

        // Its own environment name, so Program.cs neither migrates nor seeds.
        internal sealed class AccountApp(
            string? setupCode, string environment = "UnitTest", string? encryptionKey = null, InMemoryDatabaseRoot? database = null,
            string? e2ePassword = null, FakeVault? vault = null)
            : WebApplicationFactory<Program>
        {
            // Pass one app's database to the next to test a restart.
            public InMemoryDatabaseRoot Database { get; } = database ?? new();
            public ShiftedClock Clock { get; } = new();

            protected override void ConfigureWebHost(IWebHostBuilder builder)
            {
                builder.UseEnvironment(environment);
                builder.UseSetting("Account:SetupCode", setupCode);
                builder.UseSetting("Account:EncryptionKey", encryptionKey);
                builder.UseSetting("Account:E2EPassword", e2ePassword);
                if (vault is not null) builder.UseSetting("Account:KeyVaultKey", FakeVault.Key);
                builder.ConfigureTestServices(services =>
                {
                    services.RemoveAll<IDbContextOptionsConfiguration<HistoryProjectDbContext>>();
                    services.RemoveAll<DbContextOptions<HistoryProjectDbContext>>();
                    services.AddDbContext<HistoryProjectDbContext>(options => options
                        .UseInMemoryDatabase("accounts", Database)
                        .ConfigureWarnings(x => x.Ignore(InMemoryEventId.TransactionIgnoredWarning)));
                    services.Replace(ServiceDescriptor.Singleton<TimeProvider>(Clock));
                    if (vault is not null)
                    {
                        services.Replace(ServiceDescriptor.Singleton<IKeyEncryptionKeyResolver>(new VaultKeyResolver(vault)));
                    }
                });
            }
        }
    }
}
