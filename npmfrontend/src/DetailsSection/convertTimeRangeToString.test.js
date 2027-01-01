import { describe, it, expect } from "vitest"
import { convertTimeToGregorianYearMonthDayString as date, convertTimeRangeToGregorianYearMonthDayString as range } from "./convertTimeRangeToString"

describe("displayed dates", () => {
  it.each([
    [["-100", "7", "12"], "100/07/12 BC"],
    [[-100, 7, 12], "100/07/12 BC"],
    [["-100", "7", null], "100/07 BC"],
    [["-100", null, null], "100 BC"],
    [["603", "3", "4"], "603/03/04 AD"],
  ])("writes %j as %s", (parts, expected) => expect(date(...parts)).toBe(expected))

  it("writes both ends of a range", () =>
    expect(range("-100", "7", "12", "20", "7", "13")).toBe("between '100/07/12 BC' and '20/07/13 AD'"))
})
