import { useDispatch, useSelector } from "react-redux"
import { editEventStateActions } from "../../AppState/stateSliceEditEvent"
import { convertTimeToGregorianYearMonthDayString } from "../convertTimeRangeToString"
import { sourceByline } from "../sourceByline"
import { detailRestrictions } from "./detailRestrictions"

// One cited source. Only "where in source" belongs to this event; the rest is the source's own.
export function EditCitation({ citation, problems }) {
  const eventTime = useSelector((state) => state.editEventReducer.eventTime)
  const reduxDispatch = useDispatch()
  const { sourceEventId, source, whereInSource } = citation

  return (
    <div data-testid="source-card" className={`card ${problems.length ? "card-invalid" : ""}`}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div data-testid="source-card-title" className="break-words text-sm font-semibold text-ink">{source?.title ?? "Unknown source"}</div>
          {source && <div className="text-xs text-ink-faint">{sourceByline(source)}</div>}
        </div>
        <button type="button" className="btn-icon flex-none hover:bg-danger/25" aria-label="Remove source"
          onClick={() => reduxDispatch(editEventStateActions.removeCitation(sourceEventId))}>
          ✕
        </button>
      </div>

      <label className="mt-1 flex flex-col gap-1 text-xs text-ink-muted">
        Where in source
        <input
          type="text"
          className="field text-sm"
          placeholder="Optional (e.g. chapter 3, page 28)"
          maxLength={detailRestrictions.maxWhereInSourceLength}
          value={whereInSource ?? ""}
          onChange={(e) => reduxDispatch(editEventStateActions.setWhereInSource({ sourceEventId, whereInSource: e.target.value }))}
        />
      </label>

      {/* Names both dates: "the event's earliest date" alone was read as this source's own
          (reported 2026-12-16). "event's" is bold so it stands apart from the source's dates. */}
      {problems.map((p) => p.slot === "beforeEvent" ? (
        <p key={p.slot} data-testid="source-before-event-error" className="field-error">
          {`This source's latest date (${convertTimeToGregorianYearMonthDayString(
            source.eventTime.latestYear, source.eventTime.latestMonth, source.eventTime.latestDay)}) is before the `}
          <strong>{"event's"}</strong>
          {` earliest date (${convertTimeToGregorianYearMonthDayString(
            eventTime.earliestYear, eventTime.earliestMonth, eventTime.earliestDay)}, in "When" above). A source can't be written before the event happened.`}
        </p>
      ) : <p key={p.slot} className="field-error">{p.message}</p>)}
    </div>
  )
}
