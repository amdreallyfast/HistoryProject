import { buildSelectedEventPayload } from "../../AppState/selectEvent"
import { sourceTitleFromEventTitle } from "../sourceKinds"

// What a saved draft holds, and back (claudePlans/17). Everything in the editor, valid or not,
// except a newly chosen image, which is stored next to it. The backend stores this as text and
// never looks inside, so a change to its shape must still read drafts saved before the change:
// give a new field a default in parseDraftContent.

const orNull = (v) => (v === undefined || v === "" ? null : v)
const position = (p) => (p ? { lat: p.lat, long: p.long } : null)

const eventFields = (ev) => ({
  title: orNull(ev.title),
  tags: ev.tags,
  eventIsCreationOfSource: ev.eventIsCreationOfSource,
  sourceTitle: orNull(ev.sourceTitle),
  sourceKind: ev.sourceKind,
  checkAt: orNull(ev.checkAt),
  isbn: orNull(ev.isbn),
  noIsbnAvailable: ev.noIsbnAvailable,
  sourceAuthors: ev.sourceAuthors,
  imageId: orNull(ev.imageId),
  summary: orNull(ev.summary),
  eventTime: Object.fromEntries(Object.entries(ev.eventTime).map(([part, v]) => [part, orNull(v)])),
  primaryLoc: position(ev.primaryLoc),
  regionBoundaries: ev.regionBoundaries.map(position),
  citations: ev.citations.map((c) => ({ ...c, whereInSource: orNull(c.whereInSource) })),
  sources: ev.sources,
})

// Also used to tell whether anything changed since the last save, so equal edits must give equal
// text: blanks are always null, and the globe's own ids and x/y/z are left out.
export function draftContent(editState) {
  return JSON.stringify({
    eventId: editState.eventId,
    ...eventFields(editState),
    original: eventFields(editState.originalEvent),
  })
}

// Drafts from before citations existed have none, and from before source records only the event's
// title.
const read = (event) => buildSelectedEventPayload({
  citations: [],
  sourceTitle: event.eventIsCreationOfSource ? sourceTitleFromEventTitle(event.title) : null,
  sourceKind: event.isbn ? "Modern" : null,
  checkAt: null,
  ...event,
})

// The payload for editEventStateActions.resumeDraft.
export function parseDraftContent(content) {
  const { original, ...event } = JSON.parse(content)
  return {
    event: read(event),
    original: { ...read(original), eventId: event.eventId, imageDataUrl: null },
  }
}
