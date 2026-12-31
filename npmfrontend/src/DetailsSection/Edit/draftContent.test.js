import { describe, expect, it } from "vitest"
import { editEventStateActions, stateSliceEditEvent } from "../../AppState/stateSliceEditEvent"
import { editSourcesStateActions, stateSliceEditSources } from "../../AppState/stateSliceEditSources"
import { buildSelectedEventPayload } from "../../AppState/selectEvent"
import { draftContent, parseDraftContent } from "./draftContent"
import { editHasChanges, hasUnsavedEdits } from "./editHasChanges"

const time = (y) => ({ earliestYear: y, earliestMonth: null, earliestDay: null, latestYear: y, latestMonth: null, latestDay: null })
const loaded = buildSelectedEventPayload({
  eventId: "e1", title: "Ides", tags: ["rome"], summary: "S", imageId: "img", eventTime: time("-44"),
  eventIsCreationOfSource: true, isbn: "9780306406157", noIsbnAvailable: false, sourceAuthors: ["B", "A"],
  primaryLoc: { lat: 41.895, long: 12.477 },
  regionBoundaries: [{ lat: 42, long: 12 }, { lat: 41, long: 12 }, { lat: 41, long: 13 }],
  sources: [{ title: "Lives", isbn: null, whereInSource: "", publicationTime: time("100"), authors: [{ name: "Suetonius" }] }],
})

const edit = stateSliceEditEvent.reducer
const loadSources = (state) => stateSliceEditSources.reducer({}, editSourcesStateActions.loadSources(state.sources))
const resume = (content, imageDataUrl = null) => edit(undefined, editEventStateActions.resumeDraft({
  ...parseDraftContent(content), imageDataUrl, draft: { version: "v", content, imageDataUrl, newerRevision: null },
}))

describe("draft content", () => {
  it("brings back an edit, still counted as changed but with nothing unsaved", () => {
    let state = edit(undefined, editEventStateActions.loadEvent(loaded))
    state = edit(state, editEventStateActions.setTitle("Ides of March"))
    state = edit(state, editEventStateActions.setSummary("")) // unfinished
    state = edit(state, editEventStateActions.setEventTimeLatestMonth(""))
    const sources = loadSources(state)
    const content = draftContent(state, sources)

    const resumed = resume(content)
    const resumedSources = loadSources(resumed)
    expect(resumed).toMatchObject({
      editModeOn: true, eventId: "e1", title: "Ides of March", summary: null, imageId: "img", tags: ["rome"],
      isbn: "9780306406157", sourceAuthors: ["B", "A"], primaryLoc: { lat: 41.895, long: 12.477 },
      sources: [{ title: "Lives", authors: [{ name: "Suetonius" }] }],
      originalEvent: { title: "Ides", summary: "S", imageId: "img" },
    })
    expect(resumed.regionBoundaries.map((p) => [p.lat, p.long])).toEqual([[42, 12], [41, 12], [41, 13]])
    expect(resumed.regionBoundaries.every((p) => p.id && Number.isFinite(p.x))).toBe(true)
    expect(editHasChanges(resumed, resumedSources)).toBe(true)
    expect(hasUnsavedEdits(resumed, resumedSources)).toBe(false)

    const more = edit(resumed, editEventStateActions.setTitle("More"))
    expect(hasUnsavedEdits(more, resumedSources)).toBe(true)
    const image = edit(resumed, editEventStateActions.setImageDataUrl({ dataUrl: "data:image/png;base64,iVBORw0K" }))
    expect(hasUnsavedEdits(image, resumedSources)).toBe(true)
  })

  it("brings back a new event with only its pin and an image", () => {
    const pin = loaded.primaryLoc
    let state = edit(undefined, editEventStateActions.startNewEvent(pin))
    const png = "data:image/png;base64,iVBORw0K"
    state = edit(state, editEventStateActions.setImageDataUrl({ dataUrl: png }))
    const content = draftContent(state, {})
    expect(content).not.toContain("iVBOR")
    const resumed = resume(content, png)
    expect(resumed.originalEvent.title).toBeNull()
    expect(resumed.eventId).toBe(state.eventId)
    expect(editHasChanges(resumed, {})).toBe(true)
    expect(hasUnsavedEdits(resumed, {})).toBe(false)
  })
})
