import { useEffect, useMemo, useRef, useState } from "react"
import { useDispatch, useSelector } from "react-redux"
import { useLoadedEvents, formatYearRange } from "../AppState/useLoadedEvents"
import { eventStateActions } from "../AppState/stateSliceEvent"
import { mouseStateActions } from "../AppState/stateSliceMouseInfo"
import { selectedEventStateActions } from "../AppState/stateSliceSelectedEvent"
import { highlightLine, linkStateActions, selectLinkView } from "../AppState/stateSliceLinks"
import { LINK_STYLES, highlightForLink, supportLink, tagLink } from "../AppState/eventLinks"
import {
  WHOLE_VIEW, buildTimeScale, chooseTicks, clampView, eventSpan, formatTickYear, layoutBlocks, linkPath,
  unitToX, xToUnit, zoomView,
} from "./timelineLayout"

const ROW_HEIGHT = 18     // px per row of blocks
const BLOCK_HEIGHT = 12
// px above the rows, for the link lines: less on a short window, where the panels above need it.
const lineSpaceFor = (windowHeight) => Math.min(42, Math.max(20, Math.round(windowHeight * 0.05)))
const NO_LINES_SPACE = 4
const PANEL_CHROME = 70   // px of the panel that isn't rows: padding, heading, year labels
const DRAG_START = 4      // px the mouse may move and still be a click

const titleWidth = (() => {
  let context
  return (text) => {
    context ??= document.createElement("canvas").getContext("2d")
    context.font = "600 12px Inter, system-ui, sans-serif"
    return context.measureText(text).width
  }
})()

const lineName = (link, titleOf) => {
  const from = titleOf.get(link.from), to = titleOf.get(link.to)
  if (link.kind === tagLink) return `${link.tag}: ${from}, then ${to}`
  return `${to} ${link.kind === supportLink ? "is supported by" : "draws on"} ${from}`
}

// What the colors of the lines mean.
function LineLegend() {
  return (
    <ul aria-label="Line colors" data-testid="timeline-legend" className="m-0 mr-2 flex list-none gap-3.5 whitespace-nowrap p-0 text-ink-muted">
      {Object.entries(LINK_STYLES).map(([kind, { label, color, dash }]) => (
        <li key={kind} className="flex items-center gap-1.5">
          <svg aria-hidden="true" width="23" height="4">
            <path d="M0 2H23" stroke={color} strokeWidth="2.5" strokeDasharray={dash?.join(" ")} />
          </svg>
          {label}
        </li>
      ))}
    </ul>
  )
}

// The width of an element, and the height of the window, kept up to date.
function useSizes() {
  const ref = useRef(null)
  const [sizes, setSizes] = useState({ width: 0, windowHeight: window.innerHeight })
  useEffect(() => {
    const measure = () => setSizes({ width: ref.current?.clientWidth ?? 0, windowHeight: window.innerHeight })
    const observer = new ResizeObserver(measure)
    observer.observe(ref.current)
    window.addEventListener("resize", measure)
    return () => {
      observer.disconnect()
      window.removeEventListener("resize", measure)
    }
  }, [])
  return { ref, ...sizes }
}

// The loaded events on a time axis: a block per event in its search color, its title where there
// is room, and the link lines between them (claudePlans/13, 19). The wheel zooms and dragging
// moves along the axis. The panel grows with its rows up to a quarter of the screen (App.jsx),
// then scrolls.
export function Timeline() {
  const loadedEvents = useLoadedEvents()
  const selectedEventId = useSelector((state) => state.eventReducer.selectedEvent?.eventId)
  const editing = useSelector((state) => state.editEventReducer.editModeOn || state.editEventReducer.newEventAwaitingPlacement)
  const { links, hasLinks, litLinkIds, litEventIds, anyLit } = useSelector(selectLinkView)
  const reduxDispatch = useDispatch()
  const { ref: panelRef, width, windowHeight } = useSizes()
  const axisRef = useRef(null)
  const [view, setView] = useState(WHOLE_VIEW)
  const dragRef = useRef(null)
  const lineSpace = hasLinks ? lineSpaceFor(windowHeight) : NO_LINES_SPACE

  const dated = useMemo(() => (loadedEvents ?? []).flatMap(({ event, color }) => {
    const span = eventSpan(event.eventTime)
    return span ? [{ event, color, ...span, titleWidth: titleWidth(event.title) }] : []
  }), [loadedEvents])
  const scale = useMemo(() => buildTimeScale(dated), [dated])
  const titleOf = useMemo(() => new Map(dated.map((d) => [d.event.eventId, d.event.title])), [dated])

  // Other events came in: show all of them. An edited event keeps the view.
  const loadedIds = dated.map((d) => d.event.eventId).sort().join()
  useEffect(() => setView(WHOLE_VIEW), [loadedIds])

  const layout = useMemo(() => {
    if (!width || dated.length === 0) return null
    const titleRows = Math.max(2, Math.floor((windowHeight * 0.25 - PANEL_CHROME - lineSpace) / ROW_HEIGHT))
    const layOut = (v) => {
      const all = layoutBlocks(dated, scale, v, width, titleRows)
      // Too many rows to see at once: give up a row of titles for the events that don't fit.
      return all.rows > titleRows ? layoutBlocks(dated, scale, v, width, titleRows - 1) : all
    }
    const inView = layOut(view)
    // As tall as with everything in view, or zooming would resize the panel and move the globe.
    const spareRows = view === WHOLE_VIEW ? 0 : Math.max(0, layOut(WHOLE_VIEW).rows - inView.rows)
    const rows = inView.rows + spareRows
    const blocks = inView.blocks.map((b) => ({ ...b, row: b.row + spareRows }))
    return {
      blocks,
      height: lineSpace + rows * ROW_HEIGHT,
      ticks: chooseTicks(blocks, width),
      folds: scale.folds.map((f) => ({ ...f, x: unitToX(f.unit, view, width) })).filter((f) => f.x > 0 && f.x < width),
      // Lines go to the middle of a block, or near its start if it is long. An event that is out
      // of view still holds its end of the line, beyond the edge.
      anchors: new Map(dated.map((d) => [d.event.eventId, { x: Math.min(width + 80, Math.max(-80, unitToX(scale.toUnit(d.start), view, width))), y: lineSpace, outside: true }])
        .concat(blocks.map((b) => [b.event.eventId, { x: b.x + Math.min(b.width, 40) / 2, y: lineSpace + b.row * ROW_HEIGHT + 1 }]))),
    }
  }, [dated, scale, view, width, windowHeight, lineSpace])

  const lines = useMemo(() => {
    if (!layout) return []
    return links.flatMap((link) => {
      const a = layout.anchors.get(link.from), b = layout.anchors.get(link.to)
      if (!a || !b || (a.outside && b.outside && Math.sign(a.x) === Math.sign(b.x))) return []
      return [{ link, lit: litLinkIds.has(link.id), path: linkPath(a, b, link.kind, lineSpace) }]
    }).sort((a, b) => a.lit - b.lit) // lit ones on top
  }, [layout, links, litLinkIds, lineSpace])

  // Bring an event selected elsewhere into view.
  useEffect(() => {
    const item = dated.find((d) => d.event.eventId === selectedEventId)
    if (!item) return
    const unit = scale.toUnit(item.start)
    setView((v) => {
      if (unit >= v.from && unit <= v.to) return v
      const half = (v.to - v.from) / 2
      return clampView({ from: unit - half, to: unit + half })
    })
  }, [selectedEventId, dated, scale])

  // Not onWheel: React's wheel listener is passive, so it can't stop the page from zooming.
  const hasLayout = layout !== null
  useEffect(() => {
    const axis = axisRef.current
    if (!axis) return
    const onWheel = (e) => {
      e.preventDefault()
      const x = e.clientX - axis.getBoundingClientRect().left
      const delta = Math.max(-120, Math.min(120, e.deltaMode === 1 ? e.deltaY * 40 : e.deltaY))
      setView((v) => zoomView(v, Math.exp(delta * 0.0025), xToUnit(x, v, axis.clientWidth)))
    }
    axis.addEventListener("wheel", onWheel, { passive: false })
    return () => axis.removeEventListener("wheel", onWheel)
  }, [hasLayout])

  const onPointerDown = (e) => {
    if (e.button === 0) dragRef.current = { x: e.clientX, view, moved: false }
  }
  const onPointerMove = (e) => {
    const drag = dragRef.current
    if (!drag || e.buttons === 0) return
    const dx = e.clientX - drag.x
    if (!drag.moved && Math.abs(dx) < DRAG_START) return
    if (!drag.moved) {
      drag.moved = true
      e.currentTarget.setPointerCapture(e.pointerId)
    }
    const shift = xToUnit(0, drag.view, width) - xToUnit(dx, drag.view, width)
    setView(clampView({ from: drag.view.from + shift, to: drag.view.to + shift }))
  }
  // The click that ends a drag isn't a click on whatever is under the mouse.
  const onClickCapture = (e) => {
    if (dragRef.current?.moved) e.stopPropagation()
    dragRef.current = null
  }

  // Same path as a click on the globe: SearchSectionMain owns selection (edit-mode guard,
  // deselect on second click, sphere-point conversion).
  const onEventClicked = (e, eventId) => {
    e.stopPropagation()
    reduxDispatch(mouseStateActions.setPendingGlobeEventSelection({ eventId, centerView: true }))
  }
  const onLineClicked = (e, link) => {
    e.stopPropagation()
    reduxDispatch(highlightLine(highlightForLink(link)))
  }
  // Empty space clears everything, like on the globe. Never the event being edited.
  const onEmptyClicked = () => {
    reduxDispatch(linkStateActions.clearHighlight())
    if (editing || !selectedEventId) return
    reduxDispatch(eventStateActions.setSelectedEvent(null))
    reduxDispatch(selectedEventStateActions.clear())
  }

  const zoomButton = (factor) => () => {
    const selected = dated.find((d) => d.event.eventId === selectedEventId)
    setView((v) => zoomView(v, factor, selected ? scale.toUnit(selected.start) : (v.from + v.to) / 2))
  }
  const litUnits = dated.filter((d) => litEventIds.has(d.event.eventId)).flatMap((d) => [scale.toUnit(d.start), scale.toUnit(d.end)])
  const onFit = () => {
    const from = Math.min(...litUnits), to = Math.max(...litUnits), margin = (to - from) * 0.05
    setView(clampView({ from: Math.max(0, from - margin), to: Math.min(1, to + margin * 3) })) // titles go right
  }

  const undated = (loadedEvents?.length ?? 0) - dated.length
  const untitled = layout?.blocks.filter((b) => !b.title).length ?? 0
  const zoomed = view.to - view.from < 1
  const toolClass = "rounded-md bg-white/[0.06] px-2 py-0.5 text-ink transition-colors hover:bg-white/15 disabled:opacity-40"

  return (
    <div ref={panelRef} className="flex h-full min-h-0 flex-col gap-1.5 text-left">
      <div className="flex flex-wrap items-center gap-1.5 text-xs">
        <span className="section-label">Timeline</span>
        {layout && (
          <>
            <span className="ml-1.5 flex-auto whitespace-nowrap text-ink-faint" data-testid="timeline-summary">
              {zoomed ? `${layout.blocks.length} of ${dated.length} events in view` : `${dated.length} events`}
              {untitled > 0 ? ` · ${untitled} without room for a title` : ""}
              {undated > 0 ? ` · ${undated} without a date` : ""}
            </span>
            {hasLinks && <LineLegend />}
            <button type="button" className={toolClass} disabled={litUnits.length === 0} onClick={onFit}>Fit to highlighted</button>
            <button type="button" className={toolClass} disabled={!zoomed} onClick={() => setView(WHOLE_VIEW)}>Show all</button>
            <button type="button" className={toolClass} aria-label="Zoom timeline in" onClick={zoomButton(0.6)}>+</button>
            <button type="button" className={toolClass} aria-label="Zoom timeline out" disabled={!zoomed} onClick={zoomButton(1 / 0.6)}>−</button>
          </>
        )}
      </div>

      {dated.length === 0 && (
        <span className="pb-1 text-xs text-ink-faint">Search to see events on the timeline.</span>
      )}

      {layout && (
        // A stray click on empty space only clears the selection; events and tags are buttons.
        <div ref={axisRef} data-testid="timeline-axis" className="flex min-h-0 flex-1 cursor-grab touch-pan-y flex-col active:cursor-grabbing"
          onPointerDown={onPointerDown} onPointerMove={onPointerMove} onClickCapture={onClickCapture} onClick={onEmptyClicked}>
          <div className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden">
            <div className="relative" style={{ height: layout.height }}>
              <svg className="absolute inset-0 size-full overflow-hidden">
                {layout.ticks.map((t) => (
                  <path key={t.x} d={`M${t.x} ${lineSpace - 4}V${layout.height}`} className="stroke-white/10" />
                ))}
                {lines.map(({ link, lit, path }) => {
                  const { color, dash } = LINK_STYLES[link.kind]
                  return (
                    <g key={link.id} data-testid="timeline-link" data-kind={link.kind} data-lit={lit} className="cursor-pointer" onClick={(e) => onLineClicked(e, link)}>
                      <title>{lineName(link, titleOf)}</title>
                      {lit && <path d={path} fill="none" stroke={color} strokeOpacity={0.2} strokeWidth={6} />}
                      <path d={path} fill="none" stroke={color} strokeDasharray={dash?.join(" ")}
                        strokeWidth={lit ? 2 : 1.1} strokeOpacity={lit ? 1 : anyLit ? 0.16 : 0.38} />
                      <path d={path} fill="none" stroke="transparent" strokeWidth={9} pointerEvents="stroke" />
                    </g>
                  )
                })}
              </svg>
              {layout.blocks.map((b) => {
                const id = b.event.eventId
                const selected = id === selectedEventId
                const lit = litEventIds.has(id)
                const label = `${b.event.title}, ${formatYearRange(b.event.eventTime)}`
                const top = lineSpace + b.row * ROW_HEIGHT
                const opacity = anyLit && !lit ? 0.5 : 1
                return (
                  <div key={id}>
                    <button
                      type="button"
                      data-testid="timeline-block"
                      data-row={b.row}
                      data-lit={lit}
                      aria-label={label}
                      aria-current={selected ? "true" : undefined}
                      title={label}
                      className="absolute rounded transition-[filter] hover:brightness-125"
                      style={{
                        left: b.x, width: b.width, top, height: BLOCK_HEIGHT,
                        background: b.color, opacity,
                        boxShadow: selected ? "0 0 0 2px #ffffff" : lit ? "0 0 0 1px #ffffff" : "none",
                      }}
                      onClick={(e) => onEventClicked(e, id)}
                    />
                    {b.title && (
                      // The block is the button; its title is a bigger target for the same click.
                      <span aria-hidden="true" data-testid="timeline-title" onClick={(e) => onEventClicked(e, id)}
                        className={`timeline-title absolute cursor-pointer whitespace-nowrap text-xs leading-[12px] ${lit ? "font-semibold" : ""}`}
                        style={{ top, opacity, ...(b.title === "right" ? { left: b.x + b.width + 5 } : { right: width - b.x + 5 }) }}>
                        {b.event.title}
                      </span>
                    )}
                  </div>
                )
              })}
            </div>
          </div>
          {/* Year labels stay put below the (possibly scrolling) rows. */}
          <div aria-hidden="true" className="relative h-4 flex-none overflow-hidden text-[11px] tabular-nums text-ink-faint">
            {layout.ticks.map((t) => (
              <span key={t.x} className="absolute -translate-x-1/2 whitespace-nowrap" style={{ left: t.x }}>{formatTickYear(t.year)}</span>
            ))}
            {layout.folds.filter((f) => layout.ticks.every((t) => Math.abs(t.x - f.x) > 24)).map((f) => (
              <span key={f.unit} data-testid="timeline-fold" title={`${f.years} years with no loaded events, folded`} className="absolute -translate-x-1/2" style={{ left: f.x }}>{"//"}</span>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
