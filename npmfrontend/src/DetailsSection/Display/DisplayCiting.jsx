import { useSelector } from "react-redux"
import { drawsLink, sourceLinkId, supportLink } from "../../AppState/eventLinks"
import { selectHighlightedLinkIds } from "../../AppState/stateSliceLinks"
import { useCiting } from "../../api/useCiting"
import { formatYearRange } from "../../AppState/useLoadedEvents"
import { drawsOn, supportedBy } from "../citationLinks"
import { sortByTitle } from "../sortByTitle"
import { SourceName } from "../SourceName"
import { EventLink } from "./EventLink"

// The other side of "Supported by" and "Draws on": what this source supports, and which works used
// it. Worked out from their links, so there is nothing to enter (claudePlans/18).
export function DisplayCiting({ eventId, openEvent }) {
  const { data: citing = [], isError, refetch } = useCiting(eventId)
  const highlightedLinkIds = useSelector(selectHighlightedLinkIds)
  if (isError) {
    return (
      <div role="alert" className="flex items-center gap-2 text-xs text-danger-soft">
        Couldn&apos;t load what cites this source.
        <button className="btn-quiet min-h-7 px-2 text-xs" onClick={() => refetch()}>Try again</button>
      </div>
    )
  }
  return [
    { link: supportedBy, line: supportLink, testId: "supports", heading: "Supports", hint: "What this source is a reason to believe." },
    { link: drawsOn, line: drawsLink, testId: "used-by", heading: "Used by", hint: "Works that studied this source." },
  ].map(({ link, line, testId, heading, hint }) => {
    const events = sortByTitle(citing.filter((e) => e.link === link), (e) => e.source ?? e)
    return events.length > 0 && (
      <div key={link} data-testid={testId} className="flex flex-col gap-2">
        <h3 className="section-heading">{heading}</h3>
        <span className="text-xs text-ink-faint">{hint}</span>
        {events.map((e) => (
          <EventLink key={e.eventId} testId={`${testId}-event`} litAs={highlightedLinkIds.has(sourceLinkId(line, eventId, e.eventId)) ? line : null}
            onClick={() => openEvent(e.eventId)} aside={formatYearRange(e.eventTime)}>
            {e.source ? <SourceName source={e.source} /> : e.title}
            {e.whereInSource && <span className="block text-xs font-normal text-ink-muted">Cites {e.whereInSource}</span>}
          </EventLink>
        ))}
      </div>
    )
  })
}
