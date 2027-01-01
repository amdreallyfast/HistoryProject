using System.ComponentModel.DataAnnotations;

namespace WebAPI.ModelDTOs
{
    // Replaces: the Version of the draft that this one may overwrite, or null.
    public record SaveDraftRequest(
        [MaxLength(128)] string? Title,
        Guid EventId,
        string Content,
        byte[]? ImageBinary,
        Guid? Replaces);

    public record DraftSummary(Guid Version, string? Title, DateTimeOffset SavedAt);

    // NewerRevision: set if the event got a new revision after the draft was saved.
    public record DraftDetails(
        Guid Version,
        string? Title,
        DateTimeOffset SavedAt,
        string Content,
        byte[]? ImageBinary,
        DraftNewerRevision? NewerRevision);

    public record DraftNewerRevision(int Revision, string RevisionAuthor);
}
