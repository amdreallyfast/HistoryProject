import { describe, expect, it } from "vitest"
import { sourcesDiffer } from "./comparableSource"

// As eventMapper loads a source with no "where in source" from the backend...
const loaded = {
  title: "Thanksgivings Eve tinkering", isbn: null, whereInSource: "",
  publicationTime: { earliestYear: "2026", earliestMonth: "11", earliestDay: "25", latestYear: "2026", latestMonth: "11", latestDay: "25" },
  authors: [],
}
// ...and as stateSliceEditSources copies it into the editor (seen on the test site, 2026-12-20).
const editing = { ...loaded, whereInSource: null, id: "abc", publicationTime: { ...loaded.publicationTime } }

describe("sourcesDiffer", () => {
  it("treats null and empty string as the same", () => {
    expect(sourcesDiffer(editing, loaded)).toBe(false)
  })
  it("treats numbers and their strings as the same", () => {
    expect(sourcesDiffer({ ...editing, publicationTime: { ...editing.publicationTime, earliestYear: 2026 } }, loaded)).toBe(false)
  })
  it("ignores fields that are not edited (ids)", () => {
    expect(sourcesDiffer({ ...editing, id: "other" }, loaded)).toBe(false)
  })
  it("sees real changes", () => {
    expect(sourcesDiffer({ ...editing, title: "New title" }, loaded)).toBe(true)
    expect(sourcesDiffer({ ...editing, whereInSource: "ch. 3" }, loaded)).toBe(true)
    expect(sourcesDiffer({ ...editing, publicationTime: { ...editing.publicationTime, latestDay: "26" } }, loaded)).toBe(true)
    expect(sourcesDiffer({ ...editing, authors: [{ id: "x", name: "Ann" }] }, loaded)).toBe(true)
  })
  it("compares authors by name", () => {
    expect(sourcesDiffer({ ...editing, authors: [{ id: "x", name: "Ann" }] }, { ...loaded, authors: [{ name: "Ann" }] })).toBe(false)
  })
})
