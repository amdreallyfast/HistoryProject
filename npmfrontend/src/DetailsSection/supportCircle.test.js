import { describe, expect, it } from "vitest"
import { supportCircle } from "./supportCircle"

const graph = (links) => Object.fromEntries(Object.entries(links).map(([id, to]) =>
  [id, { source: { title: id.toUpperCase() }, supportedBy: to.map((sourceEventId) => ({ sourceEventId })) }]))

describe("supportCircle", () => {
  it("names the shortest way round", () => {
    expect(supportCircle(graph({ a: ["b"], b: [] }), "a", "b")).toContain("A is supported by B, so it can't")
    expect(supportCircle(graph({ a: ["b", "c"], b: ["d"], c: ["b"], d: [] }), "a", "d"))
      .toContain("A is supported by B, which is supported by D, so")
  })
  it("is null without one, also when the stored data has a circle or a missing source", () => {
    expect(supportCircle(graph({ a: ["b"], b: ["a", "gone"] }), "a", "x")).toBeNull()
  })
})
