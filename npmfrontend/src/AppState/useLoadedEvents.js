import { useMemo } from "react"
import { useSelector } from "react-redux"
import { getLatestRevisions } from "./getLatestRevisions"
import { sortEventsByTitle } from "./sortEventsByTitle"

// One color per loaded event, shared by its search row and its timeline block (claudePlans/13).
// Ten hues of similar lightness, readable on the dark glass; past ten they repeat.
export const EVENT_COLORS = [
  "#6cb8ff", "#f2b766", "#8fd6b4", "#c7a6ff", "#ff8a8a",
  "#e6d36a", "#5fd0e0", "#f59ac6", "#a3c26b", "#b0a3ff",
]

export function eventColor(index) {
  return EVENT_COLORS[index % EVENT_COLORS.length]
}

// The loaded events as the search list shows them: latest revision of each, sorted by title
// (so order doesn't depend on edit history), each with its color. null before any search.
export function useLoadedEvents() {
  const allEvents = useSelector((state) => state.eventReducer.allEvents)
  return useMemo(() => {
    if (!allEvents) return null
    return sortEventsByTitle(getLatestRevisions(allEvents)).map((event, i) => ({ event, color: eventColor(i) }))
  }, [allEvents])
}

// "1762", "100–200", "50 BC", "50 BC–20" for a year or a year range ("" if unknown).
export function formatYearRange(eventTime) {
  const fmt = (y) => (y < 0 ? `${-y} BC` : String(y))
  const a = parseInt(eventTime?.earliestYear)
  const b = parseInt(eventTime?.latestYear)
  if (Number.isNaN(a)) return ""
  if (Number.isNaN(b) || a === b) return fmt(a)
  return `${fmt(a)}–${fmt(b)}`
}
