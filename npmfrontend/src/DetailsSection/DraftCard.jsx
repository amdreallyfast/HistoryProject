import { useState } from "react"
import { useSelector } from "react-redux"
import { useDraftSummary, useStoredDraft } from "./Edit/useDraft"
import { formatSavedTime } from "./formatSavedTime"

// "Resume draft" in the empty details panel, above "Create New Event" (claudePlans/17). Shows
// nothing when there is no draft.
export function DraftCard() {
  const { data: draft, isError, refetch } = useDraftSummary()
  const { busy, error, resume, discard } = useStoredDraft()
  // Entered for this draft just now, if any (see ReturnToDraft).
  const waitingSource = useSelector((state) => state.editEventReducer.returnToDraft?.citation)
  const [confirming, setConfirming] = useState(false)

  if (isError) {
    return (
      <div className="flex items-center gap-2 text-xs text-ink-faint">
        Couldn&apos;t check for a saved draft.
        <button className="btn-quiet min-h-7 px-2 text-xs" onClick={() => refetch()}>Try again</button>
      </div>
    )
  }
  if (!draft) return null

  return (
    <div data-testid="draft-card" className="card w-full gap-2 border border-dashed border-white/20 text-left">
      <div>
        <div className="section-label">Unfinished draft</div>
        <div className="break-words text-sm font-semibold text-ink">{draft.Title || "Untitled"}</div>
        <div className="text-xs text-ink-faint">Saved {formatSavedTime(draft.SavedAt)}</div>
      </div>
      {error && <p role="alert" className="field-error m-0">{error}</p>}
      {confirming ? (
        <div className="flex flex-wrap items-center justify-end gap-2">
          <span className="mr-auto text-xs text-ink-muted">Discard it for good?</span>
          <button className="btn-secondary" autoFocus onClick={() => setConfirming(false)} disabled={busy}>Keep</button>
          <button className="btn-danger" disabled={busy}
            onClick={() => discard(draft.Version).then(() => setConfirming(false))}>
            Discard
          </button>
        </div>
      ) : (
        <div className="flex justify-end gap-2">
          <button className="btn-quiet" onClick={() => setConfirming(true)} disabled={busy}>Discard</button>
          <button className="btn-primary" onClick={() => resume(waitingSource)} disabled={busy}>{busy ? "Loading…" : "Resume draft"}</button>
        </div>
      )}
    </div>
  )
}
