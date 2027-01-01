using System.Linq;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.VisualStudio.TestTools.UnitTesting;
using WebAPI.Controllers;
using WebAPI.Models;

namespace WebAPI.Tests
{
    // Guards the read path the frontend depends on: GetFirst100 must return the latest
    // revision per EventId and eager-load the related entities (Tags, SpecificLocation, Region,
    // Sources+Authors) that eventMapper.backendToFrontend reads. EventImage carries only the
    // image Id, never the bytes (claudePlans/12); the client fetches them from GetImage.
    [TestClass]
    public class ReadEndpointContractTests
    {
        [TestMethod]
        public async Task GetFirst100_ReturnsLatestRevisionPerEvent_WithRelatedEntities()
        {
            var dbName = Guid.NewGuid().ToString();
            var eventA = Guid.NewGuid();
            var eventB = Guid.NewGuid();

            // Seed with one context: event A has two revisions, event B has one.
            using (var seed = TestSupport.NewInMemoryContext(dbName))
            {
                seed.Events.Add(TestSupport.FullyPopulatedEvent(eventA, 1, "A rev1"));
                seed.Events.Add(TestSupport.FullyPopulatedEvent(eventA, 2, "A rev2"));
                seed.Events.Add(TestSupport.FullyPopulatedEvent(eventB, 1, "B rev1"));
                seed.SaveChanges();
            }

            // Query with a fresh context (nothing tracked) so a missing .Include would show up.
            using var query = TestSupport.NewInMemoryContext(dbName);
            var controller = TestSupport.NewController(query);

            var result = await controller.GetFirst100();

            var ok = result.Result as OkObjectResult;
            Assert.IsNotNull(ok, "GetFirst100 should return 200 OK");
            var events = (ok.Value as IEnumerable<Event>)?.ToList();
            Assert.IsNotNull(events);

            // Latest-only per EventId: A(rev2) + B(rev1) = 2 events.
            Assert.AreEqual(2, events!.Count);
            var a = events.Single(e => e.EventId == eventA);
            Assert.AreEqual(2, a.Revision, "should return the latest revision of event A");
            Assert.AreEqual("A rev2", a.Title);

            // Image: Id of the stored row, no bytes.
            Guid storedImageId;
            using (var check = TestSupport.NewInMemoryContext(dbName))
            {
                storedImageId = check.Events
                    .Where(e => e.EventId == eventA && e.Revision == 2)
                    .Select(e => EF.Property<Guid>(e, "EventImageId"))
                    .Single();
            }
            Assert.IsNotNull(a.EventImage);
            Assert.AreEqual(storedImageId, a.EventImage!.Id);
            Assert.AreEqual(0, a.EventImage.ImageBinary.Length, "GetFirst100 must not send image bytes");

            // Eager-loaded related entities (populated only because the controller .Includes them).
            Assert.IsNotNull(a.SpecificLocation);
            Assert.IsNotNull(a.Region);
            Assert.AreEqual(3, a.Region!.Count);
            Assert.IsNotNull(a.Tags);
            Assert.IsTrue(a.Tags!.Any());
            Assert.AreEqual(1, a.SourceRecord!.Authors!.Count);
            Assert.IsNotNull(a.Sources);
            Assert.IsTrue(a.Sources!.Any());
            Assert.IsNotNull(a.Sources!.First().Authors);
            Assert.IsTrue(a.Sources!.First().Authors.Any());
        }

        // Seeds `events` events (event 0 with two revisions) and returns the db name.
        private static string SeedEvents(int events)
        {
            var dbName = Guid.NewGuid().ToString();
            using var seed = TestSupport.NewInMemoryContext(dbName);
            for (int i = 0; i < events; i++)
            {
                var eventId = Guid.NewGuid();
                seed.Events.Add(TestSupport.FullyPopulatedEvent(eventId, 1, $"E{i} rev1"));
                if (i == 0)
                {
                    seed.Events.Add(TestSupport.FullyPopulatedEvent(eventId, 2, $"E{i} rev2"));
                }
            }
            seed.SaveChanges();
            return dbName;
        }

        private static async Task<List<Event>> GetRandom(string dbName, int count)
        {
            using var query = TestSupport.NewInMemoryContext(dbName);
            var result = await TestSupport.NewController(query).GetRandom(count);
            var ok = result.Result as OkObjectResult;
            Assert.IsNotNull(ok, "GetRandom should return 200 OK");
            return (ok.Value as IEnumerable<Event>)!.ToList();
        }

        [TestMethod]
        public async Task GetRandom_ReturnsCountDistinctLatestRevisions_WithContract()
        {
            var dbName = SeedEvents(15);
            var events = await GetRandom(dbName, 10);

            Assert.AreEqual(10, events.Count);
            Assert.AreEqual(10, events.Select(e => e.EventId).Distinct().Count(), "no event twice");
            Assert.IsFalse(events.Any(e => e.Title == "E0 rev1"), "only the latest revision of an event");
            foreach (var e in events)
            {
                Assert.IsNotNull(e.SpecificLocation);
                Assert.IsNotNull(e.Region);
                Assert.IsTrue(e.Tags!.Any());
                Assert.IsTrue(e.Sources!.First().Authors.Any());
                Assert.IsNotNull(e.EventImage);
                Assert.AreEqual(0, e.EventImage!.ImageBinary.Length, "GetRandom must not send image bytes");
            }
        }

        [TestMethod]
        public async Task GetRandom_FewerEventsThanCount_ReturnsAll()
        {
            var dbName = SeedEvents(3);
            var events = await GetRandom(dbName, 10);
            Assert.AreEqual(3, events.Count);
            Assert.IsTrue(events.Any(e => e.Title == "E0 rev2"));
        }

        [TestMethod]
        public async Task GetRandom_ClampsCount()
        {
            var dbName = SeedEvents(HistoricalEventController.MaxRandomCount + 10);
            Assert.AreEqual(HistoricalEventController.MaxRandomCount, (await GetRandom(dbName, 1000)).Count);
            Assert.AreEqual(1, (await GetRandom(dbName, 0)).Count);
            Assert.AreEqual(1, (await GetRandom(dbName, -5)).Count);
        }

        [TestMethod]
        public async Task GetRandom_PicksDifferentEventsAcrossCalls()
        {
            // 40 events, pick 10: the chance two calls return the same set is negligible.
            var dbName = SeedEvents(40);
            var first = (await GetRandom(dbName, 10)).Select(e => e.EventId).ToHashSet();
            var differed = false;
            for (int i = 0; i < 5 && !differed; i++)
            {
                differed = !first.SetEquals((await GetRandom(dbName, 10)).Select(e => e.EventId));
            }
            Assert.IsTrue(differed, "repeated calls should not always return the same events");
        }
    }
}
