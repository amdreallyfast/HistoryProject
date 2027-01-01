using System.ComponentModel.DataAnnotations;
using Newtonsoft.Json;
using Newtonsoft.Json.Converters;

namespace WebAPI.Models
{
    public enum SourceKind { Modern, Ancient, Object }

    // The source that a "creation of source" event is about (claudePlans/18). The event holds when
    // and where it was made; this holds what it is. One per event revision, so the event's history
    // is the source's history too.
    public class SourceRecord
    {
        // The Event.Id of the revision it belongs to.
        [Key, JsonIgnore]
        public Guid EventRevisionId { get; set; }

        // The source's own title, not the event's: "Saturnalia", not "Writing of "Saturnalia"".
        [Required, MaxLength(256)]
        public string Title { get; set; } = default!;

        // Null only on sources from before kinds existed. Create requires it.
        [JsonConverter(typeof(StringEnumConverter))]
        public SourceKind? Kind { get; set; }

        // Modern works only. Stored without spaces or hyphens.
        [MaxLength(32)]
        public string? ISBN { get; set; }

        // "No ISBN available" was checked. Stored so that a source without an ISBN can be told
        // apart from one whose ISBN hasn't been entered.
        public bool NoIsbnAvailable { get; set; }

        // Where anyone can check that the source is real: a library record, a DOI, or a museum and
        // its catalog number.
        [MaxLength(512)]
        public string? CheckAt { get; set; }

        // Who made the source. Not Event.RevisionAuthor, who wrote the entry about it.
        public List<EventSourceCreator>? Authors { get; set; }
    }
}
