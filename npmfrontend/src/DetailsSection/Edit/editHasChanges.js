import { normalizeIsbn } from "../../isbn/isbn"
import { draftContent } from "./draftContent"
import { sourcesDiffer } from "./comparableSource"

const sameText = (a, b) => (a ?? "") === (b ?? "")

// Does the edit in progress differ from the event as it was loaded? Compares what the user can
// edit. Positions are compared by lat/long only (sphere points get new ids and xyz).
export function editHasChanges(editState, editSources) {
  const orig = editState.originalEvent
  if (!editState.editModeOn || !orig) return false

  if (!sameText(editState.title, orig.title)) return true
  if (!sameText(editState.summary, orig.summary)) return true
  if (editState.eventIsCreationOfSource !== orig.eventIsCreationOfSource) return true
  if (editState.eventIsCreationOfSource && sourceFieldsDiffer(editState, orig)) return true
  if (!imageUnchanged(editState)) return true
  if (JSON.stringify(editState.tags) !== JSON.stringify(orig.tags)) return true
  if (JSON.stringify(editState.eventTime) !== JSON.stringify(orig.eventTime)) return true

  if (editState.primaryLoc?.lat !== orig.primaryLoc?.lat) return true
  if (editState.primaryLoc?.long !== orig.primaryLoc?.long) return true

  if (editState.regionBoundaries.length !== orig.regionBoundaries.length) return true
  if (editState.regionBoundaries.some((b, i) =>
    b.lat !== orig.regionBoundaries[i].lat || b.long !== orig.regionBoundaries[i].long)) return true

  const sources = Object.values(editSources)
  return sources.length !== orig.sources.length || sources.some((s, i) => sourcesDiffer(s, orig.sources[i]))
}

const sourceFieldsDiffer = (a, b) =>
  normalizeIsbn(a.isbn) !== normalizeIsbn(b.isbn)
  || a.noIsbnAvailable !== b.noIsbnAvailable
  || JSON.stringify(a.sourceAuthors) !== JSON.stringify(b.sourceAuthors)

// The image is untouched only if both its bytes and its backend Id are. Comparing bytes alone
// misses a removal: an image loaded by Id has no bytes before or after (claudePlans/14).
export function imageUnchanged(editState) {
  const orig = editState.originalEvent
  return (editState.imageDataUrl ?? null) === (orig?.imageDataUrl ?? null)
    && (editState.imageId ?? null) === (orig?.imageId ?? null)
}

export const selectEditHasChanges = (state) => editHasChanges(state.editEventReducer, state.editSources)

// Would leaving the editor lose anything? Not if it is all in the saved draft.
export function hasUnsavedEdits(editState, editSources) {
  if (!editHasChanges(editState, editSources)) return false
  const { draft } = editState
  return !draft
    || draft.imageDataUrl !== (editState.imageDataUrl ?? null)
    || draft.content !== draftContent(editState, editSources)
}

export const selectHasUnsavedEdits = (state) => hasUnsavedEdits(state.editEventReducer, state.editSources)
