import { describe, it, expect } from "vitest"
import { twoDigits } from "./twoDigits"

describe("twoDigits", () => {
  it.each([[3, "03"], ["3", "03"], ["0003", "03"], ["03", "03"], [" 5 ", "05"], ["12", "12"], ["0012", "12"], ["45", "45"]])(
    "shows %j as %j", (value, expected) => expect(twoDigits(value)).toBe(expected))

  it.each(["", "0", "000", "-3", "3.5", "March", "123"])(
    "leaves %j as typed", (value) => expect(twoDigits(value)).toBe(value))

  it.each([null, undefined])("shows %j as blank", (value) => expect(twoDigits(value)).toBe(""))
})
