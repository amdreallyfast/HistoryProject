import { describe, expect, it } from "vitest"
import { editEventStateActions as actions, stateSliceEditEvent } from "./stateSliceEditEvent"

const run = (start, ...steps) => steps.reduce(stateSliceEditEvent.reducer, { ...stateSliceEditEvent.getInitialState(), ...start })
const check = (on) => actions.setEventIsCreationOfSource({ eventIsCreationOfSource: on })

// The event's title and tag follow the source it is the creation of (claudePlans/18).
describe("a source's event title and tag", () => {
  it("follows the source's title and kind", () => {
    const state = run({ eventIsCreationOfSource: true, sourceKind: "Modern" }, actions.setSourceTitle("Saturnalia"))
    expect(state.title).toBe('Publication of "Saturnalia"')
    expect(run(state, actions.setSourceKind("Ancient")).title).toBe('Writing of "Saturnalia"')
    expect(run(state, actions.setSourceTitle("")).title).toBeNull()
  })
  it("stops following once it is edited", () => {
    const state = run({ sourceKind: "Modern", sourceTitle: "Lives" }, actions.setTitle("The Lives appear"), actions.setSourceTitle("Lives II"))
    expect(state.title).toBe("The Lives appear")
  })
  it("takes the typed title when the box is checked, and adds the tag", () => {
    const state = run({ title: "Lives", tags: ["zeus", "rome"] }, check(true))
    expect(state).toMatchObject({ title: 'Publication of "Lives"', sourceTitle: "Lives", sourceKind: "Modern", tags: ["rome", "source", "zeus"] })
    const off = run(state, check(false))
    expect(off).toMatchObject({ title: 'Publication of "Lives"', tags: ["rome", "zeus"] })
    // Not 'Publication of "Publication of ..."'.
    expect(run(off, check(true))).toMatchObject({ title: 'Publication of "Lives"', sourceTitle: "Lives" })
    expect(run({ title: 'Publication of "Lives"', tags: [] }, check(true)).sourceTitle).toBe("Lives")
  })
  it("starts a new source as a modern work, which alone isn't a change", () => {
    const state = run({}, actions.prepareNewEvent({ isSource: true }), actions.startNewEvent({ id: "1", lat: 1, long: 2 }))
    expect(state).toMatchObject({ eventIsCreationOfSource: true, sourceKind: "Modern", tags: ["source"] })
    expect(state.originalEvent).toMatchObject({ eventIsCreationOfSource: true, sourceKind: "Modern", tags: ["source"] })
  })
})
