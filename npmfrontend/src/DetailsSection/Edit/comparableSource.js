// The editor's copy of a source (stateSliceEditSources) and the snapshot it is compared with
// (eventMapper) write "nothing" differently: null in one, "" in the other (e.g. a source with
// no "where in source" loads as "" but edits as null), and numbers vs strings in dates.
// Compared raw, every such source looked edited and Submit was enabled before any change.
// Normalize both sides the same way before comparing.

const DATE_KEYS = ["earliestYear", "earliestMonth", "earliestDay", "latestYear", "latestMonth", "latestDay"]

const blankToNull = (v) => (v === null || v === undefined || v === "" ? null : String(v))

export function comparableSource(source) {
  const pt = source?.publicationTime ?? {}
  return {
    title: blankToNull(source?.title),
    isbn: blankToNull(source?.isbn),
    whereInSource: blankToNull(source?.whereInSource),
    publicationTime: Object.fromEntries(DATE_KEYS.map((k) => [k, blankToNull(pt[k])])),
    authors: (source?.authors ?? []).map((a) => blankToNull(a?.name)),
  }
}

export function sourcesDiffer(a, b) {
  return JSON.stringify(comparableSource(a)) !== JSON.stringify(comparableSource(b))
}
