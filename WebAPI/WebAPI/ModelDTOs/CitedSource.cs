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
}
