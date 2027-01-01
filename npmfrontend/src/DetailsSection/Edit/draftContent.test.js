import { describe, expect, it } from "vitest"
import { editEventStateActions, stateSliceEditEvent } from "../../AppState/stateSliceEditEvent"
import { buildSelectedEventPayload } from "../../AppState/selectEvent"
import { draftContent, parseDraftContent } from "./draftContent"
import { editHasChanges, hasUnsavedEdits } from "./editHasChanges"

const time = (y) => ({ earliestYear: y, earliestMonth: null, earliestDay: null, latestYear: y, latestMonth: null, latestDay: null })
const loaded = buildSelectedEventPayload({
  eventId: "e1", title: "Ides", tags: ["rome"], summary: "S", imageId: "img", eventTime: time("-44"),
  eventIsCreationOfSource: true, sourceTitle: "Ides", sourceKind: "Modern", checkAt: null, isbn: "9780306406157", noIsbnAvailable: false, sourceAuthors: ["B", "A"],
  primaryLoc: { lat: 41.895, long: 12.477 },
  regionBoundaries: [{ lat: 42, long: 12 }, { lat: 41, long: 12 }, { lat: 41, long: 13 }],
  citations: [{ sourceEventId: "s1", link: "DrawsOn", whereInSource: "", source: { eventId: "s1", title: "Old Lives", isbn: null, authors: [], eventTime: time("100") } }],
  sources: [{ title: "Lives", isbn: null, whereInSource: "", publicationTime: time("100"), authors: [{ name: "Suetonius" }] }],
})

const edit = stateSliceEditEvent.reducer
const resume = (content, imageDataUrl = null) => edit(undefined, editEventStateActions.resumeDraft({
  ...parseDraftContent(content), imageDataUrl, draft: { version: "v", content, imageDataUrl, newerRevision: null },
}))

describe("draft content", () => {
  it("brings back an edit, still counted as changed but with nothing unsaved", () => {
    let state = edit(undefined, editEventStateActions.loadEvent(loaded))
    state = edit(state, editEventStateActions.setTitle("Ides of March"))
    state = edit(state, editEventStateActions.setSummary("")) // unfinished
    state = edit(state, editEventStateActions.setEventTimeLatestMonth(""))
    const content = draftContent(state)

    const resumed = resume(content)
    expect(resumed).toMatchObject({
      editModeOn: true, eventId: "e1", title: "Ides of March", summary: null, imageId: "img", tags: ["rome"],
      isbn: "9780306406157", sourceAuthors: ["B", "A"], primaryLoc: { lat: 41.895, long: 12.477 },
      citations: [{ sourceEventId: "s1", source: { title: "Old Lives" } }],
      sources: [{ title: "Lives", authors: [{ name: "Suetonius" }] }],
      originalEvent: { title: "Ides", summary: "S", imageId: "img" },
    })
    expect(resumed.regionBoundaries.map((p) => [p.lat, p.long])).toEqual([[42, 12], [41, 12], [41, 13]])
    expect(resumed.regionBoundaries.every((p) => p.id && Number.isFinite(p.x))).toBe(true)
    expect(editHasChanges(resumed)).toBe(true)
    expect(hasUnsavedEdits(resumed)).toBe(false)

    const more = edit(resumed, editEventStateActions.setTitle("More"))
    expect(hasUnsavedEdits(more)).toBe(true)
    const image = edit(resumed, editEventStateActions.setImageDataUrl({ dataUrl: "data:image/png;base64,iVBORw0K" }))
    expect(hasUnsavedEdits(image)).toBe(true)
  })

  it("reads a draft from before citations existed", () => {
    const old = JSON.parse(draftContent(edit(undefined, editEventStateActions.loadEvent(loaded))))
    delete old.citations
    delete old.original.citations
    const resumed = resume(JSON.stringify(old))
    expect(resumed.citations).toEqual([])
    expect(editHasChanges(resumed)).toBe(false)
  })

  it("reads a draft from before source records existed", () => {
    const old = JSON.parse(draftContent(edit(undefined, editEventStateActions.loadEvent({ ...loaded, title: 'Publication of "Ides"' }))))
    for (const ev of [old, old.original]) for (const key of ["sourceTitle", "sourceKind", "checkAt"]) delete ev[key]
    const resumed = resume(JSON.stringify(old))
    expect(resumed).toMatchObject({ title: 'Publication of "Ides"', sourceTitle: "Ides", sourceKind: "Modern" })
    expect(editHasChanges(resumed)).toBe(false)
  })

  it("reads what a source cited before links had a kind as what it drew on", () => {
    const old = JSON.parse(draftContent(edit(undefined, editEventStateActions.loadEvent(loaded))))
    for (const ev of [old, old.original]) delete ev.citations[0].link
    const resumed = resume(JSON.stringify(old))
    expect(resumed.citations[0].link).toBe("DrawsOn")
    expect(editHasChanges(resumed)).toBe(false)
  })

  it("adds a source entered for the draft, once", () => {
    const content = draftContent(edit(undefined, editEventStateActions.loadEvent(loaded)))
    const resumeWith = (sourceEventId) => edit(undefined, editEventStateActions.resumeDraft({
      ...parseDraftContent(content), imageDataUrl: null, draft: null, citation: { sourceEventId, link: "SupportedBy", whereInSource: "", source: null },
    })).citations.map((c) => c.sourceEventId)
    expect(resumeWith("s2")).toEqual(["s1", "s2"])
    expect(resumeWith("s1")).toEqual(["s1"])
  })

  it("brings back a new event with only its pin and an image", () => {
    const pin = loaded.primaryLoc
    let state = edit(undefined, editEventStateActions.startNewEvent(pin))
    const png = "data:image/png;base64,iVBORw0K"
    state = edit(state, editEventStateActions.setImageDataUrl({ dataUrl: png }))
    const content = draftContent(state)
    expect(content).not.toContain("iVBOR")
    const resumed = resume(content, png)
    expect(resumed.originalEvent.title).toBeNull()
    expect(resumed.eventId).toBe(state.eventId)
    expect(editHasChanges(resumed)).toBe(true)
    expect(hasUnsavedEdits(resumed)).toBe(false)
  })
})
