// When a draft was saved, in the reader's own time zone: only its owner ever sees it.
export function formatSavedTime(iso) {
  return new Date(iso).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })
}
