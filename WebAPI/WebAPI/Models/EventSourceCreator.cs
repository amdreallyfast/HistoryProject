using System.ComponentModel.DataAnnotations;

namespace WebAPI.Models
{
    // An author of the source that a "creation of source" event describes. Belongs to one event
    // revision. (EventSourceAuthor belongs to a typed-in EventSource, the older design.)
    public class EventSourceCreator
    {
        [Key]
        public Guid Id { get; set; }

        [Required, MaxLength(256)]
        public string Name { get; set; } = default!;

        // Authors have a meaningful order, and the database returns rows in any order.
        public int OrderIndex { get; set; }
    }
}
