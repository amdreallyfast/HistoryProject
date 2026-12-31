import { useEffect, useRef } from "react"
import { useDispatch, useSelector } from "react-redux"
import { editEventStateActions } from "../../AppState/stateSliceEditEvent"
import { mouseStateActions } from "../../AppState/stateSliceMouseInfo"

// In-page "Discard your changes?" over the editor (claudePlans/14), open while pendingExit is
// set. Discard goes on to wherever the user was heading.
export function DiscardPrompt() {
  const pendingExit = useSelector((state) => state.editEventReducer.pendingExit)
  const reduxDispatch = useDispatch()
  const keepButtonRef = useRef(null)

  // The safe choice has the focus, and Escape means the same wherever the focus is.
  useEffect(() => {
    if (!pendingExit) return
    keepButtonRef.current?.focus()
    const onKeyDown = (e) => {
      if (e.key === "Escape") reduxDispatch(editEventStateActions.cancelExit())
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [pendingExit, reduxDispatch])

  if (!pendingExit) return null

  const onDiscard = () => {
    reduxDispatch(editEventStateActions.endEditMode())
    // SearchSectionMain owns selecting an event, and takes requests through this.
    if (pendingExit.eventId) reduxDispatch(mouseStateActions.setPendingGlobeEventSelection(pendingExit.eventId))
  }

  return (
    <div data-testid="discard-prompt" className="absolute inset-0 z-20 flex items-center justify-center rounded-2xl bg-[#03050b]/70 p-6">
      <div role="alertdialog" aria-modal="true" aria-labelledby="discard-title" aria-describedby="discard-text"
        className="flex w-full flex-col gap-3 rounded-2xl border border-white/15 bg-[#0d1220] p-5 text-left">
        <h2 id="discard-title" className="m-0 font-display text-lg font-semibold">Discard your changes?</h2>
        <p id="discard-text" className="m-0 text-sm text-ink-muted">Your edits to this event haven&apos;t been submitted.</p>
        <div className="flex justify-end gap-2">
          <button ref={keepButtonRef} className="btn-secondary" onClick={() => reduxDispatch(editEventStateActions.cancelExit())}>
            Keep editing
          </button>
          <button className="btn-danger" onClick={onDiscard}>Discard</button>
        </div>
      </div>
    </div>
  )
}
