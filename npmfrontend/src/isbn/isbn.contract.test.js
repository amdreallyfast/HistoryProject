import { readFileSync } from "node:fs"
import { fileURLToPath } from "node:url"
import { dirname, join } from "node:path"
import { describe, it, expect } from "vitest"
import { isValidIsbn, normalizeIsbn } from "./isbn"

// The frontend half of the ISBN contract; the backend half is
// WebAPI/UnitTesting/SourceEventTests.cs. Both read the same fixture.
const fixturePath = join(dirname(fileURLToPath(import.meta.url)), "../../tests/fixtures/isbnContract.json")
const { cases } = JSON.parse(readFileSync(fixturePath, "utf8"))

describe("ISBN contract", () => {
  it("has cases", () => expect(cases.length).toBeGreaterThan(0))
  it.each(cases)("$name", ({ isbn, valid, normalized }) => {
    expect(isValidIsbn(isbn)).toBe(valid)
    if (normalized) expect(normalizeIsbn(isbn)).toBe(normalized)
  })
})

it("treats a missing ISBN as empty", () => {
  expect(normalizeIsbn(null)).toBe("")
  expect(isValidIsbn(undefined)).toBe(false)
})
