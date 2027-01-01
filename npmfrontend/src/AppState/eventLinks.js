import { earliestKey, latestKey } from "../dates/partialDate"
import { drawsOn, linkOf } from "../DetailsSection/citationLinks"

// The link lines between loaded events (claudePlans/19): which events are joined, and which
// lines light up together. Pure, so the globe and the timeline draw the same lines.

export const tagLink = "tag"
export const supportLink = "support"
export const drawsLink = "draws"

// Dashes tell "draws on" apart without relying on color.
export const LINK_STYLES = {
  [tagLink]: { label: "Tag", color: "#eef2fb", dash: null },
  [supportLink]: { label: "Supported by", color: "#6cb8ff", dash: null },
  [drawsLink]: { label: "Draws on", color: "#f2a65a", dash: [5, 4] },
}

export const sourceLinkId = (kind, sourceEventId, eventId) => `${kind} ${sourceEventId} ${eventId}`

// Every source carries this tag, so a line for it would join them all.
const SOURCE_TAG = "source"

// Time order, for a tag's line. Events with the same dates are ordered by title, then id, so a
// line never jumps between loads.
const byTime = (a, b) => a.start - b.start || a.end - b.end || a.event.title.localeCompare(b.event.title) || (a.event.eventId < b.event.eventId ? -1 : 1)

// The dated events with `tag`, in time order.
export function eventsOnTagLine(events, tag, { writingsOnTagLines = true } = {}) {
  return events
    .filter((e) => e.tags?.includes(tag) && (writingsOnTagLines || !e.eventIsCreationOfSource))
    .map((event) => {
      const t = event.eventTime
      const start = earliestKey(t?.earliestYear, t?.earliestMonth, t?.earliestDay)
      return { event, start, end: latestKey(t?.latestYear, t?.latestMonth, t?.latestDay) ?? start }
    })
    .filter((it) => it.start !== null)
    .sort(byTime)
    .map((it) => it.event)
}

// Every line between the loaded events: { id, kind, tag?, from, to, quiet }. `from` and `to` are
// event ids: earlier to later on a tag's line, source to the event that relies on it otherwise.
// A `quiet` line is drawn only while it is highlighted: a tag that is on more than half of the
// loaded events (or on every source) joins nearly everything and says little.
export function buildLinks(events, options) {
  const links = []

  const counts = new Map()
  events.forEach((e) => new Set(e.tags).forEach((t) => counts.set(t, (counts.get(t) ?? 0) + 1)))
  for (const [tag, count] of counts) {
    if (count < 2) continue
    const quiet = tag === SOURCE_TAG || count > events.length / 2
    const line = eventsOnTagLine(events, tag, options)
    for (let i = 1; i < line.length; i++) {
      const from = line[i - 1].eventId, to = line[i].eventId
      links.push({ id: `${tagLink} ${tag} ${from} ${to}`, kind: tagLink, tag, from, to, quiet })
    }
  }

  const loaded = new Set(events.map((e) => e.eventId))
  for (const e of events) {
    for (const c of e.citations ?? []) {
      if (!loaded.has(c.sourceEventId) || c.sourceEventId === e.eventId) continue
      const kind = linkOf(c, e.eventIsCreationOfSource) === drawsOn ? drawsLink : supportLink
      links.push({ id: sourceLinkId(kind, c.sourceEventId, e.eventId), kind, from: c.sourceEventId, to: e.eventId, quiet: false })
    }
  }
  return links
}

// What selecting `link` highlights: the tag's whole line, everything behind a claim, or
// everything a work draws on.
export function highlightForLink(link) {
  if (link.kind === tagLink) return { kind: tagLink, tag: link.tag }
  return { kind: link.kind, eventId: link.to }
}

// The lines that `highlight` lights up.
export function highlightedLinks(links, highlight) {
  if (!highlight) return []
  if (highlight.kind === tagLink) return links.filter((l) => l.kind === tagLink && l.tag === highlight.tag)
  if (highlight.kind === drawsLink) return links.filter((l) => l.kind === drawsLink && l.to === highlight.eventId)
  // Support: also the sources behind the sources.
  const support = links.filter((l) => l.kind === supportLink)
  const reached = new Set([highlight.eventId])
  for (const id of reached) support.forEach((l) => { if (l.to === id) reached.add(l.from) })
  return support.filter((l) => reached.has(l.to))
}

// The ids of the events that a highlight covers. A tag covers its events even when only one is
// loaded and there is no line.
export function highlightedEventIds(events, links, highlight, options) {
  if (!highlight) return []
  if (highlight.kind === tagLink) return eventsOnTagLine(events, highlight.tag, options).map((e) => e.eventId)
  return [...new Set([highlight.eventId, ...highlightedLinks(links, highlight).flatMap((l) => [l.from, l.to])])]
}
