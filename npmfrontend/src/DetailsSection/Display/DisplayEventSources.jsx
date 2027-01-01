import { useSelector } from "react-redux"
import { useOpenEvent } from "../../AppState/useOpenEvent"
import { formatYearRange } from "../../AppState/useLoadedEvents"
import { drawsOn, linkOf, supportedBy } from "../citationLinks"
import { sortByTitle } from "../sortByTitle"
import { SourceName } from "../SourceName"
import { DisplayCiting } from "./DisplayCiting"
import { DisplayEventSource } from "./DisplayEventSource"
import { EventLink } from "./EventLink"
import { SupportingSource } from "./SupportingSource"

// Why to believe the event, and for a source also what it drew on
// and what cites it (claudePlans/18).
export function DisplayEventSources() {
  const { eventId, eventIsCreationOfSource: isSource, isbn, citations, sources } = useSelector((state) => state.selectedEventReducer)
  const { openEvent, error } = useOpenEvent()
  const linked = (link) => sortByTitle(citations.filter((c) => linkOf(c, isSource) === link))
  const support = linked(supportedBy)
  const background = linked(drawsOn)

  return (
    <>
      <div data-testid="supported-by" className="flex flex-col gap-2">
        <h3 className="section-heading">{isSource ? "Supported by" : "Why trust this?"}</h3>
        {support.map((c) => <SupportingSource key={`${eventId} ${c.sourceEventId}`} citation={c} openEvent={openEvent} />)}
        {support.length + sources.length === 0 && (
          <span className="text-xs text-ink-faint">{isSource && isbn ? "ISBN publishing record" : "None yet"}</span>
        )}
        {sortByTitle(sources, (s) => s).map((source, index) => <DisplayEventSource key={index} source={source} />)}
      </div>

      {isSource && (
        <div data-testid="draws-on" className="flex flex-col gap-2">
          <h3 className="section-heading">Draws on</h3>
          <span className="text-xs text-ink-faint">{background.length ? "What this source studied. Not a reason to believe its dates." : "None yet"}</span>
          {background.map((c) => (
            <EventLink key={c.sourceEventId} testId="draws-on-source" disabled={!c.source}
              onClick={() => openEvent(c.sourceEventId)} aside={c.source && formatYearRange(c.source.eventTime)}>
              <SourceName source={c.source} where={c.whereInSource} />
            </EventLink>
          ))}
        </div>
      )}
      {isSource && <DisplayCiting eventId={eventId} openEvent={openEvent} />}
      {error && <p role="alert" className="field-error">{error}</p>}
    </>
  )
}
