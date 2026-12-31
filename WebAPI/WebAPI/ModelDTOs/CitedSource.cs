namespace WebAPI.ModelDTOs
{
    // What a citation or a search result shows of a source: its newest revision.
    public record CitedSource(
        Guid EventId,
        int Revision,
        string Title,
        string? ISBN,
        List<string> Authors,
        int LBYear, int? LBMonth, int? LBDay,
        int UBYear, int? UBMonth, int? UBDay);
}
