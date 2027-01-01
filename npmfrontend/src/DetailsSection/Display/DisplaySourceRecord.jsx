import { useSelector } from "react-redux"
import { sourceKinds } from "../sourceKinds"

// The source that the shown event is the creation of (claudePlans/18).
export function DisplaySourceRecord() {
  const event = useSelector((state) => state.selectedEventReducer)
  const checks = [event.isbn && `ISBN ${event.isbn}`, event.checkAt].filter(Boolean)

  return (
    <div data-testid="source-record" className="card border border-accent/30 bg-accent/10 text-xs text-ink-muted">
      <span>Source</span>
      <span className="break-words font-display text-base font-semibold text-ink">{event.sourceTitle}</span>
      <span>
        {[sourceKinds[event.sourceKind]?.label ?? "Kind not entered", event.sourceAuthors.join(", ") || "Author unknown"].join(" · ")}
      </span>
      {checks.length > 0
        ? <span className="break-words">Check it yourself: <span className="text-ink">{checks.join(" · ")}</span></span>
        : event.noIsbnAvailable && <span>No ISBN available</span>}
    </div>
  )
}
