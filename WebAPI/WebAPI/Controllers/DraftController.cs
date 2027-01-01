using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using WebAPI.Accounts;
using WebAPI.ModelDTOs;
using WebAPI.Models;
using WebAPI.Validation;

namespace WebAPI.Controllers
{
    // The signed-in account's own draft (claudePlans/17). No action takes an account, so nobody can
    // reach another account's draft.
    [Route("api/Draft")]
    [ApiController]
    [Authorize(AccountSetup.CanEdit)]
    public class DraftController(HistoryProjectDbContext dbContext) : ControllerBase
    {
        // Far more than the editor's fields can hold; keeps the table from being used as storage.
        public const int MaxContentLength = 256 * 1024;

        private Guid UserId => Guid.Parse(User.FindFirstValue(ClaimTypes.NameIdentifier)!);

        // What the "Resume draft" card shows. 204 when there is no draft.
        [HttpGet]
        public async Task<ActionResult<DraftSummary>> Get()
        {
            var draft = await FindSummaryAsync();
            return draft is null ? NoContent() : Ok(draft);
        }

        [HttpGet("Content")]
        public async Task<ActionResult<DraftDetails>> GetContent()
        {
            var draft = await dbContext.Drafts.AsNoTracking().SingleOrDefaultAsync(x => x.UserId == UserId);
            if (draft is null)
            {
                return NotFound("There is no saved draft.");
            }

            var newer = await dbContext.Events
                .Where(x => x.EventId == draft.EventId && x.Revision > draft.BaseRevision)
                .OrderByDescending(x => x.Revision)
                .Select(x => new DraftNewerRevision(x.Revision, x.RevisionAuthor))
                .FirstOrDefaultAsync();
            return Ok(new DraftDetails(draft.Version, draft.Title, draft.SavedAt, draft.Content, draft.ImageBinary, newer));
        }

        // 409 with the existing draft's summary, unless the request names it as the one to replace.
        // That way a draft is never overwritten without the user having been asked, whatever
        // another tab has done in the meantime.
        [HttpPut]
        public async Task<ActionResult<DraftSummary>> Save(SaveDraftRequest request)
        {
            if (string.IsNullOrEmpty(request.Content) || request.Content.Length > MaxContentLength)
            {
                return UnprocessableEntity("The draft is empty or too large.");
            }
            if (EventValidation.ValidateImage(request.ImageBinary) is { } imageError)
            {
                return UnprocessableEntity(imageError);
            }

            // Without the content and image, which are about to be replaced and may be large.
            var existing = await FindSummaryAsync();
            if (existing is not null && existing.Version != request.Replaces)
            {
                return Conflict(existing);
            }

            var draft = new EventDraft
            {
                UserId = UserId,
                Version = Guid.NewGuid(),
                Title = request.Title,
                SavedAt = DateTimeOffset.UtcNow,
                Content = request.Content,
                ImageBinary = request.ImageBinary is { Length: > 0 } image ? image : null,
                EventId = request.EventId,
                BaseRevision = await dbContext.Events
                    .Where(x => x.EventId == request.EventId)
                    .MaxAsync(x => (int?)x.Revision) ?? 0,
            };
            if (existing is null) dbContext.Drafts.Add(draft);
            else dbContext.Drafts.Update(draft);
            await dbContext.SaveChangesAsync();
            return Ok(new DraftSummary(draft.Version, draft.Title, draft.SavedAt));
        }

        // Only that version: a draft saved since then, e.g. in another tab, stays.
        [HttpDelete("{version}")]
        public async Task<ActionResult> Discard(Guid version)
        {
            var draft = await dbContext.Drafts.SingleOrDefaultAsync(x => x.UserId == UserId && x.Version == version);
            if (draft is not null)
            {
                dbContext.Drafts.Remove(draft);
                await dbContext.SaveChangesAsync();
            }
            return NoContent();
        }

        private Task<DraftSummary?> FindSummaryAsync() => dbContext.Drafts
            .Where(x => x.UserId == UserId)
            .Select(x => new DraftSummary(x.Version, x.Title, x.SavedAt))
            .SingleOrDefaultAsync();
    }
}
