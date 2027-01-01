using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using WebAPI.ModelDTOs;
using WebAPI.Models;
using WebAPI.Validation;

namespace WebAPI.Tests
{
    // Events citing source events, and searching for them (claudePlans/17).
    [TestClass]
    public class CitationTests
    {
        private readonly string dbName = Guid.NewGuid().ToString();

        // A new context per call, as in real requests.
        private async Task<IActionResult> PostAsync(Event e)
        {
            using var db = TestSupport.NewInMemoryContext(dbName);
            return (await TestSupport.NewController(db).Create(e)).Result!;
        }

        private async Task PostOkAsync(Event e)
        {
            var result = await PostAsync(e);
            Assert.IsInstanceOfType(result, typeof(OkObjectResult), (result as ObjectResult)?.Value?.ToString());
        }

        private async Task AssertRejectedAsync(Event e, string messagePart)
        {
            var result = await PostAsync(e);
            Assert.IsInstanceOfType(result, typeof(UnprocessableEntityObjectResult));
            StringAssert.Contains((string)((ObjectResult)result).Value!, messagePart);
        }

        private async Task<Event> ReadAsync(Guid eventId)
        {
            using var db = TestSupport.NewInMemoryContext(dbName);
            return (Event)((ObjectResult)(await TestSupport.NewController(db).GetLatestRevision(eventId)).Result!).Value!;
        }

        private async Task<List<string>> SearchAsync(string? text)
        {
            using var db = TestSupport.NewInMemoryContext(dbName);
            var found = (List<CitedSource>)((ObjectResult)(await TestSupport.NewController(db).SearchSources(text)).Result!).Value!;
            return found.Select(x => x.Title).ToList();
        }

        private static Event Source(string title, Guid? id = null, int year = 110, string? isbn = null, params string[] authors)
        {
            var e = TestSupport.ValidEvent(null);
            e.EventId = id ?? Guid.NewGuid();
            e.Title = $"Publication of \"{title}\"";
            e.LBYear = e.UBYear = year;
            e.SourceRecord = new SourceRecord
            {
                Title = title,
                Kind = SourceKind.Modern,
                ISBN = isbn,
                NoIsbnAvailable = isbn is null,
                CheckAt = "Library",
                Authors = authors.Select((name, i) => new EventSourceCreator { Name = name, OrderIndex = i }).ToList(),
            };
            return e;
        }

        private static Event Citing(params Guid[] sources)
        {
            var e = TestSupport.ValidEvent(null);
            e.EventIsCreationOfSource = false;
            e.LBYear = e.UBYear = -44;
            e.Citations = sources.Select((id, i) => new EventCitation { SourceEventId = id, OrderIndex = i }).ToList();
            return e;
        }

        [TestMethod]
        public async Task AnEvent_ShowsItsSourceAsItIsNow_AndRemembersTheRevisionItCited()
        {
            var source = Source("Lives", authors: ["Suetonius", "A Translator"]);
            await PostOkAsync(source);
            var e = Citing(source.EventId);
            e.Citations![0].Where = "Caesar 82";
            e.Citations[0].SourceRevision = 99; // not the client's to say
            await PostOkAsync(e);

            await PostOkAsync(Source("The Twelve Caesars", source.EventId, authors: ["Suetonius"]));
            var citation = (await ReadAsync(e.EventId)).Citations!.Single();
            Assert.AreEqual("The Twelve Caesars", citation.Source!.Title);
            Assert.AreEqual(2, citation.Source.Revision);
            Assert.AreEqual("Suetonius", citation.Source.Authors.Single());
            Assert.AreEqual("Caesar 82", citation.Where);
            Assert.AreEqual(1, citation.SourceRevision);

            // Editing the event doesn't change what was cited back then.
            var edit = Citing(source.EventId);
            edit.EventId = e.EventId;
            await PostOkAsync(edit);
            var edited = await ReadAsync(e.EventId);
            Assert.AreEqual(2, edited.Revision);
            Assert.AreEqual(1, edited.Citations!.Single().SourceRevision);
        }

        [TestMethod]
        public async Task EveryReadEndpoint_ReturnsTheCitedSource()
        {
            var source = Source("Lives");
            await PostOkAsync(source);
            var e = Citing(source.EventId);
            await PostOkAsync(e);

            using var db = TestSupport.NewInMemoryContext(dbName);
            var controller = TestSupport.NewController(db);
            static object Value<T>(ActionResult<T> result) => ((ObjectResult)result.Result!).Value!;
            foreach (var events in new[]
            {
                (IEnumerable<Event>)Value(await controller.GetFirst100()),
                (IEnumerable<Event>)Value(await controller.GetRandom(10)),
                (IEnumerable<Event>)Value(await controller.GetAllRevisions(e.EventId)),
                [(Event)Value(await controller.GetSpecificRevision(e.EventId, 1))],
            })
            {
                Assert.AreEqual("Lives", events.Single(x => x.EventId == e.EventId).Citations!.Single().Source!.Title);
            }
        }

        [TestMethod]
        public async Task AnEventThatIsNotASource_NeedsAtLeastOne()
            => await AssertRejectedAsync(Citing(), "at least one source");

        [TestMethod]
        public async Task ACitation_MustPointAtAnotherSourceEvent()
        {
            var plainSource = Source("Lives");
            await PostOkAsync(plainSource);
            var plain = Citing(plainSource.EventId);
            await PostOkAsync(plain);

            await AssertRejectedAsync(Citing(Guid.NewGuid()), "doesn't exist");
            await AssertRejectedAsync(Citing(plain.EventId), "isn't marked");
            await AssertRejectedAsync(Citing(plainSource.EventId, plainSource.EventId), "only be added once");

            var self = Source("Itself");
            self.Citations = [new EventCitation { SourceEventId = self.EventId }];
            await AssertRejectedAsync(self, "its own source");

            await AssertRejectedAsync(Citing(Enumerable.Range(0, EventValidation.MaxSources + 1).Select(_ => Guid.NewGuid()).ToArray()), "Cannot exceed");
        }

        private static Event Linked(Event source, CitationLink link, params Guid[] to)
        {
            source.Citations = to.Select((id, i) => new EventCitation { SourceEventId = id, Link = link, OrderIndex = i }).ToList();
            return source;
        }

        [TestMethod]
        public async Task AWork_DrawsOnOlderOnes_AndIsSupportedByNewerOnes()
        {
            var original = Source("Lives", year: 110);
            await PostOkAsync(original);
            await PostOkAsync(Linked(Source("Lives, edited", year: 1998), CitationLink.DrawsOn, original.EventId));
            await AssertRejectedAsync(Linked(Source("Edited", year: 1998), CitationLink.SupportedBy, original.EventId), "before the event happened");

            var study = Source("Study", year: 1977);
            await PostOkAsync(study);
            await PostOkAsync(Linked(Source("Saturnalia", year: 431), CitationLink.SupportedBy, study.EventId));
            await AssertRejectedAsync(Linked(Source("Saturnalia", year: 431), CitationLink.DrawsOn, study.EventId), "written after it");

            var plain = Citing(study.EventId);
            plain.Citations![0].Link = CitationLink.DrawsOn;
            await AssertRejectedAsync(plain, "Only a source can draw on");
        }

        [TestMethod]
        public async Task AnAncientTextWithASupportingSource_NeedsNoPlaceToCheckIt()
        {
            var study = Source("Study", year: 1977);
            await PostOkAsync(study);
            Event Text(CitationLink link)
            {
                var e = Linked(Source("Saturnalia", year: 1977), link, study.EventId);
                e.SourceRecord!.Kind = SourceKind.Ancient;
                e.SourceRecord.CheckAt = null;
                return e;
            }
            await AssertRejectedAsync(Text(CitationLink.DrawsOn), "An ancient text needs");
            await PostOkAsync(Text(CitationLink.SupportedBy));
        }

        [TestMethod]
        public async Task SupportInACircle_IsRefusedWithItsPath_ButDrawingOnIsFine()
        {
            Event a = Source("A"), b = Source("B"), c = Source("C");
            await PostOkAsync(c);
            await PostOkAsync(Linked(b, CitationLink.SupportedBy, c.EventId));
            await PostOkAsync(Linked(a, CitationLink.SupportedBy, b.EventId, c.EventId));

            await AssertRejectedAsync(Linked(Source("B", b.EventId), CitationLink.SupportedBy, a.EventId),
                "A is supported by B, so it can't");
            await PostOkAsync(Linked(Source("A", a.EventId), CitationLink.SupportedBy, b.EventId));
            await AssertRejectedAsync(Linked(Source("C", c.EventId), CitationLink.SupportedBy, a.EventId),
                "A is supported by B, which is supported by C, so it can't");
            await PostOkAsync(Linked(Source("C", c.EventId), CitationLink.DrawsOn, a.EventId));
        }

        [TestMethod]
        public async Task GetSupport_FollowsOnlySupport_AndListsASharedSourceOnce()
        {
            Event a = Source("A"), b = Source("B"), c = Source("C"), background = Source("Background");
            foreach (var e in new[] { c, background }) await PostOkAsync(e);
            await PostOkAsync(Linked(b, CitationLink.SupportedBy, c.EventId));
            Linked(a, CitationLink.SupportedBy, b.EventId, c.EventId, background.EventId);
            a.Citations![0].Where = "p. 3";
            a.Citations[2].Link = CitationLink.DrawsOn;
            await PostOkAsync(a);

            using var db = TestSupport.NewInMemoryContext(dbName);
            var found = (List<SupportedSource>)((ObjectResult)(await TestSupport.NewController(db).GetSupport(a.EventId)).Result!).Value!;
            CollectionAssert.AreEquivalent(new[] { "A", "B", "C" }, found.Select(x => x.Source.Title).ToList());
            CollectionAssert.AreEqual(new[] { new Support(b.EventId, "p. 3"), new Support(c.EventId, null) },
                found.Single(x => x.Source.Title == "A").SupportedBy);
        }

        [TestMethod]
        public async Task GetCiting_ListsWhatTheNewestRevisionsCite_WithTheKindOfLink()
        {
            Event source = Source("A"), study = Source("Study"), other = Source("Other");
            foreach (var e in new[] { source, other }) await PostOkAsync(e);
            Linked(study, CitationLink.DrawsOn, source.EventId);
            await PostOkAsync(study);
            var battle = Citing(source.EventId);
            battle.Title = "Battle";
            battle.Citations![0].Where = "p. 3";
            await PostOkAsync(battle);
            // Cited it once, but no longer.
            var moved = Citing(source.EventId);
            await PostOkAsync(moved);
            var newer = Citing(other.EventId);
            (newer.EventId, newer.Revision) = (moved.EventId, 2);
            await PostOkAsync(newer);

            using var db = TestSupport.NewInMemoryContext(dbName);
            var found = (List<CitingEvent>)((ObjectResult)(await TestSupport.NewController(db).GetCiting(source.EventId)).Result!).Value!;
            CollectionAssert.AreEquivalent(
                new[] { (battle.EventId, (string?)null, CitationLink.SupportedBy, (string?)"p. 3"), (study.EventId, "Study", CitationLink.DrawsOn, null) },
                found.Select(x => (x.EventId, x.SourceTitle, x.Link, x.Where)).ToList());
        }

        [TestMethod]
        public async Task ASourceWrittenBeforeTheEvent_IsRejectedByName()
        {
            var early = Source("Early Chronicle", year: -50);
            await PostOkAsync(early);
            await AssertRejectedAsync(Citing(early.EventId), "Early Chronicle");

            var sameYear = Source("Same Year", year: -44);
            await PostOkAsync(sameYear);
            await PostOkAsync(Citing(sameYear.EventId));
        }

        [TestMethod]
        public async Task TypedInSources_AreRefusedWithAnExplanation()
        {
            var e = Citing();
            e.Sources = [new EventSource { Title = "Typed" }];
            await AssertRejectedAsync(e, "reload the page");
        }

        [TestMethod]
        public async Task ACitedSource_StaysASource_AndCannotBeDeleted()
        {
            var source = Source("Lives");
            await PostOkAsync(source);
            var other = Source("Other");
            await PostOkAsync(other);
            var e = Citing(source.EventId);
            await PostOkAsync(e);

            var unmarked = Citing(other.EventId);
            unmarked.EventId = source.EventId;
            await AssertRejectedAsync(unmarked, "has to stay marked");
            using (var db = TestSupport.NewInMemoryContext(dbName))
            {
                Assert.IsInstanceOfType(await TestSupport.NewController(db).Delete(source.EventId), typeof(ConflictObjectResult));
            }

            // Once nothing cites it, it may change, but the history still needs it.
            var edit = Citing(other.EventId);
            edit.EventId = e.EventId;
            await PostOkAsync(edit);
            unmarked = Citing(other.EventId);
            unmarked.EventId = source.EventId;
            await PostOkAsync(unmarked);
            using (var db = TestSupport.NewInMemoryContext(dbName))
            {
                Assert.IsInstanceOfType(await TestSupport.NewController(db).Delete(source.EventId), typeof(ConflictObjectResult));
                Assert.IsInstanceOfType(await TestSupport.NewController(db).Delete(e.EventId), typeof(OkObjectResult));
                Assert.IsInstanceOfType(await TestSupport.NewController(db).Delete(source.EventId), typeof(OkObjectResult));
                Assert.AreEqual(0, await db.Citations.CountAsync());
            }
        }

        [TestMethod]
        public async Task Search_FindsSourcesByTitleAuthorAndIsbn()
        {
            await PostOkAsync(Source("The Twelve Caesars", isbn: "978-0-306-40615-7", authors: ["Suetonius"]));
            await PostOkAsync(Source("Gallic War", isbn: "080442957X", authors: ["Julius Caesar"]));
            var renamed = Source("Old Name 1984");
            await PostOkAsync(renamed);
            await PostOkAsync(Source("New Name 1984", renamed.EventId));
            var source = Source("Zonaras");
            await PostOkAsync(source);
            var plain = Citing(source.EventId);
            plain.Title = "Caesar dies";
            await PostOkAsync(plain);

            CollectionAssert.AreEqual(new[] { "Gallic War", "The Twelve Caesars" }, await SearchAsync("Caesar"));
            CollectionAssert.AreEqual(new[] { "The Twelve Caesars" }, await SearchAsync(" Suetonius  Caesars "));
            CollectionAssert.AreEqual(new[] { "New Name 1984" }, await SearchAsync("Name"));
            CollectionAssert.AreEqual(new[] { "New Name 1984" }, await SearchAsync("1984"));
            CollectionAssert.AreEqual(new[] { "The Twelve Caesars" }, await SearchAsync("9780306406157"));
            CollectionAssert.AreEqual(new[] { "The Twelve Caesars" }, await SearchAsync("0-306-40615-2"), "the same book's older ISBN");
            CollectionAssert.AreEqual(new[] { "The Twelve Caesars" }, await SearchAsync("978-0-306"));
            Assert.AreEqual(0, (await SearchAsync("9791090636071")).Count);
            Assert.AreEqual(4, (await SearchAsync(null)).Count);
        }
    }
}
