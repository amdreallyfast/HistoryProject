import { expect, it } from "vitest"
import { sortByTitle } from "./sortByTitle"

it("sorts by title, ignoring case, with missing sources last and the input unchanged", () => {
  const items = ["saturnalia", null, "Caesar", "A Companion"].map((title) => ({ source: title && { title } }))
  expect(sortByTitle(items).map((i) => i.source?.title)).toEqual(["A Companion", "Caesar", "saturnalia", undefined])
  expect(items[0].source.title).toBe("saturnalia")
})
