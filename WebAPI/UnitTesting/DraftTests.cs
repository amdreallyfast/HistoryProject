using System.Net;
using System.Security.Claims;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using WebAPI.Controllers;
using WebAPI.ModelDTOs;
using WebAPI.Models;

namespace WebAPI.Tests
{
    // One saved draft per account, readable only by its owner (claudePlans/17).
    [TestClass]
    public class DraftTests : AccountTestBase
    {
        private static readonly Guid Alice = Guid.NewGuid();
        private static readonly Guid Bob = Guid.NewGuid();
        private readonly string dbName = Guid.NewGuid().ToString();

        // A new context per call, as in real requests.
        private DraftController As(Guid user)
        {
            var identity = new ClaimsIdentity([new Claim(ClaimTypes.NameIdentifier, user.ToString())], "test");
            return new DraftController(TestSupport.NewInMemoryContext(dbName))
            {
                ControllerContext = new ControllerContext
                {
                    HttpContext = new DefaultHttpContext { User = new ClaimsPrincipal(identity) },
                },
            };
        }

        private static SaveDraftRequest Request(string title, Guid? replaces = null, byte[]? image = null, Guid? eventId = null)
            => new(title, eventId ?? Guid.NewGuid(), $"{{\"title\":\"{title}\"}}", image, replaces);

        private static T Value<T>(ActionResult<T> result, Type kind)
        {
            Assert.IsInstanceOfType(result.Result, kind);
            return (T)((ObjectResult)result.Result!).Value!;
        }

        private async Task<DraftSummary> SaveAsync(Guid user, SaveDraftRequest request)
            => Value(await As(user).Save(request), typeof(OkObjectResult));

        private async Task<DraftDetails> ReadAsync(Guid user)
            => Value(await As(user).GetContent(), typeof(OkObjectResult));

        [TestMethod]
        public async Task ASavedDraft_ComesBackWithItsImage()
        {
            Assert.IsInstanceOfType((await As(Alice).Get()).Result, typeof(NoContentResult));
            Assert.IsInstanceOfType((await As(Alice).GetContent()).Result, typeof(NotFoundObjectResult));

            var saved = await SaveAsync(Alice, Request("Caesar", image: TestSupport.PngBytes()));
            Assert.AreEqual(saved, Value(await As(Alice).Get(), typeof(OkObjectResult)));
            var draft = await ReadAsync(Alice);
            Assert.AreEqual("{\"title\":\"Caesar\"}", draft.Content);
            CollectionAssert.AreEqual(TestSupport.PngBytes(), draft.ImageBinary);
            Assert.IsNull(draft.NewerRevision);
        }

        [TestMethod]
        public async Task ADraft_IsOnlySeenAndDiscardedByItsOwner()
        {
            var alices = await SaveAsync(Alice, Request("Alice's"));
            Assert.IsInstanceOfType((await As(Bob).Get()).Result, typeof(NoContentResult));
            Assert.IsInstanceOfType((await As(Bob).GetContent()).Result, typeof(NotFoundObjectResult));

            await As(Bob).Discard(alices.Version);
            await SaveAsync(Bob, Request("Bob's", replaces: alices.Version));
            Assert.AreEqual("Alice's", (await ReadAsync(Alice)).Title);
            Assert.AreEqual("Bob's", (await ReadAsync(Bob)).Title);
        }

        [TestMethod]
        public async Task AnExistingDraft_IsReplacedOnlyWhenNamed()
        {
            var first = await SaveAsync(Alice, Request("First", image: TestSupport.PngBytes()));

            Assert.AreEqual(first, Value(await As(Alice).Save(Request("Second")), typeof(ConflictObjectResult)));
            Assert.AreEqual(first, Value(await As(Alice).Save(Request("Second", Guid.NewGuid())), typeof(ConflictObjectResult)));
            Assert.AreEqual("First", (await ReadAsync(Alice)).Title);

            var second = await SaveAsync(Alice, Request("Second", first.Version));
            Assert.AreNotEqual(first.Version, second.Version);
            var draft = await ReadAsync(Alice);
            Assert.AreEqual("Second", draft.Title);
            Assert.IsNull(draft.ImageBinary, "the first draft's image is gone");
        }

        [TestMethod]
        public async Task Discard_RemovesOnlyTheNamedVersion()
        {
            var first = await SaveAsync(Alice, Request("First"));
            var second = await SaveAsync(Alice, Request("Second", first.Version));
            await As(Alice).Discard(first.Version);
            Assert.AreEqual("Second", (await ReadAsync(Alice)).Title);
            await As(Alice).Discard(second.Version);
            Assert.IsInstanceOfType((await As(Alice).Get()).Result, typeof(NoContentResult));
        }

        [TestMethod]
        public async Task ADraft_SaysWhenItsEventGotANewerRevision()
        {
            var eventId = Guid.NewGuid();
            async Task AddRevisionAsync(int revision)
            {
                using var db = TestSupport.NewInMemoryContext(dbName);
                db.Events.Add(TestSupport.FullyPopulatedEvent(eventId, revision, "t"));
                await db.SaveChangesAsync();
            }

            await AddRevisionAsync(1);
            await SaveAsync(Alice, Request("Edit", eventId: eventId));
            Assert.IsNull((await ReadAsync(Alice)).NewerRevision);
            await AddRevisionAsync(2);
            Assert.AreEqual(new DraftNewerRevision(2, "test"), (await ReadAsync(Alice)).NewerRevision);
        }

        [TestMethod]
        public async Task TooLargeOrBadContent_IsRejected()
        {
            foreach (var request in new[]
            {
                Request("a") with { Content = "" },
                Request("a") with { Content = new string('x', DraftController.MaxContentLength + 1) },
                Request("a", image: [1, 2, 3, 4]),
            })
            {
                Assert.IsInstanceOfType((await As(Alice).Save(request)).Result, typeof(UnprocessableEntityObjectResult));
            }
            Assert.IsInstanceOfType((await As(Alice).Get()).Result, typeof(NoContentResult));
        }

        [TestMethod]
        public async Task OverHttp_DraftsNeedALoginWithTwoFactor()
        {
            var body = new { Title = "Caesar", EventId = Guid.NewGuid(), Content = "{}" };
            Assert.AreEqual(HttpStatusCode.Unauthorized, (await SendToAsync(HttpMethod.Get, "api/Draft")).StatusCode);
            Assert.AreEqual(HttpStatusCode.Unauthorized, (await SendToAsync(HttpMethod.Put, "api/Draft", body)).StatusCode);

            await SetupAsync(client);
            var tokens = await LoginOkAsync();
            Assert.AreEqual(HttpStatusCode.Forbidden, (await SendToAsync(HttpMethod.Get, "api/Draft", token: Access(tokens))).StatusCode);

            (tokens, _) = await EnableTwoFactorAsync(tokens);
            Assert.AreEqual(HttpStatusCode.NoContent, (await SendToAsync(HttpMethod.Get, "api/Draft", token: Access(tokens))).StatusCode);
            Assert.AreEqual(HttpStatusCode.OK, (await SendToAsync(HttpMethod.Put, "api/Draft", body, Access(tokens))).StatusCode);
            Assert.AreEqual(HttpStatusCode.Conflict, (await SendToAsync(HttpMethod.Put, "api/Draft", body, Access(tokens))).StatusCode);
            var saved = await ReadAsync(await SendToAsync(HttpMethod.Get, "api/Draft", token: Access(tokens)));
            Assert.AreEqual("Caesar", (string?)saved["Title"]);
        }
    }
}
