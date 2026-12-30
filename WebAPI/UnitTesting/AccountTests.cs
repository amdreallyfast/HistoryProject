using System.Net;
using System.Net.Http.Json;
using Newtonsoft.Json.Linq;

namespace WebAPI.Tests
{
    // The account endpoints over HTTP against the real pipeline, with an in-memory database.
    [TestClass]
    public class AccountTests : AccountTestBase
    {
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
            Assert.IsFalse((bool)me["CanEdit"]!, "editing needs 2FA");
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
            Assert.IsTrue((bool)me["CanEdit"]!);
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
        public async Task Login_AcceptsACodeThatJustRanOut_ButNotAnOldOne()
        {
            await SetupAsync(client);
            var (_, key) = await EnableTwoFactorAsync(await LoginOkAsync());
            Assert.AreEqual(HttpStatusCode.OK, (await LoginAsync(twoFactorCode: Totp(key, secondsAgo: 30))).StatusCode);
            await AssertError(await LoginAsync(twoFactorCode: Totp(key, secondsAgo: 300)), HttpStatusCode.Unauthorized, "WrongCode");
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
            var reply = await ReadAsync(await SendAsync(HttpMethod.Post, "TwoFactor/RecoveryCodes", new { }, Access(tokens)));
            var codes = reply["Codes"]!.Values<string>().ToList();
            Assert.AreEqual(10, codes.Count);

            Assert.AreEqual(HttpStatusCode.OK, (await LoginAsync(recoveryCode: codes[0])).StatusCode);
            await AssertError(await LoginAsync(recoveryCode: codes[0]), HttpStatusCode.Unauthorized, "WrongCode");
            var me = await ReadAsync(await SendAsync(HttpMethod.Get, "Me", token: Access(tokens)));
            Assert.AreEqual(9, (int)me["RecoveryCodesLeft"]!);
        }

        [TestMethod]
        public async Task NewRecoveryCodes_NeedTheWholeLogin_AfterTheFirstTime()
        {
            await SetupAsync(client);
            var (tokens, key) = await EnableTwoFactorAsync(await LoginOkAsync());
            async Task<int?> LeftAsync() => (int?)(await ReadAsync(await SendAsync(HttpMethod.Get, "Me", token: Access(tokens))))["RecoveryCodesLeft"];
            Task<HttpResponseMessage> Make(object body) => SendAsync(HttpMethod.Post, "TwoFactor/RecoveryCodes", body, Access(tokens));

            Assert.IsNull(await LeftAsync());
            var first = (await ReadAsync(await Make(new { })))["Codes"]!.Values<string>().ToList();

            await AssertError(await Make(new { }), HttpStatusCode.UnprocessableEntity, "WrongPassword");
            await AssertError(await Make(new { Password }), HttpStatusCode.UnprocessableEntity, "RequiresTwoFactor");
            await AssertError(await Make(new { Password, TwoFactorCode = "abcdef" }), HttpStatusCode.UnprocessableEntity, "WrongCode");
            Assert.AreEqual(10, await LeftAsync(), "the old codes still work");

            Assert.AreEqual(HttpStatusCode.OK, (await Make(new { Password, TwoFactorCode = Totp(key) })).StatusCode);
            await AssertError(await LoginAsync(recoveryCode: first[0]), HttpStatusCode.Unauthorized, "WrongCode");
        }

        [TestMethod]
        public async Task NewRecoveryCodes_NeedTheWholeLogin_AlsoWhenAllAreUsed()
        {
            await SetupAsync(client);
            var (tokens, _) = await EnableTwoFactorAsync(await LoginOkAsync());
            var codes = (await ReadAsync(await SendAsync(HttpMethod.Post, "TwoFactor/RecoveryCodes", new { }, Access(tokens))))["Codes"]!.Values<string>();
            foreach (var code in codes) Assert.AreEqual(HttpStatusCode.OK, (await LoginAsync(recoveryCode: code)).StatusCode);
            await AssertError(await SendAsync(HttpMethod.Post, "TwoFactor/RecoveryCodes", new { }, Access(tokens)),
                HttpStatusCode.UnprocessableEntity, "WrongPassword");
        }

        // ---- Old logins and wrong tries ----

        [TestMethod]
        public async Task ALoginFromBeforeAChange_IsRefusedEverywhere_AtOnce()
        {
            await SetupAsync(client);
            var (old, _) = await EnableTwoFactorAsync(await LoginOkAsync());
            Assert.AreEqual(HttpStatusCode.OK, (await SendAsync(HttpMethod.Post, "SignOutOthers", token: Access(old))).StatusCode);

            foreach (var (method, url) in new[]
            {
                (HttpMethod.Get, "api/Account/Me"),
                (HttpMethod.Post, "api/Account/SignOutOthers"),
                (HttpMethod.Post, "api/Account/Password"),
                (HttpMethod.Post, "api/Account/TwoFactor/Setup"),
                (HttpMethod.Post, "api/Account/TwoFactor/Enable"),
                (HttpMethod.Post, "api/Account/TwoFactor/Reset"),
                (HttpMethod.Post, "api/Account/TwoFactor/RecoveryCodes"),
                (HttpMethod.Post, "api/HistoricalEvent/Create"),
            })
            {
                var response = await SendToAsync(method, url, method == HttpMethod.Get ? null : new { }, Access(old));
                Assert.AreEqual(HttpStatusCode.Unauthorized, response.StatusCode, url);
            }
        }

        [TestMethod]
        public async Task ParallelWrongTries_AreAllCounted()
        {
            await SetupAsync(client);
            var (_, key) = await EnableTwoFactorAsync(await LoginOkAsync());
            var answers = await Task.WhenAll(Enumerable.Range(0, 25).Select(async _ =>
                (string)(await ReadAsync(await LoginAsync(twoFactorCode: "abcdef")))["Error"]!));

            Assert.IsTrue(answers.Count(x => x == "WrongCode") < 5, string.Join(",", answers));
            await AssertError(await LoginAsync(twoFactorCode: Totp(key)), HttpStatusCode.Unauthorized, "LockedOut");
        }

        [TestMethod]
        public async Task TheLastTryAllowed_StillWorksIfItIsRight()
        {
            await SetupAsync(client);
            var (_, key) = await EnableTwoFactorAsync(await LoginOkAsync());
            for (int i = 0; i < 4; i++) await LoginAsync(twoFactorCode: "abcdef");
            // Stopping before the code is not a wrong try.
            for (int i = 0; i < 3; i++) await AssertError(await LoginAsync(), HttpStatusCode.Unauthorized, "RequiresTwoFactor");
            Assert.AreEqual(HttpStatusCode.OK, (await LoginAsync(twoFactorCode: Totp(key))).StatusCode);
            // And the count starts again.
            await AssertError(await LoginAsync(twoFactorCode: "abcdef"), HttpStatusCode.Unauthorized, "WrongCode");
        }

        [TestMethod]
        public async Task ManyLoginRequests_FromOneAddress_AreRefused()
        {
            async Task<HttpResponseMessage> FromAsync(string forwardedFor)
            {
                var request = new HttpRequestMessage(HttpMethod.Post, "api/Account/Refresh") { Content = JsonContent.Create(new { RefreshToken = "x" }) };
                request.Headers.Add("X-Forwarded-For", forwardedFor);
                return await client.SendAsync(request);
            }
            for (int i = 0; i < 30; i++)
            {
                // What the client claims (the first address) makes no difference, nor does the port.
                Assert.AreEqual(HttpStatusCode.Unauthorized, (await FromAsync($"10.0.0.{i}, 203.0.113.5:{1000 + i}")).StatusCode);
            }
            await AssertError(await FromAsync("203.0.113.5:9"), HttpStatusCode.TooManyRequests, "TooManyRequests");
            Assert.AreEqual(HttpStatusCode.Unauthorized, (await FromAsync("203.0.113.6:9")).StatusCode);
        }

        // ---- Changing the account ----

        private const string NewPassword = "another good password";

        private Task<HttpResponseMessage> ChangePasswordAsync(JObject tokens, string current, string next)
            => SendAsync(HttpMethod.Post, "Password", new { CurrentPassword = current, NewPassword = next }, Access(tokens));

        [TestMethod]
        public async Task ChangePassword_EndsOtherLogins_AndKeepsThisOne()
        {
            await SetupAsync(client);
            var other = await LoginOkAsync();
            var response = await ChangePasswordAsync(await LoginOkAsync(), Password, NewPassword);
            Assert.AreEqual(HttpStatusCode.OK, response.StatusCode);

            Assert.AreEqual(HttpStatusCode.OK, (await RefreshAsync(await ReadAsync(response))).StatusCode);
            await AssertError(await RefreshAsync(other), HttpStatusCode.Unauthorized, "LoginExpired");
            await AssertError(await LoginAsync(), HttpStatusCode.Unauthorized, "WrongLogin");
            Assert.AreEqual(HttpStatusCode.OK, (await LoginAsync(password: NewPassword)).StatusCode);
        }

        [TestMethod]
        public async Task ChangePassword_RejectsAWrongOrShortPassword_AndLocksAfterFiveTries()
        {
            await SetupAsync(client);
            var tokens = await LoginOkAsync();
            await AssertError(await ChangePasswordAsync(tokens, Password, "short"), HttpStatusCode.UnprocessableEntity, "InvalidPassword");
            for (int i = 0; i < 4; i++)
            {
                await AssertError(await ChangePasswordAsync(tokens, "wrong password", NewPassword), HttpStatusCode.UnprocessableEntity, "WrongPassword");
            }
            await ChangePasswordAsync(tokens, "wrong password", NewPassword);
            await AssertError(await ChangePasswordAsync(tokens, Password, NewPassword), HttpStatusCode.UnprocessableEntity, "LockedOut");
        }

        [TestMethod]
        public async Task ResetTwoFactor_NeedsPasswordAndCode_ThenStartsOver()
        {
            await SetupAsync(client);
            var (tokens, oldKey) = await EnableTwoFactorAsync(await LoginOkAsync());
            var codes = (await ReadAsync(await SendAsync(HttpMethod.Post, "TwoFactor/RecoveryCodes", new { }, Access(tokens))))["Codes"]!
                .Values<string>().ToList();
            Task<HttpResponseMessage> Reset(object body) => SendAsync(HttpMethod.Post, "TwoFactor/Reset", body, Access(tokens));

            await AssertError(await Reset(new { Password = "wrong password", TwoFactorCode = Totp(oldKey) }), HttpStatusCode.UnprocessableEntity, "WrongPassword");
            await AssertError(await Reset(new { Password }), HttpStatusCode.UnprocessableEntity, "RequiresTwoFactor");
            await AssertError(await Reset(new { Password, TwoFactorCode = "abcdef" }), HttpStatusCode.UnprocessableEntity, "WrongCode");

            var response = await Reset(new { Password, RecoveryCode = codes[0] }); // the phone is gone
            Assert.AreEqual(HttpStatusCode.OK, response.StatusCode);
            var after = await ReadAsync(response);
            var me = await ReadAsync(await SendAsync(HttpMethod.Get, "Me", token: Access(after)));
            Assert.IsFalse((bool)me["TwoFactorEnabled"]!);
            Assert.IsFalse((bool)me["CanEdit"]!, "editing needs 2FA again");
            Assert.IsNull((int?)me["RecoveryCodesLeft"]);
            await AssertError(await RefreshAsync(tokens), HttpStatusCode.Unauthorized, "LoginExpired");

            var (_, newKey) = await EnableTwoFactorAsync(after);
            Assert.AreNotEqual(oldKey, newKey);
            Assert.AreEqual(HttpStatusCode.OK, (await LoginAsync(twoFactorCode: Totp(newKey))).StatusCode);
            await AssertError(await LoginAsync(recoveryCode: codes[1]), HttpStatusCode.Unauthorized, "WrongCode");
        }

        [TestMethod]
        public async Task SignOutOthers_KeepsOnlyThisLogin()
        {
            await SetupAsync(client);
            var other = await LoginOkAsync();
            var response = await SendAsync(HttpMethod.Post, "SignOutOthers", token: Access(await LoginOkAsync()));
            Assert.AreEqual(HttpStatusCode.OK, response.StatusCode);
            await AssertError(await RefreshAsync(other), HttpStatusCode.Unauthorized, "LoginExpired");
            Assert.AreEqual(HttpStatusCode.OK, (await RefreshAsync(await ReadAsync(response))).StatusCode);
        }
    }
}
