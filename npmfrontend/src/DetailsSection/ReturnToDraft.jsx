import { useDispatch, useSelector } from "react-redux"
import { editEventStateActions } from "../AppState/stateSliceEditEvent"
import { useStoredDraft } from "./Edit/useDraft"

// After entering a source that a draft was waiting for: the way back to that draft.
export function ReturnToDraft() {
  const offer = useSelector((state) => state.editEventReducer.returnToDraft)
  const reduxDispatch = useDispatch()
  const { busy, error, resume } = useStoredDraft()
  if (!offer) return null

  return (
    <div data-testid="return-to-draft" role="status" className="flex flex-col gap-2 border-b border-white/[0.08] bg-accent/10 px-[18px] py-3 text-left text-sm">
      <span className="break-words">
        {`Source saved. Return to your draft "${offer.title || "Untitled"}" and add it?`}
      </span>
      {error && <p role="alert" className="field-error">{error}</p>}
      <div className="flex justify-end gap-2">
        <button className="btn-quiet" onClick={() => reduxDispatch(editEventStateActions.dismissReturnToDraft())} disabled={busy}>Not now</button>
        <button className="btn-primary" onClick={() => resume(offer.citation)} disabled={busy}>{busy ? "Loading…" : "Return to draft"}</button>
      </div>
    </div>
  )
}
