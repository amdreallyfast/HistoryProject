using System.Linq.Expressions;
using Microsoft.EntityFrameworkCore;
using WebAPI.ModelDTOs;
using WebAPI.Models;

namespace WebAPI.Validation
{
    // The links between an event and the source events it cites (claudePlans/17). These rules need
    // the database; those that only need the event itself are in EventValidation.
    public class Citations(HistoryProjectDbContext dbContext)
    {
        public const int MaxSearchResults = 20;

        private IQueryable<Event> LatestRevisions => dbContext.Events
            .Where(e => !dbContext.Events.Any(e2 => e2.EventId == e.EventId && e2.Revision > e.Revision));

        private static readonly Expression<Func<Event, CitedSource>> ToCitedSource = e => new CitedSource(
            e.EventId, e.Revision, e.SourceRecord!.Title, e.SourceRecord.Kind, e.SourceRecord.ISBN, e.SourceRecord.CheckAt,
            e.SourceRecord.Authors!.OrderBy(a => a.OrderIndex).Select(a => a.Name).ToList(),
            e.LBYear, e.LBMonth, e.LBDay,
            e.UBYear, e.UBMonth, e.UBDay);

        // Gives each citation its source as it is now.
        public async Task AttachSourcesAsync(IEnumerable<Event> events)
        {
            var citations = events.SelectMany(e => e.Citations ?? []).ToList();
            if (citations.Count == 0) return;

            var ids = citations.Select(c => c.SourceEventId).Distinct().ToList();
            var sources = await LatestRevisions
                .Where(e => ids.Contains(e.EventId) && e.SourceRecord != null)
                .Select(ToCitedSource)
                .ToDictionaryAsync(s => s.EventId);
            foreach (var citation in citations)
            {
                citation.Source = sources.GetValueOrDefault(citation.SourceEventId);
            }
        }

        // Every word has to be in the title or in an author's name, or the whole text is an ISBN or
        // part of one. No text lists the first sources by title.
        public async Task<List<CitedSource>> SearchAsync(string? text)
        {
            var sources = LatestRevisions.Where(e => e.EventIsCreationOfSource && e.SourceRecord != null);

            var isbnForms = Isbn.EquivalentForms(text);
            var isbnPart = Isbn.Normalize(text);
            if (isbnForms.Count > 0)
            {
                sources = sources.Where(e => isbnForms.Contains(e.SourceRecord!.ISBN!));
            }
            else if (isbnPart.Length >= 4 && isbnPart.All(char.IsAsciiDigit))
            {
                // Could also be a year in a title.
                var typed = text!.Trim();
                sources = sources.Where(e => e.SourceRecord!.ISBN!.Contains(isbnPart) || e.SourceRecord.Title.Contains(typed));
            }
            else
            {
                foreach (var word in (text ?? "").Split(' ', StringSplitOptions.RemoveEmptyEntries).Take(10))
                {
                    sources = sources.Where(e => e.SourceRecord!.Title.Contains(word) || e.SourceRecord.Authors!.Any(a => a.Name.Contains(word)));
                }
            }

            return await sources
                .OrderBy(e => e.SourceRecord!.Title).ThenBy(e => e.Id)
                .Take(MaxSearchResults)
                .Select(ToCitedSource)
                .ToListAsync();
        }

        // Checks the submitted event's citations and fills in what the server decides about them.
        // Returns an error message, or null.
        public async Task<string?> PrepareAsync(Event e)
        {
            if (!e.EventIsCreationOfSource && await IsCitedAsync(e.EventId))
            {
                return "Other events cite this event as their source, so it has to stay marked as the creation of a record.";
            }

            var citations = e.Citations ?? [];
            if (citations.Count == 0) return null;

            var ids = citations.Select(c => c.SourceEventId).ToList();
            var sources = await LatestRevisions
                .Where(x => ids.Contains(x.EventId) && x.EventIsCreationOfSource && x.SourceRecord != null)
                .Select(x => new { x.EventId, x.Revision, x.SourceRecord!.Title, x.UBYear, x.UBMonth, x.UBDay })
                .ToDictionaryAsync(x => x.EventId);
            var citedBefore = await LatestRevisions
                .Where(x => x.EventId == e.EventId)
                .SelectMany(x => x.Citations!)
                .ToDictionaryAsync(c => c.SourceEventId, c => c.SourceRevision);

            foreach (var citation in citations)
            {
                if (!sources.TryGetValue(citation.SourceEventId, out var source))
                {
                    return "A cited source doesn't exist, or isn't marked as the creation of a record.";
                }
                // A source can't record an event that hadn't happened yet when it was written.
                // Overlap is allowed (it will raise the future "uncertain" flag). See claudePlans/10.
                // A source is dated by when it was made, so an edition may well cite its older original.
                if (!e.EventIsCreationOfSource && PartialDate.IsSourceBeforeEvent(e.LBYear, e.LBMonth, e.LBDay, source.UBYear, source.UBMonth, source.UBDay))
                {
                    return $"The latest date of source {source.Title} ({PartialDate.Format(source.UBYear, source.UBMonth, source.UBDay)}) "
                        + $"is before the event's earliest date ({PartialDate.Format(e.LBYear, e.LBMonth, e.LBDay)}). "
                        + "A source can't be written before the event happened.";
                }

                citation.Id = Guid.NewGuid();
                citation.Source = null;
                citation.SourceRevision = citedBefore.TryGetValue(citation.SourceEventId, out var revision)
                    ? revision
                    : source.Revision;
            }
            return null;
        }

        // By the current revision of another event.
        private Task<bool> IsCitedAsync(Guid eventId) => LatestRevisions
            .AnyAsync(x => x.EventId != eventId && x.Citations!.Any(c => c.SourceEventId == eventId));

        // By any revision of another event, as the history shows its sources too.
        public Task<bool> WasEverCitedAsync(Guid eventId) => dbContext.Events
            .AnyAsync(x => x.EventId != eventId && x.Citations!.Any(c => c.SourceEventId == eventId));
    }
}
