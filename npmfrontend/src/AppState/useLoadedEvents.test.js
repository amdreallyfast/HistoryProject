import { describe, expect, it } from "vitest"
import { EVENT_COLORS, eventColor, formatYearRange } from "./useLoadedEvents"

describe("eventColor", () => {
  it("gives ten distinct colors, then repeats", () => {
    expect(new Set(EVENT_COLORS).size).toBe(10)
    expect(eventColor(0)).toBe(EVENT_COLORS[0])
    expect(eventColor(10)).toBe(EVENT_COLORS[0])
  })
})

describe("formatYearRange", () => {
  it("formats a single year and a range", () => {
    expect(formatYearRange({ earliestYear: "1762", latestYear: "1762" })).toBe("1762")
    expect(formatYearRange({ earliestYear: "100", latestYear: "200" })).toBe("100–200")
  })
  it("writes BC years", () => {
    expect(formatYearRange({ earliestYear: "-50", latestYear: "-50" })).toBe("50 BC")
    expect(formatYearRange({ earliestYear: "-50", latestYear: "20" })).toBe("50 BC–20")
  })
  it("handles a missing latest year or no time", () => {
    expect(formatYearRange({ earliestYear: "603", latestYear: "" })).toBe("603")
    expect(formatYearRange(undefined)).toBe("")
  })
})
