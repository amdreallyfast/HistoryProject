// Pure layout math for the timeline panel (claudePlans/13). Years are integers; negative = BC.

// Gridline spacing and the visible span for events between minYear and maxYear: a "nice" step
// (1, 2 or 5 times a power of ten) giving roughly 5 to 10 lines, with the span snapped to it.
export function chooseTicks(minYear, maxYear) {
  let lo = Math.min(minYear, maxYear)
  let hi = Math.max(minYear, maxYear)
  if (hi - lo < 10) { lo -= 5; hi += 5 }
  const rough = (hi - lo) / 8
  const mag = Math.pow(10, Math.floor(Math.log10(rough)))
  const step = Math.max(1, [1, 2, 5, 10].map((m) => m * mag).find((s) => s >= rough))
  const start = Math.floor(lo / step) * step
  let end = Math.ceil(hi / step) * step
  if (end === start) end = start + step
  const ticks = []
  for (let y = start; y <= end; y += step) ticks.push(y)
  return { start, end, step, ticks }
}

// Assigns each item a row so that items in one row don't overlap in time: first-fit in order
// of start year. `minSpan` is the shortest drawn length in years (a one-day event still needs
// a visible block), and `gap` keeps neighbouring blocks in a row visibly apart.
// items: [{ start, end, ...rest }] -> { rows, items: [{ ...item, drawEnd, row }] } (same order).
export function packTimelineRows(items, minSpan = 0, gap = 0) {
  const rowEnds = []
  const placed = new Map()
  const byStart = items.map((it, i) => ({ it, i })).sort((a, b) => a.it.start - b.it.start || a.i - b.i)
  for (const { it, i } of byStart) {
    const drawEnd = Math.max(it.end ?? it.start, it.start + minSpan)
    let row = rowEnds.findIndex((end) => end + gap <= it.start)
    if (row === -1) { row = rowEnds.length; rowEnds.push(drawEnd) } else { rowEnds[row] = drawEnd }
    placed.set(i, { ...it, drawEnd, row })
  }
  return { rows: rowEnds.length, items: items.map((_, i) => placed.get(i)) }
}

export function formatTickYear(y) {
  return y < 0 ? `${-y} BC` : String(y)
}
