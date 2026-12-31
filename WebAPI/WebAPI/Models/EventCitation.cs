using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;
using WebAPI.ModelDTOs;

namespace WebAPI.Models
{
    // One event citing another, which is the creation of a source (claudePlans/17). Belongs to one
    // revision of the citing event.
    public class EventCitation
    {
        [Key]
        public Guid Id { get; set; }

        // The source's Event.EventId. No foreign key, because revisions share an EventId; Citations
        // checks it on submit, and refuses changes that would leave it pointing at nothing.
        public Guid SourceEventId { get; set; }

        // The source's newest revision when it was first cited. Assigned by the server. Readers are
        // shown the source as it is now; this keeps what the author relied on.
        public int SourceRevision { get; set; }

        // Page, chapter, etc.
        [MaxLength(128)]
        public string? Where { get; set; }

        public int OrderIndex { get; set; }

        // The source as it is now, filled in when an event is read. Ignored in a request.
        [NotMapped]
        public CitedSource? Source { get; set; }
    }
}
