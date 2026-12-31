import { isValidIsbn, normalizeIsbn } from "../../isbn/isbn"
import { createSelector } from "@reduxjs/toolkit"
import { isRangeInverted, isSourceBeforeEvent } from "../../dates/partialDate"

// The one list of what is wrong with the edit in progress (claudePlans/14). The editor's red
// fields, cards and sections and the Submit button all read it, so they can't disagree.
//
// A problem: {
//   section:  "header" | "time" | "region" | "summary" | "sources"
//   sourceId: edit id of the source it belongs to (source problems only)
//   slot:     where in the section its message is shown ("title", "earliest", "latest", ...)
//   fields:   the fields to turn red ("title", "earliestYear", ...); may be empty
//   message
// }

const PARTS = ["Year", "Month", "Day"]
const LIMITS = { Month: 12, Day: 31 }

const text = (v) => (v === null || v === undefined ? "" : String(v).trim())
const isInteger = (s) => /^[+-]?\d+$/.test(s)

// Problems with one bound ("earliest" or "latest") of a date range, one per bad part.
function boundProblems(range, bound) {
  const problems = []
  const add = (part, message) => problems.push({ slot: bound, fields: [`${bound}${part}`], message })

  for (const part of PARTS) {
    const value = text(range?.[`${bound}${part}`])
    if (part === "Year") {
      if (value === "") add(part, "Missing required value: 'Year'")
      else if (isNaN(value)) add(part, `Year is not a number: '${value}'. Use negative for BC and positive for AD.`)
      else if (!isInteger(value)) add(part, `Year must be an integer (no decimal): '${value}'`)
      continue
    }
    if (value === "") continue // month and day are optional
    if (!isInteger(value)) add(part, `${part} (if defined) must be an integer (no decimal): '${value}'`)
    else if (Number(value) < 1 || Number(value) > LIMITS[part]) add(part, `${part} must be between 1 and ${LIMITS[part]}: '${value}'`)
  }
  return problems
}

export function dateRangeProblems(range) {
  const earliest = boundProblems(range, "earliest")

  // Both bounds hold the same thing: always so in "Exact date" mode, where the latest row is
  // hidden. Report each problem once, on the earliest row, but mark the field in both.
  if (PARTS.every((p) => text(range?.[`earliest${p}`]) === text(range?.[`latest${p}`]))) {
    return earliest.map((p) => ({ ...p, fields: [...p.fields, ...p.fields.map((f) => f.replace("earliest", "latest"))] }))
  }

  const problems = [...earliest, ...boundProblems(range, "latest")]
  if (problems.length === 0 && isRangeInverted(range)) {
    problems.push({ slot: "latest", fields: PARTS.map((p) => `latest${p}`), message: "Latest date cannot be earlier than earliest date" })
  }
  return problems
}

export function sourceProblems(source, eventTime) {
  const problems = []
  if (text(source?.title) === "") {
    problems.push({ slot: "title", fields: ["title"], message: "Missing required value: 'Title'" })
  }
  problems.push(...dateRangeProblems(source?.publicationTime))
  // A source can't be written before the event happened (claudePlans/10).
  if (isSourceBeforeEvent(eventTime, source?.publicationTime)) {
    problems.push({
      slot: "beforeEvent",
      fields: PARTS.map((p) => `latest${p}`),
      message: "This source's latest date is before the event's earliest date",
    })
  }
  return problems
}

export function validateEdit(event, editSources) {
  const { title, tags, summary, eventTime, primaryLoc, regionValid, eventIsCreationOfSource, isbn, noIsbnAvailable } = event
  const problems = []
  const add = (section, slot, message) => problems.push({ section, slot, fields: [slot], message })

  if (text(title) === "") add("header", "title", "Missing required value: 'Title'")
  if (!tags?.length) add("header", "tags", "Must have at least one tag")

  if (eventIsCreationOfSource) {
    if (normalizeIsbn(isbn) === "") {
      if (!noIsbnAvailable) add("type", "isbn", "Missing required value: 'ISBN'")
    }
    else if (!isValidIsbn(isbn)) add("type", "isbn", "Not a valid ISBN. Check for a typo: it has 13 digits, or 10 on older books")
  }

  problems.push(...dateRangeProblems(eventTime).map((p) => ({ ...p, section: "time" })))

  if (!primaryLoc) add("region", "primaryLoc", "Missing required value: 'Primary location'")
  else if (!Number.isFinite(primaryLoc.lat) || !Number.isFinite(primaryLoc.long)) {
    add("region", "primaryLoc", "Primary location must have valid latitude and longitude")
  }
  // Published by EditRegionMesh, which already triangulates the boundary: false when it can't
  // (clockwise, or a point dragged across an edge), so a display mesh couldn't render it.
  if (!regionValid) add("region", "region", "This region's outline is twisted or crosses itself. Move its points until the shape turns blue again.")

  if (text(summary) === "") add("summary", "summary", "Missing required value: 'Summary'")

  const sourceIds = Object.keys(editSources ?? {})
  // An event that is the creation of a source stands on its own (claudePlans/17).
  if (sourceIds.length === 0 && !eventIsCreationOfSource) add("sources", "sources", "Must have at least one source")
  for (const sourceId of sourceIds) {
    problems.push(...sourceProblems(editSources[sourceId], eventTime).map((p) => ({ ...p, section: "sources", sourceId })))
  }
  return problems
}

// Recomputed only when one of these changes (not on every frame of a pin drag).
export const selectEditProblems = createSelector(
  [
    (state) => state.editEventReducer.title,
    (state) => state.editEventReducer.tags,
    (state) => state.editEventReducer.summary,
    (state) => state.editEventReducer.eventTime,
    (state) => state.editEventReducer.primaryLoc,
    (state) => state.editEventReducer.regionValid,
    (state) => state.editEventReducer.eventIsCreationOfSource,
    (state) => state.editEventReducer.isbn,
    (state) => state.editEventReducer.noIsbnAvailable,
    (state) => state.editSources,
  ],
  (title, tags, summary, eventTime, primaryLoc, regionValid, eventIsCreationOfSource, isbn, noIsbnAvailable, editSources) =>
    validateEdit({ title, tags, summary, eventTime, primaryLoc, regionValid, eventIsCreationOfSource, isbn, noIsbnAvailable }, editSources)
)

export const hasField = (problems, field) => problems.some((p) => p.fields.includes(field))
export const messagesIn = (problems, slot) => problems.filter((p) => p.slot === slot).map((p) => p.message)
