using Microsoft.AspNetCore.DataProtection.EntityFrameworkCore;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Identity.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore;

namespace WebAPI.Models
{
    // Identity adds the account tables (AspNetUsers, ...).
    public class HistoryProjectDbContext
        : IdentityDbContext<AppUser, IdentityRole<Guid>, Guid>, IDataProtectionKeyContext
    {
        public HistoryProjectDbContext(DbContextOptions<HistoryProjectDbContext> options) : base(options)
        {
        }

        protected override void OnModelCreating(ModelBuilder modelBuilder)
        {
            base.OnModelCreating(modelBuilder);

            // An event is a chain of revisions keyed by (EventId, Revision), and several read
            // paths assume that pair is unique: GetSpecificRevision fetches exactly one row by it,
            // and both GetFirst100 and the frontend getLatestRevisions pick the MAX revision per
            // EventId. A duplicate pair makes "the revision" ambiguous and the latest-revision
            // choice arbitrary.
            //
            // HistoricalEventController.Create now assigns Revision itself (max + 1) rather than
            // trusting the client, which should make duplicates impossible. This index is the
            // difference between that being intended and it being enforced -- including against
            // a future second write path, or two concurrent Creates racing on the same max.
            modelBuilder.Entity<Event>()
                .HasIndex(e => new { e.EventId, e.Revision })
                .IsUnique();

            // An event's image is optional: no image is EventImageId = NULL (no Images row).
            // It used to be required, which made every .Include(x => x.EventImage) an INNER JOIN,
            // so "no image" had to be stored as an empty-bytes row or the event vanished from
            // every read (claudePlans/9).
            //
            // Deleting an image row must never delete events. With image sharing (claudePlans/8)
            // one row is referenced by several revisions, and the old Cascade would have taken
            // them all down. The only place images are deleted (Delete) removes the events first.
            modelBuilder.Entity<Event>()
                .HasOne(e => e.EventImage)
                .WithMany()
                .HasForeignKey("EventImageId")
                .IsRequired(false)
                .OnDelete(DeleteBehavior.ClientSetNull);

            modelBuilder.Entity<Event>()
                .HasOne(e => e.SourceRecord)
                .WithOne()
                .HasForeignKey<SourceRecord>(s => s.EventRevisionId)
                .OnDelete(DeleteBehavior.Cascade);
            modelBuilder.Entity<SourceRecord>().Property(s => s.Kind).HasConversion<string>().HasMaxLength(16);
            // Where these were before SourceRecord. No longer read or written; kept for one release
            // so that the previous version still runs on the new schema (claudePlans/18).
            modelBuilder.Entity<Event>().Property<string?>("ISBN").HasMaxLength(32);
            modelBuilder.Entity<Event>().Property<bool>("NoIsbnAvailable");

            modelBuilder.Entity<SourceRecord>()
                .HasMany(s => s.Authors)
                .WithOne()
                .HasForeignKey("EventRevisionId")
                .IsRequired()
                .OnDelete(DeleteBehavior.Cascade);

            modelBuilder.Entity<Event>()
                .HasMany(e => e.Citations)
                .WithOne()
                .HasForeignKey("EventRevisionId")
                .IsRequired()
                .OnDelete(DeleteBehavior.Cascade);
            modelBuilder.Entity<EventCitation>().Property(c => c.Link)
                .HasConversion<string>().HasMaxLength(16).HasDefaultValue(CitationLink.SupportedBy);
            // "Which events cite this source?"
            modelBuilder.Entity<EventCitation>().HasIndex(c => c.SourceEventId);

            // A draft is private to its account and goes with it.
            modelBuilder.Entity<EventDraft>()
                .HasOne<AppUser>()
                .WithOne()
                .HasForeignKey<EventDraft>(d => d.UserId)
                .OnDelete(DeleteBehavior.Cascade);

            // Deleting an account keeps its revisions; they still have the author's name.
            modelBuilder.Entity<Event>()
                .HasOne<AppUser>()
                .WithMany()
                .HasForeignKey(e => e.RevisionAuthorId)
                .OnDelete(DeleteBehavior.SetNull);
        }

        // Note: The "!" will tell the compiler, "this isn't null, trust me", but it is not a
        // valid symbol in class member declarations, so we have to assign the member to
        // "default" so that EF's startup flow is not interrupted, and then add the "!" to say,
        // "this isn't null, trust me".
        public DbSet<Event> Events { get; set; } = default!;

        public DbSet<Tag> Tags { get; set; } = default!;

        public DbSet<EventImage> Images { get; set; } = default!;

        public DbSet<EventLocation> Locations { get; set; } = default!;

        public DbSet<EventSource> Sources { get; set; } = default!;

        public DbSet<EventSourceAuthor> SourceAuthors { get; set; } = default!;

        public DbSet<SourceRecord> SourceRecords { get; set; } = default!;

        public DbSet<EventSourceCreator> SourceCreators { get; set; } = default!;

        public DbSet<EventCitation> Citations { get; set; } = default!;

        public DbSet<EventDraft> Drafts { get; set; } = default!;

        // The keys that encrypt login tokens. See AccountSetup.
        public DbSet<DataProtectionKey> DataProtectionKeys { get; set; } = default!;

        //public DbSet<EventTime> Times { get; set; } = default!;

        //public DbSet<EventTimeRange> EventTimeRanges { get; set; } = default!;

    }
}
