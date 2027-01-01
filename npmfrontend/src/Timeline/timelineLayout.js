// Pure layout math for the timeline panel (claudePlans/13, 19). Years are decimals, so
// March 44 BC is about -43.8; negative = BC.

// Where an event starts and ends in decimal years, or null without a year. A missing month or day
// counts from the start of its period for the earliest date, and to the end for the latest.
export function eventSpan(eventTime) {
  const at = (year, month, day, fillMonth, fillDay) => {
    const y = parseInt(year), m = parseInt(month), d = parseInt(day)
    if (Number.isNaN(y)) return null
    return y + ((Number.isNaN(m) ? fillMonth : m) - 1) / 12 + ((Number.isNaN(d) ? fillDay : d) - 1) / 372
  }
  const t = eventTime ?? {}
  const start = at(t.earliestYear, t.earliestMonth, t.earliestDay, 1, 1)
  if (start === null) return null
  const end = at(t.latestYear, t.latestMonth, t.latestDay, 12, 31) ?? start
  return { start, end: Math.max(start, end) }
}

// How much of the axis the years between two neighboring dates get. Every pair of dates gets
// enough to be told apart, a few years are drawn to scale, and a long stretch grows only slowly.
const LONG_STRETCH = 12
const stretchWeight = (years) => {
  if (years < 0.06) return 0.3
  if (years < 1) return 3.4 + years
  if (years < LONG_STRETCH) return 4.5 + years
  return 16.5 + 4 * Math.log2(years / LONG_STRETCH)
}

// An empty stretch this long is marked as folded.
const FOLD_MARK_YEARS = 60

// Places years on a 0-to-1 axis, with long stretches folded. Evenly spaced years would squeeze
// Caesar's whole life into a few pixels as soon as a modern book is loaded.
// spans: [{ start, end }] -> { toUnit(year), folds: [{ unit, years }] }
export function buildTimeScale(spans) {
  const dates = [...new Set(spans.flatMap((s) => [s.start, s.end]))].sort((a, b) => a - b)
  if (dates.length < 2) return { toUnit: () => 0.5, folds: [] }

  const units = [0]
  for (let i = 1; i < dates.length; i++) units.push(units[i - 1] + stretchWeight(dates[i] - dates[i - 1]))
  const total = units.at(-1)

  const toUnit = (year) => {
    let i = 1
    while (i < dates.length - 1 && dates[i] < year) i++
    const t = (year - dates[i - 1]) / (dates[i] - dates[i - 1])
    return (units[i - 1] + t * (units[i] - units[i - 1])) / total
  }

  const folds = []
  for (let i = 1; i < dates.length; i++) {
    const from = dates[i - 1], to = dates[i]
    const empty = !spans.some((s) => s.start <= from && s.end >= to)
    if (empty && to - from > FOLD_MARK_YEARS) folds.push({ unit: (units[i - 1] + units[i]) / 2 / total, years: Math.round(to - from) })
  }
  return { toUnit, folds }
}

// The part of the axis in view, { from, to } within 0 to 1, moved and resized to stay inside it.
export const WHOLE_VIEW = { from: 0, to: 1 }
const MIN_VIEW = 0.01
export function clampView({ from, to }) {
  const size = Math.min(1, Math.max(MIN_VIEW, to - from))
  const start = Math.min(1 - size, Math.max(0, (from + to - size) / 2))
  return { from: start, to: start + size }
}
// Zooms around `center` (0 to 1 on the whole axis), which stays where it is on screen.
export function zoomView(view, factor, center) {
  const size = Math.min(1, Math.max(MIN_VIEW, (view.to - view.from) * factor))
  const from = center - ((center - view.from) / (view.to - view.from)) * size
  return clampView({ from, to: from + size })
}

const SIDE_PAD = 20       // px left free at both ends of the axis
const MIN_BLOCK = 9       // px: a one-day event is still visible and clickable
const TITLE_GAP = 5       // px between a block and its title
const TICK_SPACING = 64   // px between year labels

export const unitToX = (unit, view, width) => SIDE_PAD + ((unit - view.from) / (view.to - view.from)) * (width - 2 * SIDE_PAD)
export const xToUnit = (x, view, width) => view.from + ((x - SIDE_PAD) / (width - 2 * SIDE_PAD)) * (view.to - view.from)

// Gives every event in view a row, with its title beside its block where there is room in
// `titleRows` rows. Those rows fill from the bottom: a line leaving a block upward then only
// passes rows whose titles start further right. Events without room for a title go above them, in
// as many rows as it takes for blocks not to cover each other.
// items: [{ start, end, titleWidth, ...rest }] -> { rows, blocks: [{ ...item, x, width, row, title }] }
// with row 0 at the top, and title "right", "left" or null.
export function layoutBlocks(items, scale, view, width, titleRows) {
  const inView = items
    .map((it) => {
      const x = unitToX(scale.toUnit(it.start), view, width)
      return { ...it, x, width: Math.max(MIN_BLOCK, unitToX(scale.toUnit(it.end), view, width) - x) }
    })
    .filter((b) => b.x + b.width > 0 && b.x < width)
    .sort((a, b) => a.x - b.x)

  const titled = Array(titleRows).fill(-Infinity)
  const untitled = []
  for (const b of inView) {
    const right = b.x + b.width
    const title = TITLE_GAP + b.titleWidth
    if (right + title < width) {
      b.slot = titled.findIndex((end) => end < b.x)
      b.title = "right"
      if (b.slot >= 0) titled[b.slot] = right + title + TITLE_GAP
    } else {
      b.slot = titled.findIndex((end) => end < b.x - title)
      b.title = "left"
      if (b.slot >= 0) titled[b.slot] = right + TITLE_GAP
    }
    if (b.slot < 0) {
      b.title = null
      b.slot = untitled.findIndex((end) => end < b.x)
      if (b.slot < 0) b.slot = untitled.length
      untitled[b.slot] = right + 2
    }
  }

  const used = titled.filter((end) => end > -Infinity).length
  const rows = used + untitled.length
  const blocks = inView.map(({ slot, ...b }) => ({ ...b, row: rows - 1 - (b.title ? slot : used + slot) }))
  return { rows, blocks }
}

// Year labels, at the starts of events so that each one says something. Left to right, skipping
// those that would touch.
export function chooseTicks(blocks, width) {
  const ticks = []
  for (const b of blocks) {
    if (b.x < SIDE_PAD / 2 || b.x > width - SIDE_PAD) continue
    if (ticks.length && b.x - ticks.at(-1).x < TICK_SPACING) continue
    ticks.push({ x: b.x, year: Math.floor(b.start) })
  }
  return ticks
}

// An arc from one block to another that rises above the rows. Longer lines rise higher, and each
// kind to its own height, so that two lines between the same events can be told apart
// and clicked, also when the events are close together.
// `space` is the px above the rows.
const KIND_HEIGHT = { tag: { low: 0.2, high: 0.6 }, support: { low: 0.45, high: 0.85 }, draws: { low: 0.7, high: 1 } }
export function linkPath(a, b, kind, space) {
  const { low, high } = KIND_HEIGHT[kind]
  const height = space * Math.min(high, low + Math.abs(b.x - a.x) / 500)
  const top = space - height * 4 / 3
  return `M${a.x} ${a.y}C${a.x} ${top} ${b.x} ${top} ${b.x} ${b.y}`
}

export function formatTickYear(y) {
  return y < 0 ? `${-y} BC` : String(y)
}
