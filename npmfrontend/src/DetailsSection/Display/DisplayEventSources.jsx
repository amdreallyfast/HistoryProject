import { useSelector } from "react-redux"
import { useOpenEvent } from "../../AppState/useOpenEvent"
import { formatYearRange } from "../../AppState/useLoadedEvents"
import { drawsOn, linkOf, supportedBy } from "../citationLinks"
import { sortByTitle } from "../sortByTitle"
import { SourceName } from "../SourceName"
import { DisplayEventSource } from "./DisplayEventSource"
import { SupportingSource } from "./SupportingSource"

// Why to believe the event, and for a source also what it drew on (claudePlans/18).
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
            <button key={c.sourceEventId} data-testid="draws-on-source" title="Show this source" disabled={!c.source}
              className="card w-full flex-row items-baseline justify-between gap-3 py-2 text-left text-xs text-ink-muted hover:bg-white/[0.08]"
              onClick={() => openEvent(c.sourceEventId)}>
              <span className="min-w-0 break-words text-[13px] font-semibold text-accent"><SourceName source={c.source} where={c.whereInSource} /></span>
              {c.source && <span className="flex-none">{formatYearRange(c.source.eventTime)}</span>}
            </button>
          ))}
        </div>
      )}
      {error && <p role="alert" className="field-error">{error}</p>}
    </>
  )
}
