using System.ComponentModel.DataAnnotations;

namespace WebAPI.Models
{
    // An unfinished event, at most one per account (claudePlans/17). Kept apart from Events so that
    // it never shows up in a search and none of the event rules apply to it.
    public class EventDraft
    {
        // The account it belongs to. The primary key, which is what limits it to one.
        [Key]
        public Guid UserId { get; set; }

        // New on every save, so a save or a discard can say which draft it means.
        public Guid Version { get; set; }

        // As typed so far, which may be nothing.
        [MaxLength(128)]
        public string? Title { get; set; }

        public DateTimeOffset SavedAt { get; set; }

        // The editor's state as JSON. Only the frontend reads it (Edit/draftContent.js).
        [Required]
        public string Content { get; set; } = default!;

        // A newly chosen image. An image that the event already had is referred to in Content.
        public byte[]? ImageBinary { get; set; }

        // The event being written or edited, and its newest revision when the draft was saved
        // (0 = not submitted yet).
        public Guid EventId { get; set; }
        public int BaseRevision { get; set; }
    }
}
