import { useDispatch, useSelector } from "react-redux"
import { cameraStateActions } from "../../AppState/stateSliceCamera"
import { editEventStateActions } from "../../AppState/stateSliceEditEvent"
import { mouseStateActions } from "../../AppState/stateSliceMouseInfo"
import { EditorPrompt } from "./EditorPrompt"

// In-page "Discard your changes?" over the editor (claudePlans/14), open while pendingExit is
// set. Discard and Save draft go on to wherever the user was heading.
export function DiscardPrompt({ drafts }) {
  const pendingExit = useSelector((state) => state.editEventReducer.pendingExit)
  const hasDraft = useSelector((state) => state.editEventReducer.draft !== null)
  const reduxDispatch = useDispatch()

  if (!pendingExit) return null

  const leave = () => {
    reduxDispatch(editEventStateActions.endEditMode())
    // SearchSectionMain owns selecting an event, and takes requests through this.
    if (pendingExit.eventId) reduxDispatch(mouseStateActions.setPendingGlobeEventSelection({ eventId: pendingExit.eventId }))
    if (pendingExit.centerOn) reduxDispatch(cameraStateActions.centerOn(pendingExit.centerOn))
  }

  return (
    <EditorPrompt
      testId="discard-prompt"
      title="Discard your changes?"
      text={hasDraft
        ? "Your edits since you last saved the draft would be lost. The saved draft stays."
        : "Your edits to this event haven't been submitted."}
      error={drafts.error}
      safeLabel="Keep editing"
      onSafe={() => reduxDispatch(editEventStateActions.cancelExit())}
      disabled={drafts.saving}
    >
      <button className="btn-secondary" onClick={() => drafts.save(leave)} disabled={drafts.saving}>
        {drafts.saving ? "Saving…" : "Save draft"}
      </button>
      <button className="btn-danger" onClick={leave} disabled={drafts.saving}>Discard</button>
    </EditorPrompt>
  )
}
