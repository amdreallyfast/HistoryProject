import { describe, expect, it } from "vitest"
import { chooseTicks, packTimelineRows, formatTickYear } from "./timelineLayout"

describe("chooseTicks", () => {
  it("uses centuries for a 1400-1950 spread", () => {
    const t = chooseTicks(1410, 1945)
    expect(t.step).toBe(100)
    expect(t.start).toBe(1400)
    expect(t.end).toBe(2000)
    expect(t.ticks).toEqual([1400, 1500, 1600, 1700, 1800, 1900, 2000])
  })
  it("uses smaller steps for a short spread", () => {
    const t = chooseTicks(1801, 1849)
    expect(t.step).toBe(10)
    expect(t.ticks[0]).toBeLessThanOrEqual(1801)
    expect(t.ticks.at(-1)).toBeGreaterThanOrEqual(1849)
  })
  it("pads a single year into a visible span", () => {
    const t = chooseTicks(1762, 1762)
    expect(t.start).toBeLessThan(1762)
    expect(t.end).toBeGreaterThan(1762)
  })
  it("handles BC years", () => {
    const t = chooseTicks(-500, 100)
    expect(t.start).toBeLessThanOrEqual(-500)
    expect(t.end).toBeGreaterThanOrEqual(100)
    expect(t.ticks).toContain(0)
  })
  it("never gives more than about 10 lines", () => {
    for (const [a, b] of [[0, 7], [0, 33], [1000, 1997], [-3000, 2000]]) {
      const n = chooseTicks(a, b).ticks.length
      expect(n).toBeGreaterThanOrEqual(3)
      expect(n).toBeLessThanOrEqual(12)
    }
  })
})

describe("packTimelineRows", () => {
  it("puts non-overlapping items in one row", () => {
    const r = packTimelineRows([{ start: 1400, end: 1450 }, { start: 1500, end: 1550 }])
    expect(r.rows).toBe(1)
    expect(r.items.map((i) => i.row)).toEqual([0, 0])
  })
  it("stacks overlapping items", () => {
    const r = packTimelineRows([
      { id: "a", start: 1702, end: 1740 },
      { id: "b", start: 1720, end: 1780 },
      { id: "c", start: 1762, end: 1762 },
      { id: "d", start: 1750, end: 1770 },
    ], 6, 2)
    expect(r.rows).toBe(3)
    const row = Object.fromEntries(r.items.map((i) => [i.id, i.row]))
    expect(row.a).toBe(0)
    expect(row.b).toBe(1)
    expect(row.d).toBe(0) // a ended 1740, d starts 1750
    expect(row.c).toBe(2) // overlaps b and d
  })
  it("gives short events a minimum drawn length", () => {
    const r = packTimelineRows([{ start: 1762, end: 1762 }], 6)
    expect(r.items[0].drawEnd).toBe(1768)
  })
  it("keeps the input order in the output", () => {
    const r = packTimelineRows([{ id: 2, start: 1900, end: 1910 }, { id: 1, start: 1800, end: 1810 }])
    expect(r.items.map((i) => i.id)).toEqual([2, 1])
  })
})

describe("formatTickYear", () => {
  it("writes BC for negative years", () => {
    expect(formatTickYear(-50)).toBe("50 BC")
    expect(formatTickYear(1700)).toBe("1700")
  })
})
