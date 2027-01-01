import { readFileSync } from "node:fs"
import { fileURLToPath } from "node:url"
import { dirname, join } from "node:path"
import { describe, it, expect } from "vitest"
import { formatIsbn, isValidIsbn, normalizeIsbn } from "./isbn"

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

it.each([
  ["9780306406157", "978-0-306-40615-7"],
  ["97803064-0615 7", "978-0-306-40615-7"],
  ["080442957x", "0-8044-2957-X"],
  ["9791090636071", "979-10-90636-07-1"],
  ["9780306406158", "9780306406158"], // not an ISBN
  ["", ""],
  [null, null],
])("puts the dashes of %s where they belong", (isbn, formatted) => {
  expect(formatIsbn(isbn)).toBe(formatted)
})
