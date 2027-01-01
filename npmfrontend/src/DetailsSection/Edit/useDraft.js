import { useQuery, useQueryClient } from "@tanstack/react-query"
import { useState } from "react"
import { useDispatch, useSelector, useStore } from "react-redux"
import { accountStateActions } from "../../AppState/stateSliceAccount"
import { editEventStateActions } from "../../AppState/stateSliceEditEvent"
import { discardDraft, DraftExistsError, getDraft, getDraftSummary, saveDraft } from "../../api/draftApi"
import { dataUrlToImageBinary, imageBinaryToDataUrl } from "../../api/imageDataUrl"
import { LoginEndedError } from "../../api/loginTokens"
import { draftContent, parseDraftContent } from "./draftContent"

const useDraftKey = () => ["draft", useSelector((state) => state.accountReducer.account?.email)]

// Whether the account has a saved draft. data is its summary, or null.
export function useDraftSummary() {
  const canEdit = useSelector((state) => state.accountReducer.account?.canEdit ?? false)
  return useQuery({ queryKey: useDraftKey(), queryFn: getDraftSummary, enabled: canEdit, retry: 1 })
}

// Runs one draft request at a time and reports how it went.
function useDraftRequest() {
  const reduxDispatch = useDispatch()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)

  const run = async (request) => {
    setBusy(true)
    setError(null)
    try {
      await request()
    } catch (err) {
      // Sign in again over the editor, which keeps everything entered.
      if (err instanceof LoginEndedError) reduxDispatch(accountStateActions.loginHasEnded())
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }
  return { busy, error, run }
}

// Saving from the editor. `save(then)` calls `then` once the draft is saved. If another draft is
// in the way, `conflict` holds it until the user answers with replace() or keepOld().
export function useSaveDraft() {
  const store = useStore()
  const reduxDispatch = useDispatch()
  const queryClient = useQueryClient()
  const draftKey = useDraftKey()
  const { busy, error, run } = useDraftRequest()
  const [conflict, setConflict] = useState(null)

  const save = (then, replaces) => run(async () => {
    const { editEventReducer: editState } = store.getState()
    const content = draftContent(editState)
    const imageDataUrl = editState.imageDataUrl ?? null
    try {
      const saved = await saveDraft({
        Title: editState.title || null,
        EventId: editState.eventId,
        Content: content,
        ImageBinary: imageDataUrl ? dataUrlToImageBinary(imageDataUrl) : null,
        Replaces: replaces ?? editState.draft?.version ?? null,
      })
      queryClient.setQueryData(draftKey, saved)
      reduxDispatch(editEventStateActions.setDraft({
        version: saved.Version,
        savedAt: saved.SavedAt,
        content,
        imageDataUrl,
        newerRevision: editState.draft?.newerRevision ?? null,
      }))
      setConflict(null)
      then?.()
    } catch (err) {
      if (!(err instanceof DraftExistsError)) throw err
      setConflict({ draft: err.draft, then })
    }
  })

  return {
    save,
    saving: busy,
    error,
    conflict: conflict?.draft ?? null,
    replace: () => save(conflict.then, conflict.draft.Version),
    keepOld: () => setConflict(null),
  }
}

// Resuming or discarding from outside the editor.
export function useStoredDraft() {
  const reduxDispatch = useDispatch()
  const queryClient = useQueryClient()
  const draftKey = useDraftKey()
  const { busy, error, run } = useDraftRequest()

  // `citation` is a source entered for the draft, to add to it.
  const resume = (citation) => run(async () => {
    const stored = await getDraft()
    const imageDataUrl = imageBinaryToDataUrl(stored.ImageBinary)
    reduxDispatch(editEventStateActions.resumeDraft({
      ...parseDraftContent(stored.Content),
      citation,
      imageDataUrl,
      draft: {
        version: stored.Version,
        savedAt: stored.SavedAt,
        content: stored.Content,
        imageDataUrl,
        newerRevision: stored.NewerRevision,
      },
    }))
  })

  const discard = (version) => run(async () => {
    await discardDraft(version)
    await queryClient.invalidateQueries({ queryKey: draftKey })
  })

  return { busy, error, resume, discard }
}
