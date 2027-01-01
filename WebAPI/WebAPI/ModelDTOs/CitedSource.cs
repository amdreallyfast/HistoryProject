using Newtonsoft.Json;
using Newtonsoft.Json.Converters;
using WebAPI.Models;

namespace WebAPI.ModelDTOs
{
    // What a citation or a search result shows of a source: its newest revision.
    public record CitedSource(
        Guid EventId,
        int Revision,
        string Title,         // the source's own, not its event's
        [property: JsonConverter(typeof(StringEnumConverter))] SourceKind? Kind,
        string? ISBN,
        string? CheckAt,
        List<string> Authors,
        int LBYear, int? LBMonth, int? LBDay,
        int UBYear, int? UBMonth, int? UBDay);

    // A source and what supports it, for "Why trust this?" (claudePlans/18).
    public record SupportedSource(CitedSource Source, List<Support> SupportedBy);
    public record Support(Guid SourceEventId, string? Where);
}
