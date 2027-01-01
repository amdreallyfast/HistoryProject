import { describe, expect, it } from "vitest"
import {
  WHOLE_VIEW, buildTimeScale, chooseTicks, clampView, eventSpan, formatTickYear, layoutBlocks, linkPath, unitToX, xToUnit, zoomView,
} from "./timelineLayout"

describe("eventSpan", () => {
  it("fills missing months from the start and to the end of the year", () => {
    const { start, end } = eventSpan({ earliestYear: "-44", latestYear: "-44" })
    expect(start).toBe(-44)
    expect(end).toBeGreaterThan(-43.01)
    expect(end).toBeLessThan(-43)
  })
  it("places BC months later in the year further right", () => {
    const at = (m) => eventSpan({ earliestYear: "-44", earliestMonth: m, latestYear: "-44", latestMonth: m }).start
    expect(at("3")).toBeGreaterThan(at("2"))
  })
  it("takes the earliest date alone as a point, and nothing without a year", () => {
    expect(eventSpan({ earliestYear: "603", latestYear: "" })).toEqual({ start: 603, end: 603 })
    expect(eventSpan({ earliestYear: "" })).toBeNull()
    expect(eventSpan(undefined)).toBeNull()
  })
})

describe("buildTimeScale", () => {
  const point = (y) => ({ start: y, end: y })
  it("keeps the order of dates, from 0 to 1", () => {
    const { toUnit } = buildTimeScale([-100, -44, -43.9, 431, 2006].map(point))
    const units = [-100, -44, -43.9, 0, 431, 1000, 2006].map(toUnit)
    expect(units[0]).toBe(0)
    expect(units.at(-1)).toBe(1)
    expect([...units].sort((a, b) => a - b)).toEqual(units)
  })
  it("leaves room for a life when a modern book is loaded", () => {
    const { toUnit } = buildTimeScale([-100, -75, -59, -44, 2006].map(point))
    expect(toUnit(-44)).toBeGreaterThan(0.5) // evenly spaced it would be 0.03
  })
  it("marks long empty stretches, but not one that an event covers", () => {
    expect(buildTimeScale([100, 110, 500].map(point)).folds).toMatchObject([{ years: 390 }])
    expect(buildTimeScale([{ start: 100, end: 500 }]).folds).toEqual([])
  })
  it("centers a single date", () => {
    expect(buildTimeScale([point(1762)]).toUnit(1762)).toBe(0.5)
  })
})

describe("the view", () => {
  it("stays within the axis and above the smallest size", () => {
    expect(clampView({ from: -0.2, to: 0.3 })).toEqual({ from: 0, to: 0.5 })
    const tiny = clampView({ from: 0.5, to: 0.5 })
    expect(tiny.to - tiny.from).toBeCloseTo(0.01)
  })
  it("zooms around the point under the mouse", () => {
    const unit = xToUnit(300, WHOLE_VIEW, 1000)
    const zoomed = zoomView(WHOLE_VIEW, 0.5, unit)
    expect(unitToX(unit, zoomed, 1000)).toBeCloseTo(300)
    expect(zoomView(zoomed, 100, unit)).toEqual(WHOLE_VIEW)
  })
})

describe("layoutBlocks", () => {
  const scale = { toUnit: (y) => y / 1000 }
  const item = (id, start, end = start, titleWidth = 100) => ({ id, start, end, titleWidth })
  const lay = (items, rows = 3, view = WHOLE_VIEW) => layoutBlocks(items, scale, view, 1040, rows) // 1 px per year
  const byId = (r) => Object.fromEntries(r.blocks.map((b) => [b.id, b]))

  it("gives events whose titles fit one row", () => {
    const r = lay([item("a", 0), item("b", 300), item("c", 600)])
    expect(r.rows).toBe(1)
    expect(r.blocks.every((b) => b.row === 0 && b.title === "right")).toBe(true)
  })
  it("puts later neighbors above earlier ones, so lines going up miss the titles", () => {
    const b = byId(lay([item("a", 0), item("b", 30), item("c", 60)]))
    expect([b.a.row, b.b.row, b.c.row]).toEqual([2, 1, 0])
  })
  it("drops the title when there is no room, and never covers a block", () => {
    const r = lay(Array.from({ length: 8 }, (_, i) => item(i, 100 + i * 3)), 2)
    expect(r.blocks.filter((b) => b.title)).toHaveLength(2)
    for (const a of r.blocks) for (const b of r.blocks) {
      if (a !== b && a.row === b.row) expect(a.x + a.width <= b.x || b.x + b.width <= a.x).toBe(true)
    }
  })
  it("writes a title to the left near the right edge", () => {
    expect(byId(lay([item("a", 990)])).a.title).toBe("left")
  })
  it("leaves out events outside the view", () => {
    expect(lay([item("a", 100), item("b", 900)], 3, { from: 0, to: 0.5 }).blocks.map((b) => b.id)).toEqual(["a"])
  })
})

describe("year labels", () => {
  it("skips labels that would touch", () => {
    expect(chooseTicks([{ x: 50, start: -99.5 }, { x: 80, start: -90 }, { x: 200, start: 12.3 }], 1000))
      .toEqual([{ x: 50, year: -100 }, { x: 200, year: 12 }])
  })
  it("writes BC for negative years", () => {
    expect(formatTickYear(-50)).toBe("50 BC")
    expect(formatTickYear(1700)).toBe("1700")
  })
})

describe("linkPath", () => {
  it("keeps the kinds of line apart between events that are close together", () => {
    const top = (kind) => Number(linkPath({ x: 0, y: 60 }, { x: 10, y: 60 }, kind, 40).match(/C0 (\S+)/)[1])
    expect(top("tag") - top("support")).toBeGreaterThan(9)
    expect(top("support") - top("draws")).toBeGreaterThan(9)
  })
})
