import { useMemo } from "react"
import { useDispatch, useSelector } from "react-redux"
import { useLoadedEvents, formatYearRange } from "../AppState/useLoadedEvents"
import { mouseStateActions } from "../AppState/stateSliceMouseInfo"
import { chooseTicks, packTimelineRows, formatTickYear } from "./timelineLayout"

const ROW_HEIGHT = 18   // px per row of blocks
const BLOCK_HEIGHT = 12
const TOP_PAD = 4

// The loaded events on a time axis (claudePlans/13): one block per event in its search color,
// from its earliest to its latest year. Events that overlap in time go in separate rows; the
// panel grows with its rows up to a quarter of the screen (App.jsx), then scrolls. Gridlines
// run the full height so the blocks line up with the years.
export function Timeline() {
  const loadedEvents = useLoadedEvents()
  const selectedEventId = useSelector((state) => state.eventReducer.selectedEvent?.eventId)
  const reduxDispatch = useDispatch()

  const layout = useMemo(() => {
    const dated = (loadedEvents ?? [])
      .map(({ event, color }) => {
        const start = parseInt(event.eventTime?.earliestYear)
        const latest = parseInt(event.eventTime?.latestYear)
        return { event, color, start, end: Number.isNaN(latest) ? start : latest }
      })
      .filter((it) => !Number.isNaN(it.start))
    if (dated.length === 0) return null

    const { start, end, ticks } = chooseTicks(
      Math.min(...dated.map((d) => d.start)),
      Math.max(...dated.map((d) => d.end)))
    const span = end - start
    const pct = (y) => `${((y - start) / span) * 100}%`
    // Shortest drawn block: 0.6% of the span, so a one-day event is still visible and clickable.
    const packed = packTimelineRows(dated, span * 0.006, span * 0.003)
    return {
      rows: packed.rows,
      ticks: ticks.map((y) => ({ y, left: pct(y) })),
      blocks: packed.items.map((it) => ({
        ...it,
        left: pct(it.start),
        width: `${((it.drawEnd - it.start) / span) * 100}%`,
        top: TOP_PAD + it.row * ROW_HEIGHT,
      })),
      undated: (loadedEvents?.length ?? 0) - dated.length,
    }
  }, [loadedEvents])

  // Same path as a click on the globe: SearchSectionMain owns selection (edit-mode guard,
  // deselect on second click, sphere-point conversion).
  const onBlockClicked = (eventId) => {
    reduxDispatch(mouseStateActions.setPendingGlobeEventSelection(eventId))
  }

  return (
    <div className="flex h-full min-h-0 flex-col gap-1.5 text-left">
      <div className="flex justify-between text-xs">
        <span className="section-label">Timeline</span>
        {layout && (
          <span className="text-ink-faint" data-testid="timeline-summary">
            {layout.blocks.length} events{layout.rows > 1 ? ` · ${layout.rows} rows where they overlap` : ""}
            {layout.undated > 0 ? ` · ${layout.undated} without a date` : ""}
          </span>
        )}
      </div>

      {!layout && (
        <span className="pb-1 text-xs text-ink-faint">Search to see events on the timeline.</span>
      )}

      {layout && (
        <>
          <div className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden">
            <div className="relative" style={{ height: TOP_PAD * 2 + layout.rows * ROW_HEIGHT }}>
              {layout.ticks.map((t) => (
                <div key={t.y} aria-hidden="true" className="absolute inset-y-0 w-px bg-white/15" style={{ left: t.left }} />
              ))}
              {layout.blocks.map((b) => {
                const selected = b.event.eventId === selectedEventId
                const label = `${b.event.title}, ${formatYearRange(b.event.eventTime)}`
                return (
                  <button
                    key={b.event.eventId}
                    type="button"
                    data-testid="timeline-block"
                    data-row={b.row}
                    aria-label={label}
                    aria-current={selected ? "true" : undefined}
                    title={label}
                    className="absolute rounded transition-[filter] hover:brightness-125"
                    style={{
                      left: b.left, width: b.width, top: b.top, height: BLOCK_HEIGHT,
                      background: b.color,
                      boxShadow: selected ? "0 0 0 2px #ffffff" : "none",
                    }}
                    onClick={() => onBlockClicked(b.event.eventId)}
                  />
                )
              })}
            </div>
          </div>
          {/* Year labels stay put below the (possibly scrolling) rows. */}
          <div aria-hidden="true" className="relative h-4 text-[11px] tabular-nums text-ink-faint">
            {layout.ticks.map((t, i) => (
              <span key={t.y} className="absolute -translate-x-1/2 whitespace-nowrap"
                style={{ left: t.left, transform: i === 0 ? "none" : i === layout.ticks.length - 1 ? "translateX(-100%)" : undefined }}>
                {formatTickYear(t.y)}
              </span>
            ))}
          </div>
        </>
      )}
    </div>
  )
}
