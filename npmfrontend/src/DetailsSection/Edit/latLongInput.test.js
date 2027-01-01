import { describe, it, expect } from "vitest"
import { parseDegrees, parseLatLong } from "./latLongInput"

describe("parseDegrees", () => {
  it.each([["41.89", 41.89], [" -12.5 ", -12.5], ["+3", 3], [".5", 0.5], ["7.", 7], ["\u221233.9", -33.9]])(
    "reads %j", (text, expected) => expect(parseDegrees(text)).toBe(expected))

  it.each(["", "  ", "abc", "41.89N", "1e1", "0x10", "1,5", "--1", ".", "Infinity"])(
    "rejects %j", (text) => expect(parseDegrees(text)).toBeNull())
})

describe("parseLatLong", () => {
  it("accepts the limits", () => {
    expect(parseLatLong("90", "-180")).toEqual({ lat: 90, long: -180, latError: null, longError: null })
  })

  it("reports each value separately", () => {
    expect(parseLatLong("90.01", "12")).toMatchObject({ latError: expect.any(String), longError: null })
    expect(parseLatLong("12", "180.01")).toMatchObject({ latError: null, longError: expect.any(String) })
  })
})
