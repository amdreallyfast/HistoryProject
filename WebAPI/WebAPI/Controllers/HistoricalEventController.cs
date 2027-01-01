using System.ComponentModel.DataAnnotations;
using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Hosting;
using WebAPI;
using WebAPI.Accounts;
using WebAPI.ModelDTOs;
using WebAPI.Models;
using WebAPI.Validation;

namespace WebAPI.Controllers
{
    [Route("api/[controller]")]
    [ApiController]
    public class HistoricalEventController : ControllerBase
    {
        private readonly HistoryProjectDbContext dbContext;
        private readonly IWebHostEnvironment webHostEnvironment;
        private readonly Citations citations;
        private string uploadedFilePath = string.Empty;

        public HistoricalEventController(HistoryProjectDbContext dbContext, IWebHostEnvironment webHostEnvironment)
        {
            this.dbContext = dbContext;
            this.webHostEnvironment = webHostEnvironment;
            citations = new Citations(dbContext);
        }

        [Route("GetLatestRevision/{eventId}")]
        [HttpGet]
        public async Task<ActionResult<Event>> GetLatestRevision(Guid eventId)
        {
            var latestEvent = await dbContext.Events
                .Where(x => x.EventId == eventId)
                .OrderByDescending(x => x.Revision)
                .Include(x => x.Tags)
                .Include(x => x.EventImage)
                .Include(x => x.SpecificLocation)
                .Include(x => x.SourceRecord!.Authors)
                .Include(x => x.Citations)
                .Include(x => x.Region)
                .Include(x => x.Sources!)
                    .ThenInclude(source => source.Authors)
                .FirstOrDefaultAsync();
            if (latestEvent == null)
            {
                return NotFound($"Unknown HistoricalEvent Id: '{eventId}'");
            }

            await citations.AttachSourcesAsync([latestEvent]);
            return Ok(latestEvent);
        }

        [Route("GetAllRevisions/{eventId}")]
        [HttpGet]
        public async Task<ActionResult<IEnumerable<Event>>> GetAllRevisions(Guid eventId)
        {
            // RESPONSE CONTRACT: no image bytes. Each revision's EventImage is { Id, ImageBinary: "" },
            // or null when the revision has no image;
            // the client fetches an image by Id from GetImage/{imageId} only when it's shown, and
            // revisions sharing an image (see Create) fetch it once. Including the bytes made the
            // history payload grow with every revision (one full copy per revision).
            var eventRevisions = await dbContext.Events
                .Where(x => x.EventId == eventId)
                .OrderByDescending(x => x.Revision)   // biggest revision number first
                .Include(x => x.Tags)
                .Include(x => x.SpecificLocation)
                .Include(x => x.SourceRecord!.Authors)
                .Include(x => x.Citations)
                .Include(x => x.Region)
                .Include(x => x.Sources!)
                    .ThenInclude(source => source.Authors)
                .AsNoTracking()
                .ToListAsync();
            if (!eventRevisions.Any())
            {
                return NotFound($"Unknown HistoricalEvent EventId: '{eventId}'");
            }

            await AttachImageIdStubs(eventRevisions);
            await citations.AttachSourcesAsync(eventRevisions);

            //List<EventDto> dtos = eventRevisions.Select(x => x.ToDto()).ToList();
            return Ok(eventRevisions);
        }

        // Sets each event's EventImage to an Id-only stub ({ Id, ImageBinary: "" }), or null when
        // it has no image, without loading any image bytes. Used by the list endpoints
        // (GetFirst100, GetAllRevisions); the client fetches bytes from GetImage/{imageId} only
        // for the image it shows. The events must have been loaded without .Include(EventImage)
        // and AsNoTracking, so the stub is never mistaken for a real row.
        private async Task AttachImageIdStubs(List<Event> events)
        {
            var revisionIds = events.Select(x => x.Id).ToList();
            var imageIdByRevisionId = await dbContext.Events
                .Where(x => revisionIds.Contains(x.Id))
                .Select(x => new { x.Id, ImageId = EF.Property<Guid?>(x, "EventImageId") })
                .ToDictionaryAsync(x => x.Id, x => x.ImageId);
            foreach (var e in events)
            {
                e.EventImage = imageIdByRevisionId[e.Id] is Guid imageId
                    ? new EventImage { Id = imageId }
                    : null;
            }
        }

        // An image's raw bytes, by image row Id (from an event's EventImage.Id). Image rows are
        // never modified after insert (a changed image is a new row), so the response can be
        // cached indefinitely by the browser. 204 if the row exists but holds no image (no longer
        // written since claudePlans/9, where "no image" became no row; kept for safety).
        [Route("GetImage/{imageId}")]
        [HttpGet]
        public async Task<ActionResult> GetImage(Guid imageId)
        {
            var bytes = await dbContext.Images
                .Where(i => i.Id == imageId)
                .Select(i => i.ImageBinary)
                .FirstOrDefaultAsync();
            if (bytes is null)
            {
                return NotFound($"Unknown image Id: '{imageId}'");
            }

            Response.Headers.CacheControl = "public, max-age=31536000, immutable";
            if (bytes.Length == 0)
            {
                return NoContent();
            }
            // Create only accepts PNG or JPEG (EventValidation), so sniff between those two.
            var contentType = bytes.Length >= 4 && bytes[0] == 0x89 && bytes[1] == 0x50 && bytes[2] == 0x4e && bytes[3] == 0x47
                ? "image/png"
                : "image/jpeg";
            return File(bytes, contentType);
        }

        [Route("GetSpecificRevision/{eventId}/{revision}")]
        [HttpGet]
        public async Task<ActionResult<Event>> GetSpecificRevision(Guid eventId, int revision)
        {
            var specificRevision = await dbContext.Events
                // EventId, not Id. Id is the per-revision primary key; EventId is the key shared
                // across an event's revisions, which is what every sibling endpoint and the route
                // parameter both mean. Filtering on Id could only ever match if the caller passed
                // a revision's PK, so this endpoint could not work as documented.
                .Where(x => x.EventId == eventId)
                .Where(x => x.Revision == revision)
                .Include(x => x.Tags)
                .Include(x => x.EventImage)
                .Include(x => x.SpecificLocation)
                .Include(x => x.SourceRecord!.Authors)
                .Include(x => x.Citations)
                .Include(x => x.Region)
                .Include(x => x.Sources!)
                    .ThenInclude(source => source.Authors)
                .FirstOrDefaultAsync();
            if (specificRevision == null)
            {
                return NotFound($"Unknown HistoricalEvent Id and revision: eventID: '{eventId}', revision: '{revision}'");
            }

            await citations.AttachSourcesAsync([specificRevision]);
            return Ok(specificRevision);
        }

        [Route("GetFirst100")]
        [HttpGet]
        public async Task<ActionResult<IEnumerable<Event>>> GetFirst100()
        {
            // RESPONSE CONTRACT: no image bytes, same as GetAllRevisions. Each event's EventImage is
            // { Id, ImageBinary: "" }, or null when it has no image; the client fetches the image
            // from GetImage/{imageId} when the event is selected (claudePlans/12). Sending the bytes
            // made the initial search carry up to 100 full images.
            // Return only the latest revision per EventId. The NOT EXISTS subquery
            // filters out any row where a newer revision of the same EventId exists.
            var latestRevisions = await dbContext.Events
                .Where(e => !dbContext.Events.Any(e2 =>
                    e2.EventId == e.EventId &&
                    e2.Revision > e.Revision))
                // Deterministic order is required with split queries (Program.cs): each
                // collection is loaded by a separate query that repeats this Take(100), and
                // without an OrderBy those queries could pick different 100 events. Id keeps
                // the previous "arbitrary 100" semantics; the frontend sorts results by title.
                .OrderBy(e => e.Id)
                .Take(100)
                .Include(x => x.Tags)
                .Include(x => x.SpecificLocation)
                .Include(x => x.SourceRecord!.Authors)
                .Include(x => x.Citations)
                .Include(x => x.Region)
                .Include(x => x.Sources!)
                    .ThenInclude(source => source.Authors)
                .AsNoTracking()
                .ToListAsync();
            await AttachImageIdStubs(latestRevisions);
            await citations.AttachSourcesAsync(latestRevisions);
            return Ok(latestRevisions);
        }

        // Most events GetRandom returns in one call.
        public const int MaxRandomCount = 100;

        // `count` random events (latest revision each), for the search panel's "random 100"
        // until real search and "event of the day" exist (claudePlans/13). Same response contract
        // as GetFirst100: related entities included, image Id stubs, no image bytes. count is
        // clamped to [1, MaxRandomCount]; fewer events than count returns all of them.
        //
        // Two queries on purpose: the random pick happens on the Ids first, then the chosen rows
        // are loaded with their collections. A random ORDER BY can't be used with split queries
        // (Program.cs), since each collection's query would re-run it and pick different events.
        // Picking from all latest-revision Ids in memory is fine at this data size; revisit
        // (e.g. TABLESAMPLE or ORDER BY NEWID() on an Id-only query) if the table grows large.
        [Route("GetRandom/{count}")]
        [HttpGet]
        public async Task<ActionResult<IEnumerable<Event>>> GetRandom(int count)
        {
            count = Math.Clamp(count, 1, MaxRandomCount);

            var latestIds = await dbContext.Events
                .Where(e => !dbContext.Events.Any(e2 =>
                    e2.EventId == e.EventId &&
                    e2.Revision > e.Revision))
                .Select(e => e.Id)
                .ToListAsync();
            var pickedIds = latestIds.OrderBy(_ => Random.Shared.Next()).Take(count).ToList();

            var picked = await dbContext.Events
                .Where(e => pickedIds.Contains(e.Id))
                .OrderBy(e => e.Id)   // deterministic across split queries
                .Include(x => x.Tags)
                .Include(x => x.SpecificLocation)
                .Include(x => x.SourceRecord!.Authors)
                .Include(x => x.Citations)
                .Include(x => x.Region)
                .Include(x => x.Sources!)
                    .ThenInclude(source => source.Authors)
                .AsNoTracking()
                .ToListAsync();
            await AttachImageIdStubs(picked);
            await citations.AttachSourcesAsync(picked);
            return Ok(picked);
        }

        // Source events to cite, by title, author or ISBN (claudePlans/17).
        [Route("SearchSources")]
        [HttpGet]
        public async Task<ActionResult<List<CitedSource>>> SearchSources([MaxLength(256)] string? text)
            => Ok(await citations.SearchAsync(text));

        // A source with everything that supports it, directly or not, for "Why trust this?"
        // (claudePlans/18). Empty if there is no such source.
        [Route("GetSupport/{sourceEventId}")]
        [HttpGet]
        public async Task<ActionResult<List<SupportedSource>>> GetSupport(Guid sourceEventId)
            => Ok(await citations.GetSupportAsync(sourceEventId));

        // The events that cite a source, for "Supports" and "Used by" on its page.
        [Route("GetCiting/{sourceEventId}")]
        [HttpGet]
        public async Task<ActionResult<List<CitingEvent>>> GetCiting(Guid sourceEventId)
            => Ok(await citations.GetCitingAsync(sourceEventId));

        [Route("GetEventOfTheDay")]
        [HttpGet]
        public async Task<ActionResult<Event>> GetEventOfTheDay()
        {
            // TODO: get info from somewhere else
            throw new NotImplementedException();

            // Until I figure that out, get a random element.
            var numEvents = await dbContext.Events.CountAsync();
            var random = new Random();
            var randomIndex = random.Next(numEvents);
            var randomEvent = await dbContext.Events
                .OrderBy(x => x.Id)   // required with split queries; see GetFirst100
                .Skip(randomIndex)
                .Include(x => x.Tags)
                .Include(x => x.EventImage)
                .Include(x => x.SpecificLocation)
                .Include(x => x.SourceRecord!.Authors)
                .Include(x => x.Citations)
                .Include(x => x.Region)
                .Include(x => x.Sources!)
                    .ThenInclude(source => source.Authors)
                .FirstOrDefaultAsync();

            //randomEvent = null;
            if (randomEvent == null)
            {
                //??somehow include stack trace? log somewhere??
                return StatusCode(StatusCodes.Status500InternalServerError, "Failed to retrieve any random event.");
            }

            //var randomEventDto = new HistoricalEventDto(randomEvent);
            return Ok(randomEvent);
        }

        // TODO: CreateNew
        // TODO: CreateNewWithPredecessor/{eventId}
        // TODO: CreateNewRevision/{eventId}
        //https://stackoverflow.com/questions/39121358/route-with-multiple-ids-laravel

        [Route("Create")]
        [HttpPost]
        [Authorize(AccountSetup.CanEdit)]
        public async Task<ActionResult<CreatedRevision>> Create(Event e)
        {
            // Read from the database rather than the token: the name may have changed, or the
            // account may be gone, since the token was issued.
            var author = Guid.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out var authorId)
                ? await dbContext.Users.FindAsync(authorId)
                : null;
            if (author is null)
            {
                return Unauthorized();
            }

            // The client is untrusted: every rule the UI enforces is re-enforced here before
            // anything is persisted. See EventValidation for what is checked and why.
            var validationError = EventValidation.Validate(e)
                ?? await citations.PrepareAsync(e);
            if (validationError is not null)
            {
                return UnprocessableEntity(validationError);
            }

            //try
            //{

            //}
            //catch (Exception e)
            //{
            //    return UnprocessableEntity(e.Message);
            //}
            //// Take the new entry as-is.
            //// Note: After much thought, I am not comfortable with trying to find duplicate
            //// entries. It is extremely unlikely that two different people are going to choose
            //// the exact same title for the exact same event.
            //// TODO: Similarity search. ??maybe a machine learning search engine for similarity?? Suggest existing items and pop them up in a modal for preview prior to the user getting all the way through their creation.
            //var newEvent = new HistoricalEvent(eventDto);
            //dbContext.Events.Add(newEvent);

            // No image is stored as no image row (EventImageId NULL). A client may say "no image"
            // by omitting EventImage, or with a wrapper holding empty bytes (what the frontend
            // always sent before claudePlans/9, including next to ExistingImageId), so both
            // become null here.
            if (e.EventImage is { } sentImage && (sentImage.ImageBinary?.Length ?? 0) == 0)
            {
                e.EventImage = null;
            }

            NormalizeSourceFields(e);

            // SERVER AUTHORITY OVER IDENTITY. The client does not get to choose any of these.
            // Nothing here is forgeable because the values the client sends are discarded.
            //
            // What a forged Revision actually breaks is ORDERING, not confidentiality:
            // getLatestRevisions (and GetFirst100's NOT EXISTS subquery) pick the maximum
            // revision per EventId, so a revision numbered 99999 would pin itself as "latest"
            // permanently -- no legitimate later edit could supersede it without also jumping
            // above it. Duplicate (EventId, Revision) pairs separately break the uniqueness
            // GetSpecificRevision assumes.
            //
            // Safe to override: EditEvent.onSubmitClick re-fetches getAllRevisions after a
            // successful Create and treats THAT as truth, so it never depends on the values it
            // sent. Its own "maxRevision + 1" is computed from allEvents, which is empty until
            // the user runs a search -- so the client's number was already unreliable, and this
            // replaces a guess with the truth.
            //
            // EventId is the ONE identity field kept as sent. It is the grouping key across
            // revisions, and that same re-fetch calls getAllRevisions(eventId) with the client's
            // own value -- reassigning it would 404 that call and drop the UI into its degraded
            // fallback path. A brand-new event simply arrives with a fresh client-side uuid.
            if (e.EventId == Guid.Empty)
            {
                e.EventId = Guid.NewGuid();
            }

            var highestRevision = await dbContext.Events
                .Where(x => x.EventId == e.EventId)
                .Select(x => (int?)x.Revision)
                .MaxAsync();

            e.Revision = (highestRevision ?? 0) + 1;
            e.Id = Guid.NewGuid();
            e.RevisionDateTime = DateTime.UtcNow;
            e.RevisionAuthor = author.DisplayName;
            e.RevisionAuthorId = author.Id;

            // IMAGE SHARING (claudePlans/8). Revisions are full snapshots, but an image that
            // didn't change is shared with earlier revisions instead of stored again, so an edit
            // costs roughly the text that changed rather than another multi-MB copy.
            //
            // Reuse is limited to images already used by THIS event's revisions:
            //  - a client can't attach another event's image by guessing its Id, and
            //  - Delete stays safe: it removes a whole revision chain together with its images,
            //    and an image row cascades to every event referencing it, so an image shared
            //    across different events would take the other event down with it.
            var chainImages = await dbContext.Events
                .Where(x => x.EventId == e.EventId && EF.Property<Guid?>(x, "EventImageId") != null)
                .Select(x => new { Id = EF.Property<Guid?>(x, "EventImageId")!.Value, Hash = x.EventImage!.ImageMD5Hash })
                .Distinct()
                .ToListAsync();

            Guid? reuseImageId = null;
            if (e.ExistingImageId is Guid requestedImageId)
            {
                // "Keep the image of an earlier revision": no bytes were sent.
                if (!chainImages.Any(x => x.Id == requestedImageId))
                {
                    return UnprocessableEntity("ExistingImageId must refer to the image of an earlier revision of this event.");
                }
                reuseImageId = requestedImageId;
            }
            else if (e.EventImage is not null)
            {
                // Bytes were sent. Reuse if they're identical to an earlier revision's image,
                // e.g. the same file uploaded again.
                reuseImageId = chainImages.FirstOrDefault(x => x.Hash == e.EventImage.ImageMD5Hash)?.Id;
            }

            if (reuseImageId is Guid sharedImageId)
            {
                // Point at the existing row via the FK, without loading its (possibly multi-MB)
                // bytes. Drop the navigation BEFORE Add, so EF doesn't insert it as a new row
                // and the FK value set below is what's saved.
                e.EventImage = null;
                dbContext.Events.Add(e);
                dbContext.Entry(e).Property("EventImageId").CurrentValue = sharedImageId;
            }
            else
            {
                // A new image row (server picks its Id, like the other identity fields above), or
                // no image at all.
                if (e.EventImage is not null)
                {
                    e.EventImage.Id = Guid.NewGuid();
                }
                dbContext.Events.Add(e);
            }

            await dbContext.SaveChangesAsync();
            var savedImageId = reuseImageId ?? e.EventImage?.Id;
            return Ok(new CreatedRevision(e.Id, e.EventId, e.Revision, e.RevisionDateTime, savedImageId));
        }

        // ISBN and source authors describe a source, so an event that isn't one stores none.
        private static void NormalizeSourceFields(Event e)
        {
            if (!e.EventIsCreationOfSource)
            {
                e.SourceRecord = null;
                return;
            }

            var source = e.SourceRecord!;
            source.Title = source.Title.Trim();
            source.CheckAt = string.IsNullOrWhiteSpace(source.CheckAt) ? null : source.CheckAt.Trim();
            if (source.Kind != SourceKind.Modern)
            {
                source.ISBN = null;
                source.NoIsbnAvailable = false;
            }
            // The checkbox wins over an ISBN that came with it, so the two can't contradict.
            source.ISBN = source.NoIsbnAvailable || source.ISBN is null ? null : Isbn.Normalize(source.ISBN);
            foreach (var author in source.Authors ?? [])
            {
                author.Id = Guid.NewGuid();
            }
        }

        [Route("Update")]
        [HttpPost]
        [Authorize(AccountSetup.CanEdit)]
        public async Task<ActionResult<Event>> Update(Event e)
        {
            var existingEvent = await dbContext.Events
                .Where(x => x.EventId == e.EventId)
                .FirstOrDefaultAsync();
            if (existingEvent == null)
            {
                return NotFound($"Cannot update unknown event: '{e.EventId} ({e.Title})'");
            }

            // Same guard as Create — Update is a write path too, so it must not become a
            // hole for unvalidated payloads once it is implemented.
            var validationError = EventValidation.Validate(e);
            if (validationError is not null)
            {
                return UnprocessableEntity(validationError);
            }

            //var newEventRevision = existingEvent.CreateUpdatedFromDto(eventDto);
            //dbContext.Events.Add(newEventRevision);

            throw new NotImplementedException();
            //??create new Id??
            //??create new eventId??
            //??check for existing other tables by name or something, like tags and sources??

            dbContext.Events.Add(e);
            await dbContext.SaveChangesAsync();
            return Ok(e);
        }

        [Route("Delete/{eventId}")]
        [HttpDelete]
        [Authorize(AccountSetup.CanDelete)]
        public async Task<ActionResult> Delete(Guid eventId)
        {
            // There is no user-facing delete: the app is append-only (editing always creates a
            // new revision), so this endpoint exists purely for test/admin cleanup. It needs an admin
            // login, and is still kept out of production, where nothing should erase history.
            if (!webHostEnvironment.IsDevelopment() && !webHostEnvironment.IsTesting())
            {
                return StatusCode(StatusCodes.Status403Forbidden,
                    "Delete is only available in the development/test environment.");
            }

            if (await citations.WasEverCitedAsync(eventId))
            {
                return Conflict("Other events cite this event as their source, so it can't be deleted.");
            }

            // Hard-delete the ENTIRE event: every revision of this EventId plus its owned
            // children. Load the full graph so the owned rows are tracked and removed explicitly —
            // the Region locations and Sources hold NO ACTION FKs to the Event, so removing the
            // Event alone would fail the constraint (the historical cause of the 500 here).
            var revisions = await dbContext.Events
                .Where(x => x.EventId == eventId)
                .Include(x => x.Tags)
                .Include(x => x.EventImage)
                .Include(x => x.SpecificLocation)
                .Include(x => x.SourceRecord!.Authors)
                .Include(x => x.Citations)
                .Include(x => x.Region)
                .Include(x => x.Sources!)
                    .ThenInclude(source => source.Authors)
                .ToListAsync();
            if (revisions.Count == 0)
            {
                return NotFound($"Unknown event ID: '{eventId}'");
            }

            foreach (var rev in revisions)
            {
                if (rev.Region is not null) dbContext.Locations.RemoveRange(rev.Region);
                if (rev.SpecificLocation is not null) dbContext.Locations.Remove(rev.SpecificLocation);
                if (rev.EventImage is not null) dbContext.Images.Remove(rev.EventImage);
                if (rev.Sources is not null)
                {
                    foreach (var source in rev.Sources)
                    {
                        if (source.Authors is not null) dbContext.SourceAuthors.RemoveRange(source.Authors);
                    }
                    dbContext.Sources.RemoveRange(rev.Sources);
                }
                // Tags are shared via the EventTag many-to-many join: removing the Event drops the
                // join rows (DB cascade), but the Tag entities are left alone since other events
                // may reference them.
            }
            dbContext.Events.RemoveRange(revisions);
            await dbContext.SaveChangesAsync();
            return Ok("Delete successful");
        }

        //[Route("SaveImage")]
        //[HttpPost]
        //public async Task<ActionResult<string>> SaveImage(IFormFile formFile)
        //{
        //    try
        //    {
        //        //throw new Exception("oh no the bads!");


        //        var newFilePath = Path.Combine(webHostEnvironment.ContentRootPath, "Photos", formFile.FileName);
        //        Console.WriteLine($"newFilePath: '{newFilePath}'");
        //        using (var stream = new FileStream(newFilePath, FileMode.Create))
        //        {
        //            await formFile.CopyToAsync(stream);
        //        }

        //        // Delete any previously-existing image so that we don't end up with a pile of unused images.
        //        if (!string.IsNullOrEmpty(uploadedFilePath))
        //        {
        //            System.IO.File.Delete(uploadedFilePath);
        //        }

        //        uploadedFilePath = newFilePath;

        //        // Return the filename only, not the full path. The client-side API is configured
        //        // to know that "/Photos/<filename>" is enough to retrieve the image. It doesn't
        //        // need to know anything about the rest of the server's file structure.
        //        return new JsonResult(formFile.FileName);
        //    }
        //    catch (Exception ex)
        //    {
        //        return ex.ToString();
        //    }
        //}
    }
}
