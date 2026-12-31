import { buildSelectedEventPayload } from "../../AppState/selectEvent"
import { comparableSource } from "./comparableSource"

// What a saved draft holds, and back (claudePlans/17). Everything in the editor, valid or not,
// except a newly chosen image, which is stored next to it. The backend stores this as text and
// never looks inside, so a change to its shape must still read drafts saved before the change:
// give a new field a default in parseDraftContent.

const orNull = (v) => (v === undefined || v === "" ? null : v)
const position = (p) => (p ? { lat: p.lat, long: p.long } : null)

const eventFields = (ev, sources) => ({
  title: orNull(ev.title),
  tags: ev.tags,
  eventIsCreationOfSource: ev.eventIsCreationOfSource,
  isbn: orNull(ev.isbn),
  noIsbnAvailable: ev.noIsbnAvailable,
  sourceAuthors: ev.sourceAuthors,
  imageId: orNull(ev.imageId),
  summary: orNull(ev.summary),
  eventTime: Object.fromEntries(Object.entries(ev.eventTime).map(([part, v]) => [part, orNull(v)])),
  primaryLoc: position(ev.primaryLoc),
  regionBoundaries: ev.regionBoundaries.map(position),
  sources: sources.map((source) => {
    const s = comparableSource(source)
    return { ...s, authors: s.authors.map((name) => ({ name })) }
  }),
})

// Also used to tell whether anything changed since the last save, so equal edits must give equal
// text: blanks are always null, and the globe's own ids and x/y/z are left out.
export function draftContent(editState, editSources) {
  return JSON.stringify({
    eventId: editState.eventId,
    ...eventFields(editState, Object.values(editSources)),
    original: eventFields(editState.originalEvent, editState.originalEvent.sources),
  })
}

// The payload for editEventStateActions.resumeDraft.
export function parseDraftContent(content) {
  const { original, ...event } = JSON.parse(content)
  return {
    event: buildSelectedEventPayload(event),
    original: { ...buildSelectedEventPayload(original), eventId: event.eventId, imageDataUrl: null },
  }
}
