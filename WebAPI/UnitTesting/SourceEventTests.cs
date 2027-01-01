using System.Text.Json;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.VisualStudio.TestTools.UnitTesting;
using WebAPI.Models;
using WebAPI.Validation;

namespace WebAPI.Tests
{
    // Events that record the creation of a source: the source record (claudePlans/17, 18).
    [TestClass]
    public class SourceEventTests
    {
        private static Event SourceEvent(string? isbn, bool noIsbn = false, params string[] authors)
        {
            var e = TestSupport.ValidEvent(null);
            e.EventIsCreationOfSource = true;
            e.SourceRecord = new SourceRecord
            {
                Title = "A Source",
                Kind = SourceKind.Modern,
                ISBN = isbn,
                NoIsbnAvailable = noIsbn,
                CheckAt = "Library",
                Authors = authors.Select((name, i) => new EventSourceCreator { Name = name, OrderIndex = i }).ToList(),
            };
            return e;
        }

        private static async Task<(IActionResult Result, Event? Stored)> Post(Event e, Event? cited = null)
        {
            var dbName = Guid.NewGuid().ToString();
            if (cited is not null)
            {
                using var seed = TestSupport.NewInMemoryContext(dbName);
                await TestSupport.NewController(seed).Create(cited);
            }
            using (var db = TestSupport.NewInMemoryContext(dbName))
            {
                var result = await TestSupport.NewController(db).Create(e);
                using var verify = TestSupport.NewInMemoryContext(dbName);
                return (result.Result!, await verify.Events.Include(x => x.SourceRecord!.Authors).SingleOrDefaultAsync(x => x.EventId == e.EventId));
            }
        }

        private static async Task AssertRejected(Event e, string messagePart)
        {
            var (result, stored) = await Post(e);
            Assert.IsInstanceOfType(result, typeof(UnprocessableEntityObjectResult));
            StringAssert.Contains((string)((UnprocessableEntityObjectResult)result).Value!, messagePart);
            Assert.IsNull(stored);
        }

        [TestMethod]
        public void Isbn_MatchesContract()
        {
            string? path = null;
            for (var probe = new DirectoryInfo(AppContext.BaseDirectory); probe is not null; probe = probe.Parent)
            {
                var candidate = Path.Combine(probe.FullName, "npmfrontend", "tests", "fixtures", "isbnContract.json");
                if (File.Exists(candidate)) { path = candidate; break; }
            }
            Assert.IsNotNull(path, "Could not locate npmfrontend/tests/fixtures/isbnContract.json. "
                + "If the fixture moved, update BOTH sides of this contract.");

            var cases = JsonDocument.Parse(File.ReadAllText(path!)).RootElement.GetProperty("cases").EnumerateArray().ToList();
            Assert.IsTrue(cases.Count > 0);
            foreach (var c in cases)
            {
                var name = c.GetProperty("name").GetString();
                var isbn = c.GetProperty("isbn").GetString();
                Assert.AreEqual(c.GetProperty("valid").GetBoolean(), Isbn.IsValid(isbn), name);
                if (c.TryGetProperty("normalized", out var normalized))
                {
                    Assert.AreEqual(normalized.GetString(), Isbn.Normalize(isbn), name);
                }
            }
        }

        [TestMethod]
        public async Task SourceWithIsbn_NeedsNoSource_AndIsStoredNormalizedWithItsAuthors()
        {
            var (result, stored) = await Post(SourceEvent("978-0-306-40615-7", false, "Second to none", "Another"));
            Assert.IsInstanceOfType(result, typeof(OkObjectResult));
            Assert.AreEqual("9780306406157", stored!.SourceRecord!.ISBN);
            Assert.IsFalse(stored.SourceRecord.NoIsbnAvailable);
            CollectionAssert.AreEqual(new[] { "Second to none", "Another" },
                stored.SourceRecord.Authors!.OrderBy(x => x.OrderIndex).Select(x => x.Name).ToArray());
        }

        [TestMethod]
        public async Task SourceWithoutIsbn_IsRejected_UnlessNoIsbnIsChecked()
        {
            await AssertRejected(SourceEvent(null), "needs its ISBN");
            await AssertRejected(SourceEvent(" - "), "needs its ISBN");

            var (result, stored) = await Post(SourceEvent("", noIsbn: true));
            Assert.IsInstanceOfType(result, typeof(OkObjectResult));
            Assert.IsNull(stored!.SourceRecord!.ISBN);
            Assert.IsTrue(stored.SourceRecord.NoIsbnAvailable);
        }

        [TestMethod]
        public async Task BadIsbn_IsRejected()
        {
            await AssertRejected(SourceEvent("9780306406158"), "not a valid ISBN");
        }

        [DataTestMethod]
        [DataRow("9780306406157")]
        [DataRow("9780306406158")]
        public async Task NoIsbnAvailable_DiscardsAnIsbnThatCameWithIt(string isbn)
        {
            var (result, stored) = await Post(SourceEvent(isbn, noIsbn: true));
            Assert.IsInstanceOfType(result, typeof(OkObjectResult));
            Assert.IsNull(stored!.SourceRecord!.ISBN);
            Assert.IsTrue(stored.SourceRecord.NoIsbnAvailable);
        }

        [TestMethod]
        public async Task BlankOrTooManyAuthors_AreRejected()
        {
            await AssertRejected(SourceEvent("9780306406157", false, "A", " "), "cannot be blank");
            var many = Enumerable.Range(0, EventValidation.MaxAuthorsPerSource + 1).Select(i => $"a{i}").ToArray();
            await AssertRejected(SourceEvent("9780306406157", false, many), "cannot exceed");
        }

        [TestMethod]
        public async Task EventThatIsNotASource_StoresNoSourceFields()
        {
            var source = SourceEvent(null, true);
            var e = SourceEvent("not checked", true, "Someone");
            e.EventIsCreationOfSource = false;
            e.Citations = [new EventCitation { SourceEventId = source.EventId }];
            var (result, stored) = await Post(e, source);
            Assert.IsInstanceOfType(result, typeof(OkObjectResult));
            Assert.IsNull(stored!.SourceRecord);
        }

        [TestMethod]
        public async Task SourceWithoutRecordTitleOrKind_IsRejected()
        {
            var e = SourceEvent(null, true);
            e.SourceRecord = null;
            await AssertRejected(e, "reload the page");

            e = SourceEvent(null, true);
            e.SourceRecord!.Title = " ";
            await AssertRejected(e, "needs a title");

            e = SourceEvent(null, true);
            e.SourceRecord!.Kind = null;
            await AssertRejected(e, "needs a kind");
        }

        [DataTestMethod]
        [DataRow(SourceKind.Modern, "without an ISBN")]
        [DataRow(SourceKind.Ancient, "An ancient text needs")]
        [DataRow(SourceKind.Object, "An object needs")]
        public async Task ASourceWithNothingToCheckItBy_IsRejected(SourceKind kind, string message)
        {
            var e = SourceEvent(null, true);
            e.SourceRecord!.Kind = kind;
            e.SourceRecord.CheckAt = " ";
            await AssertRejected(e, message);
        }

        [DataTestMethod]
        [DataRow(SourceKind.Ancient)]
        [DataRow(SourceKind.Object)]
        public async Task OnlyAModernWorkHasAnIsbn(SourceKind kind)
        {
            var e = SourceEvent("nonsense", true);
            e.SourceRecord!.Kind = kind;
            e.SourceRecord.Title = " Saturnalia ";
            e.SourceRecord.CheckAt = " Museo Nazionale Romano ";
            var (result, stored) = await Post(e);
            Assert.IsInstanceOfType(result, typeof(OkObjectResult));
            Assert.AreEqual(kind, stored!.SourceRecord!.Kind);
            Assert.AreEqual("Saturnalia", stored.SourceRecord.Title);
            Assert.AreEqual("Museo Nazionale Romano", stored.SourceRecord.CheckAt);
            Assert.IsNull(stored.SourceRecord.ISBN);
            Assert.IsFalse(stored.SourceRecord.NoIsbnAvailable);
        }
    }
}
