import { describe, it, expect } from "vitest"
import { createSpherePointFromLatLong, createSpherePointFromXYZ } from "./createSpherePoint"
import { globeInfo } from "./constValues"

// Typed coordinates are often round numbers. On the 0 and 180 meridians and at the poles,
// rounding can push the cosine or sine just past 1, which used to come back as NaN and throw.
describe("lat/long <-> xyz at round coordinates", () => {
  it("survives the round trip", () => {
    for (let lat = -90; lat <= 90; lat += 0.5) {
      for (const long of [0, 90, 180, -90]) {
        const p = createSpherePointFromLatLong(lat, long, globeInfo.radius)
        const back = createSpherePointFromXYZ(p.x, p.y, p.z, globeInfo.radius)
        expect(back.lat).toBeCloseTo(lat, 4)
        if (Math.abs(lat) < 90) expect(Math.abs(back.long)).toBeCloseTo(Math.abs(long), 4)
      }
    }
  })
})
