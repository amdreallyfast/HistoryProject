import { hyphenate } from "isbn3"

// ISBN format check. Must agree with WebAPI/WebAPI/Validation/Isbn.cs; both are tested against
// tests/fixtures/isbnContract.json.

// Without the spaces and hyphens people type between the groups.
export function normalizeIsbn(isbn) {
  return (isbn ?? "").replace(/[ -]/g, "").toUpperCase()
}

// 13 digits starting 978 or 979, or the older 10 characters (the last may be X), with a correct
// check digit. This catches typos; it doesn't mean that such a book exists.
export function isValidIsbn(isbn) {
  const s = normalizeIsbn(isbn)
  if (/^97[89][0-9]{10}$/.test(s)) {
    return [...s].reduce((sum, c, i) => sum + Number(c) * (i % 2 === 0 ? 1 : 3), 0) % 10 === 0
  }
  if (/^[0-9]{9}[0-9X]$/.test(s)) {
    return [...s].reduce((sum, c, i) => sum + (c === "X" ? 10 : Number(c)) * (10 - i), 0) % 11 === 0
  }
  return false
}

// With its dashes in the official places, whichever way it was typed or stored. They depend on
// tables of country and publisher ranges, which isbn3 has; text it doesn't know stays as it is.
export function formatIsbn(isbn) {
  return (isValidIsbn(isbn) && hyphenate(normalizeIsbn(isbn))) || isbn
}

// The ISBN that an edit would submit: none when its box is hidden.
export const submittedIsbn = (ev) =>
  ev.sourceKind === "Modern" && !ev.noIsbnAvailable ? normalizeIsbn(ev.isbn) : ""
