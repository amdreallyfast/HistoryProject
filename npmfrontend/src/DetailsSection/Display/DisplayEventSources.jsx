import { useSelector } from "react-redux"
import { useOpenEvent } from "../../AppState/useOpenEvent"
import { formatYearRange } from "../../AppState/useLoadedEvents"
import { SourceName } from "../SourceName"
import { sourceKinds } from "../sourceKinds"
import { DisplayEventSource } from "./DisplayEventSource"

export function DisplayEventSources() {
  const { citations, sources } = useSelector((state) => state.selectedEventReducer)
  const { openEvent, error } = useOpenEvent()

  return (
    <div className="flex flex-col gap-2">
      <h3 className="section-heading">Sources</h3>
      {citations.length + sources.length === 0 && <span className="text-xs text-ink-faint">None yet</span>}
      {citations.map((c) => (
        <button key={c.sourceEventId} data-testid="cited-source" title="Show this source"
          className="card w-full text-left text-xs text-ink-muted hover:bg-white/[0.08]" onClick={() => openEvent(c.sourceEventId)}>
          <span className="break-words text-sm font-semibold text-accent"><SourceName source={c.source} where={c.whereInSource} /></span>
          {c.source && <span>{[sourceKinds[c.source.kind]?.label, formatYearRange(c.source.eventTime)].filter(Boolean).join(" · ")}</span>}
        </button>
      ))}
      {error && <p role="alert" className="field-error">{error}</p>}
      {sources.map((source, index) => <DisplayEventSource key={index} source={source} />)}
    </div>
  )
}
