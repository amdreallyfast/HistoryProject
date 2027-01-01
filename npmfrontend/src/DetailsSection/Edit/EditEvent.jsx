import { useState } from "react"
import { useSelector, useDispatch } from "react-redux"
import { useQueryClient } from "@tanstack/react-query"
import { EditEventHeader } from "./EditEventHeader";
import { EditEventType } from "./EditEventType";
import { EditEventImage } from "./EditEventImage";
import { EditEventTime } from "./EditEventTime";
import { EditEventRegion } from "./EditEventRegion";
import { EditEventSummary } from "./EditEventSummary";
import { EditEventSources } from "./EditEventSources";
import { editEventStateActions } from "../../AppState/stateSliceEditEvent";
import { eventStateActions } from "../../AppState/stateSliceEvent";
import { selectedEventStateActions } from "../../AppState/stateSliceSelectedEvent";
import { selectEvent } from "../../AppState/selectEvent";
import { getLatestRevisions } from "../../AppState/getLatestRevisions";
import { createEvent, getAllRevisions } from "../../api/historyEventApi";
import { LoginEndedError } from "../../api/loginTokens";
import { accountStateActions } from "../../AppState/stateSliceAccount";
import { eventImageQueryKey } from "../../api/useEventImageDataUrl";
import { frontendToBackend, backendToFrontend, eventToCitedSource } from "../../api/eventMapper";
import { submittedIsbn } from "../../isbn/isbn";
import { PanelHeader } from "../PanelHeader";
import { DiscardPrompt } from "./DiscardPrompt";
import { ReplaceDraftPrompt } from "./ReplaceDraftPrompt";
import { imageUnchanged, selectEditHasChanges, selectHasUnsavedEdits } from "./editHasChanges";
import { useSaveDraft } from "./useDraft";
import { discardDraft } from "../../api/draftApi";
import { formatSavedTime } from "../formatSavedTime";
import { selectEditProblems } from "./editValidation";

export function EditEvent() {
  const reduxDispatch = useDispatch()
  const queryClient = useQueryClient()
  const editState = useSelector((state) => state.editEventReducer)
  const allEvents = useSelector((state) => state.eventReducer.allEvents)
  // Shown read-only. The server stores the signed-in name whatever is sent. Empty only while
  // the login has ended and the sign-in window is open over the editor.
  const revisionAuthor = useSelector((state) => state.accountReducer.account?.displayName ?? "")

  // Submit is confirm-before-commit: while the backend Create is in flight we show a scrim
  // and keep the edit panel open; only on success do we append/select/exit. A failure
  // leaves the panel open with an inline error (and nothing appended → no phantom event).
  const [submitting, setSubmitting] = useState(false)
  const [submitError, setSubmitError] = useState(null)

  const hasChanges = useSelector(selectEditHasChanges)
  // Changes that aren't in a saved draft either.
  const hasUnsavedEdits = useSelector(selectHasUnsavedEdits)
  const drafts = useSaveDraft()
  const { draft } = editState
  // Everything wrong with the edit. The same list turns fields and sections red.
  const problems = useSelector(selectEditProblems)
  const promptOpen = useSelector((state) => state.editEventReducer.pendingExit !== null) || drafts.conflict !== null

  const onSubmitClick = async () => {

    // Find max revision for this eventId. allEvents is null until the user runs
    // Search at least once, so guard against it (a brand-new event submitted from
    // a fresh session has no prior revisions anyway → maxRevision stays 0).
    let maxRevision = 0
    allEvents?.forEach(ev => {
      if (ev.eventId === editState.eventId && ev.revision > maxRevision) {
        maxRevision = ev.revision
      }
    })

    // Build the new revision (stored in allEvents with just lat/long)
    let newEvent = {
      eventId: editState.eventId,
      revision: maxRevision + 1,
      revisionAuthor,
      title: editState.title,
      tags: editState.tags,
      summary: editState.summary,
      eventIsCreationOfSource: editState.eventIsCreationOfSource,
      sourceTitle: editState.sourceTitle?.trim() || null,
      sourceKind: editState.sourceKind,
      checkAt: editState.checkAt,
      isbn: submittedIsbn(editState) ? editState.isbn : null,
      noIsbnAvailable: editState.noIsbnAvailable,
      sourceAuthors: editState.sourceAuthors,
      imageDataUrl: editState.imageDataUrl,
      // Image not changed in the editor: reuse the revision's image row on the backend instead
      // of re-uploading the bytes. Null for new events or a changed image (bytes are sent).
      existingImageId: imageUnchanged(editState) ? (editState.originalEvent?.imageId ?? null) : null,
      eventTime: { ...editState.eventTime },
      primaryLoc: editState.primaryLoc
        ? { lat: editState.primaryLoc.lat, long: editState.primaryLoc.long }
        : null,
      regionBoundaries: editState.regionBoundaries.map(rb => ({
        lat: rb.lat,
        long: rb.long,
      })),
      citations: editState.citations,
    }

    // Confirm with the backend BEFORE committing to local state. Keep the edit panel open
    // (under a scrim) until Create resolves so a rejection never leaves a phantom event.
    setSubmitError(null)
    setSubmitting(true)
    try {
      const created = await createEvent(frontendToBackend(newEvent))
      // A newly uploaded image: cache it under its real image Id, so showing the new revision
      // (whose history entry carries only that Id) doesn't download it straight back.
      if (!newEvent.existingImageId && newEvent.imageDataUrl && created?.EventImageId) {
        queryClient.setQueryData(eventImageQueryKey(created.EventImageId), newEvent.imageDataUrl)
      }
    } catch (err) {
      // Create failed: drop the scrim, stay in edit mode, surface the reason so the user
      // can fix and retry. Nothing was committed, so there is no phantom to clean up.
      setSubmitting(false)
      // Sign in again over the editor, which keeps everything entered; then submit again.
      if (err instanceof LoginEndedError) reduxDispatch(accountStateActions.loginHasEnded())
      setSubmitError(err.message || "Submit failed. Please try again.")
      return
    }

    // The draft has become an event. If this fails, the draft is still offered, and resuming it
    // says that the event has a newer revision.
    if (draft) {
      discardDraft(draft.version)
        .catch((err) => console.error({ "EditEvent.onSubmitClick[discardDraft]": err.message }))
        .finally(() => queryClient.invalidateQueries({ queryKey: ["draft"] }))
    }

    // Create succeeded — confirm with an authoritative re-fetch of THIS event's revisions
    // and update it in place (rather than trusting the locally-built optimistic event).
    // The scrim stays up across this second round-trip; on resolve the details, search
    // list, globe, and revision-history list are all in sync with the server.
    try {
      const fresh = (await getAllRevisions(newEvent.eventId)).map(backendToFrontend)
      if (!fresh.length) throw new Error("no revisions returned")
      reduxDispatch(eventStateActions.upsertEventRevisions({ eventId: newEvent.eventId, revisions: fresh }))
      // Seed RevisionStack's query cache from the same fetch so its list is correct the
      // instant the panel opens (no separate refetch delay).
      queryClient.setQueryData(["revisions", newEvent.eventId], fresh)
      const latest = getLatestRevisions(fresh).find(e => e.eventId === newEvent.eventId) ?? fresh[0]
      selectEvent(reduxDispatch, latest)
    } catch (refetchErr) {
      // Create succeeded but the confirming re-fetch failed (e.g. a network blip on the
      // second call). Fall back to the optimistic local event so the successful submit is
      // not lost, and let RevisionStack refetch on its own.
      console.error({ "EditEvent.onSubmitClick[refetch]": refetchErr.message })
      reduxDispatch(eventStateActions.appendEvent(newEvent))
      selectEvent(reduxDispatch, newEvent)
      queryClient.invalidateQueries({ queryKey: ["revisions", newEvent.eventId] })
    }
    // Sources can now be found by the search, and show what this revision says.
    queryClient.invalidateQueries({ queryKey: ["sources"] })
    reduxDispatch(editEventStateActions.endEditMode())
    if (editState.sourceForDraft && newEvent.eventIsCreationOfSource) {
      reduxDispatch(editEventStateActions.offerReturnToDraft({
        title: editState.sourceForDraft.title,
        citation: { sourceEventId: newEvent.eventId, link: editState.sourceForDraft.link, whereInSource: "", source: eventToCitedSource(newEvent) },
      }))
    }
  }

  // A source that isn't in the search: keep this event as the draft, and enter the source first.
  const onEnterNewSource = (link) => drafts.save(() => {
    reduxDispatch(eventStateActions.setSelectedEvent(null))
    reduxDispatch(selectedEventStateActions.clear())
    reduxDispatch(editEventStateActions.prepareNewEvent({ sourceForDraft: { title: editState.title, link } }))
  })

  // Cancel and the X: leave the editor, asking first only if something would be lost.
  const onLeaveClick = () => {
    reduxDispatch(hasUnsavedEdits ? editEventStateActions.requestExit() : editEventStateActions.endEditMode())
  }

  const canSubmit = hasChanges && problems.length === 0 && !submitting && !drafts.saving

  return (
    // Fixed header and footer, scrolling body (claudePlans/13). The root is exactly the panel's
    // height, so the absolute "Submitting..." scrim covers all of it wherever the body is scrolled.
    <div className="relative flex h-full min-h-0 flex-col text-left">
      {/* inert: nothing behind the discard prompt can be clicked or tabbed to. */}
      <div className="contents" inert={promptOpen}>
      <PanelHeader
        label={editState.originalEvent?.title ? "Editing · new revision" : editState.eventIsCreationOfSource ? "New source" : "New event"}
        closeLabel="Close editor"
        onClose={onLeaveClick}
        disabled={submitting || drafts.saving}
      />

      {editState.sourceForDraft && (
        <p data-testid="source-for-draft" role="status" className="m-0 border-b border-white/[0.08] bg-white/[0.04] px-[18px] py-2 text-xs text-ink-soft">
          {`A source for your draft "${editState.sourceForDraft.title || "Untitled"}". You can return to the draft after submitting this.`}
        </p>
      )}

      {draft?.newerRevision && (
        <p data-testid="draft-newer-revision" role="status" className="m-0 border-b border-white/[0.08] bg-white/[0.04] px-[18px] py-2 text-xs text-ink-soft">
          {`${draft.newerRevision.RevisionAuthor} submitted revision ${draft.newerRevision.Revision} of this event after you saved this draft. Submitting replaces what it shows with yours.`}
        </p>
      )}

      <div className="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto px-1.5 py-2">
        {/* First, because a source's title suggests the event's. */}
        <EditEventType />
        <EditEventHeader />
        <EditEventImage />
        <EditEventTime />
        <EditEventRegion />
        <EditEventSummary />
        <EditEventSources onEnterNewSource={onEnterNewSource} saving={drafts.saving} />
      </div>

      {/* Inline error when the backend rejects the submit (panel stays open to retry). */}
      {submitError && (
        <div data-testid="submit-error" className="field-error border-t border-white/[0.08] px-[18px] pt-2">{submitError}</div>
      )}

      {/* Why Submit is off; the problem itself may be scrolled out of view. */}
      {hasChanges && problems.length > 0 && (
        <div data-testid="submit-blocked" role="status" className="field-error border-t border-white/[0.08] px-[18px] pt-2">
          {`Fix ${problems.length} ${problems.length === 1 ? "problem" : "problems"} to submit (marked in red)`}
        </div>
      )}

      {drafts.error && !promptOpen && (
        <div data-testid="draft-error" role="alert" className="field-error border-t border-white/[0.08] px-[18px] pt-2">{drafts.error}</div>
      )}

      <div className={`flex flex-col gap-2 px-[18px] py-3 ${hasChanges && problems.length > 0 ? "" : "border-t border-white/[0.08]"}`}>
        <div className="flex justify-between gap-2 text-xs text-ink-faint">
          {/* Revision author: read-only, shows what will be stored on submit. */}
          <span>by <span data-testid="edit-revision-author">{revisionAuthor}</span></span>
          {draft && <span data-testid="draft-status" role="status">Draft saved {formatSavedTime(draft.savedAt)}</span>}
        </div>
        <div className="flex items-center justify-end gap-2">
          <button className="btn-quiet mr-auto" onClick={() => drafts.save()} disabled={!hasUnsavedEdits || submitting || drafts.saving}>
            {drafts.saving ? "Saving…" : "Save draft"}
          </button>
          <button className="btn-secondary" onClick={onLeaveClick} disabled={submitting || drafts.saving}>
            Cancel
          </button>
          <button data-testid="submit-event-button" className="btn-primary" onClick={onSubmitClick} disabled={!canSubmit}>
            Submit
          </button>
        </div>
      </div>

      </div>
      {/* One question at a time: the replace prompt may come from the discard prompt. */}
      {drafts.conflict ? <ReplaceDraftPrompt drafts={drafts} /> : <DiscardPrompt drafts={drafts} />}

      {/* Pending overlay: scrim + orbiting comet while the backend Create is in flight. */}
      {submitting && (
        <div data-testid="submit-overlay" className="absolute inset-0 z-10 flex justify-center rounded-2xl bg-[#03050b]/60">
          <div className="mt-[33%] flex flex-col items-center gap-3 py-4">
            <div className="relative h-12 w-12 animate-spin">
              <div className="absolute left-1/2 top-0 h-2.5 w-2.5 -translate-x-1/2 rounded-full bg-white shadow-[0_0_8px_2px_rgba(255,255,255,0.8)]" />
            </div>
            <span className="font-medium text-ink">Submitting...</span>
          </div>
        </div>
      )}
    </div>
  )
}