using System.Net;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Newtonsoft.Json.Linq;
using WebAPI.Accounts;
using WebAPI.Models;

namespace WebAPI.Tests
{
    // Who may change events, over HTTP: reading is public, writing needs a login with 2FA.
    [TestClass]
    public class EditAuthorizationTests : AccountTestBase
    {
        private const string Events = "api/HistoricalEvent/";
        private const string LiveTestPassword = "a-long-live-test-password";

        [TestMethod]
        public async Task Reading_NeedsNoLogin()
            => Assert.AreEqual(HttpStatusCode.OK, (await SendToAsync(HttpMethod.Get, Events + "GetFirst100")).StatusCode);

        [TestMethod]
        public async Task Writing_NeedsALogin()
        {
            Assert.AreEqual(HttpStatusCode.Unauthorized, (await CreateEventAsync(token: null)).StatusCode);
            Assert.AreEqual(HttpStatusCode.Unauthorized, (await CreateEventAsync(token: "nonsense")).StatusCode);
            Assert.AreEqual(HttpStatusCode.Unauthorized,
                (await SendToAsync(HttpMethod.Post, Events + "Update", SendableEvent())).StatusCode);
            Assert.AreEqual(HttpStatusCode.Unauthorized,
                (await SendToAsync(HttpMethod.Delete, Events + "Delete/" + Guid.NewGuid())).StatusCode);
            Assert.AreEqual(0, await CountEventsAsync());
        }

        [TestMethod]
        public async Task Writing_NeedsTwoFactor()
        {
            await SetupAsync(client);
            var token = Access(await LoginOkAsync());
            Assert.AreEqual(HttpStatusCode.Forbidden, (await CreateEventAsync(token)).StatusCode);
            Assert.AreEqual(HttpStatusCode.Forbidden,
                (await SendToAsync(HttpMethod.Post, Events + "Update", SendableEvent(), token)).StatusCode);
            Assert.AreEqual(HttpStatusCode.Forbidden,
                (await SendToAsync(HttpMethod.Delete, Events + "Delete/" + Guid.NewGuid(), token: token)).StatusCode);
        }

        [TestMethod]
        public async Task TheAuthorComesFromTheLogin_NotFromTheClient()
        {
            await SetupAsync(client);
            var (tokens, _) = await EnableTwoFactorAsync(await LoginOkAsync());

            var forged = SendableEvent();
            forged.RevisionAuthor = "someone else";
            var response = await CreateEventAsync(Access(tokens), forged);
            Assert.AreEqual(HttpStatusCode.OK, response.StatusCode, await response.Content.ReadAsStringAsync());

            var json = await (await SendToAsync(HttpMethod.Get, Events + "GetFirst100")).Content.ReadAsStringAsync();
            var saved = (JObject)JArray.Parse(json).Single();
            Assert.AreEqual("owner", (string?)saved["RevisionAuthor"]);
            Assert.IsNull(saved["RevisionAuthorId"], "the account id is not public");

            using var scope = app.Services.CreateScope();
            var db = scope.ServiceProvider.GetRequiredService<HistoryProjectDbContext>();
            Assert.AreEqual((await db.Users.SingleAsync()).Id, (await db.Events.SingleAsync()).RevisionAuthorId);
        }

        [TestMethod]
        public async Task TheLiveTestAccount_MayEdit_OnlyOnTheTestSite()
        {
            foreach (var (environment, expected) in new[]
            {
                ("Testing", HttpStatusCode.OK),
                ("Production", HttpStatusCode.Forbidden),
            })
            {
                await UseLiveTestAccountAsync(environment);
                var token = Access(await ReadAsync(await LoginAsync(AccountCreator.LiveTestEmail, LiveTestPassword)));
                var e = SendableEvent();
                Assert.AreEqual(expected, (await CreateEventAsync(token, e)).StatusCode, environment);
                Assert.AreEqual(expected,
                    (await SendToAsync(HttpMethod.Delete, Events + "Delete/" + e.EventId, token: token)).StatusCode, environment);
            }
        }

        [TestMethod]
        public async Task TheLiveTestAccount_FollowsItsSetting_AndLeavesSetupOpen()
        {
            await UseLiveTestAccountAsync("Testing");
            const string newPassword = "another-long-live-test-password";
            // Tries before the app knows the new password lock the account; knowing it unlocks it.
            for (int i = 0; i < 5; i++) await LoginAsync(AccountCreator.LiveTestEmail, newPassword);
            await EnsureLiveTestAccountAsync(newPassword);

            await AssertError(await LoginAsync(AccountCreator.LiveTestEmail, LiveTestPassword), HttpStatusCode.Unauthorized, "WrongLogin");
            Assert.AreEqual(HttpStatusCode.OK, (await LoginAsync(AccountCreator.LiveTestEmail, newPassword)).StatusCode);
            Assert.AreEqual(HttpStatusCode.OK, (await SetupAsync(client)).StatusCode);
        }

        [TestMethod]
        public async Task TheLiveTestAccount_IsNotMadeWithAMissingOrShortPassword()
        {
            await EnsureLiveTestAccountAsync(null);
            await EnsureLiveTestAccountAsync("too short");
            using var scope = app.Services.CreateScope();
            Assert.AreEqual(0, await scope.ServiceProvider.GetRequiredService<HistoryProjectDbContext>().Users.CountAsync());
        }

        // The lists are required in a request, though a direct call to the action does without.
        private static Event SendableEvent()
        {
            var e = TestSupport.ValidEvent(null);
            e.Tags = [];
            e.Sources = [];
            return e;
        }

        private Task<HttpResponseMessage> CreateEventAsync(string? token, Event? e = null)
            => SendToAsync(HttpMethod.Post, Events + "Create", e ?? SendableEvent(), token);

        private async Task<int> CountEventsAsync()
        {
            using var scope = app.Services.CreateScope();
            return await scope.ServiceProvider.GetRequiredService<HistoryProjectDbContext>().Events.CountAsync();
        }

        private async Task UseLiveTestAccountAsync(string environment)
        {
            app.Dispose();
            app = new AccountApp(SetupCode, environment);
            client = NewClient(app);
            await EnsureLiveTestAccountAsync(LiveTestPassword);
        }

        private async Task EnsureLiveTestAccountAsync(string? password)
        {
            using var scope = app.Services.CreateScope();
            await scope.ServiceProvider.GetRequiredService<AccountCreator>().EnsureLiveTestAccountAsync(password);
        }
    }
}
