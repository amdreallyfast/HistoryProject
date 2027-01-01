import { describe, it, expect } from "vitest"
import { backendToFrontend, frontendToBackend } from "./eventMapper"

// 1x1 PNG (valid signature) used to assert the image survives the round trip.
const PNG_B64 = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+M8AAAMCAQDJ/IAYAAAAAElFTkSuQmCC"

describe("backendToFrontend", () => {
  it("reconstructs imageDataUrl from EventImage.ImageBinary (magic-byte MIME)", () => {
    const fe = backendToFrontend({ EventImage: { ImageBinary: PNG_B64 } })
    expect(fe.imageDataUrl).toBe(`data:image/png;base64,${PNG_B64}`)
  })

  it("maps empty/missing image to null", () => {
    expect(backendToFrontend({ EventImage: { ImageBinary: "" } }).imageDataUrl).toBeNull()
    expect(backendToFrontend({}).imageDataUrl).toBeNull()
  })

  it("carries EventIsCreationOfSource through", () => {
    expect(backendToFrontend({ EventIsCreationOfSource: true }).eventIsCreationOfSource).toBe(true)
    expect(backendToFrontend({ EventIsCreationOfSource: false }).eventIsCreationOfSource).toBe(false)
    expect(backendToFrontend({}).eventIsCreationOfSource).toBe(false)
  })

  it("carries RevisionDateTime through (for the revision-history table)", () => {
    expect(backendToFrontend({ RevisionDateTime: "2026-06-28T14:30:00Z" }).revisionDateTime).toBe("2026-06-28T14:30:00Z")
    expect(backendToFrontend({}).revisionDateTime).toBeNull()
  })
})

describe("frontendToBackend", () => {
  it("strips the data-URL prefix into EventImage.ImageBinary", () => {
    const be = frontendToBackend({ imageDataUrl: `data:image/png;base64,${PNG_B64}` })
    expect(be.EventImage.ImageBinary).toBe(PNG_B64)
  })

  // No image is no EventImage at all (claudePlans/9), not an empty wrapper.
  it("sends no EventImage when there is no image", () => {
    const be = frontendToBackend({ imageDataUrl: null })
    expect(be).not.toHaveProperty("EventImage")
    expect(be).not.toHaveProperty("ExistingImageId")
  })

  it("maps a null EventImage from the backend to no image", () => {
    const fe = backendToFrontend({ EventId: "e", EventImage: null })
    expect(fe.imageDataUrl).toBeNull()
    expect(fe.imageId).toBeNull()
  })

  it("carries EventIsCreationOfSource through", () => {
    expect(frontendToBackend({ eventIsCreationOfSource: true }).EventIsCreationOfSource).toBe(true)
    expect(frontendToBackend({}).EventIsCreationOfSource).toBe(false)
  })

  // Image sharing (claudePlans/8): an unchanged image is sent by reference, not re-uploaded.
  it("sends ExistingImageId and no bytes when the image is unchanged", () => {
    const be = frontendToBackend({ imageDataUrl: `data:image/png;base64,${PNG_B64}`, existingImageId: "img-1" })
    expect(be.ExistingImageId).toBe("img-1")
    expect(be).not.toHaveProperty("EventImage")
  })

  it("sends the bytes and no ExistingImageId when the image changed or is new", () => {
    const be = frontendToBackend({ imageDataUrl: `data:image/png;base64,${PNG_B64}`, existingImageId: null })
    expect(be.ExistingImageId).toBeUndefined()
    expect(be.EventImage.ImageBinary).toBe(PNG_B64)
  })
})

describe("backendToFrontend image id", () => {
  it("keeps the backend image row id for later reuse", () => {
    expect(backendToFrontend({ EventId: "e", EventImage: { Id: "img-1", ImageBinary: "" } }).imageId).toBe("img-1")
    expect(backendToFrontend({ EventId: "e" }).imageId).toBeNull()
  })
})

describe("image round trip", () => {
  it("backend -> frontend -> backend preserves the stored bytes", () => {
    const fe = backendToFrontend({ EventImage: { ImageBinary: PNG_B64 } })
    const be = frontendToBackend(fe)
    expect(be.EventImage.ImageBinary).toBe(PNG_B64)
  })
})

describe("frontendToBackend normalizes region winding", () => {
  // The orientation EarClipping accepts — same fixture used as the oracle in
  // tests/region-winding.spec.ts and regionSignedArea.test.js.
  const ccw = [
    { lat: 42.0, long: 12.0 },
    { lat: 42.0, long: 13.0 },
    { lat: 43.0, long: 13.0 },
    { lat: 43.0, long: 12.0 },
  ]

  const eventWith = (regionBoundaries) => ({
    eventId: "e1",
    revision: 1,
    title: "t",
    summary: "s",
    primaryLoc: { lat: 42.5, long: 12.5 },
    regionBoundaries,
  })

  const latLongs = (backend) => backend.Region.map(r => [r.Latitude, r.Longitude])

  it("leaves a counterclockwise boundary in its original order", () => {
    const out = frontendToBackend(eventWith(ccw))
    expect(latLongs(out)).toEqual(ccw.map(p => [p.lat, p.long]))
  })

  it("reverses a clockwise boundary so the stored ring is counterclockwise", () => {
    const cw = [...ccw].reverse()
    const out = frontendToBackend(eventWith(cw))

    // Reversing a merely-clockwise ring yields the same shape wound the right way.
    expect(latLongs(out)).toEqual(ccw.map(p => [p.lat, p.long]))
  })

  it("assigns OrderIndex from the normalized sequence, not the input order", () => {
    // OrderIndex — not list position — is what the backend winding check and
    // backendToFrontend both treat as the ring order. If OrderIndex were assigned before
    // reversing, the stored ring would still be clockwise and the backend would 422 it.
    const out = frontendToBackend(eventWith([...ccw].reverse()))

    expect(out.Region.map(r => r.OrderIndex)).toEqual([0, 1, 2, 3])
    const byOrder = [...out.Region].sort((a, b) => a.OrderIndex - b.OrderIndex)
    expect(byOrder.map(r => [r.Latitude, r.Longitude])).toEqual(ccw.map(p => [p.lat, p.long]))
  })

  it("leaves a degenerate boundary untouched rather than reordering it", () => {
    // Collinear points have no orientation to correct. Silently reordering them would
    // disguise bad data as good; the triangulation gate blocks Submit anyway, and the
    // backend rejects it if one ever gets through.
    const collinear = [
      { lat: 10, long: 0 },
      { lat: 20, long: 0 },
      { lat: 30, long: 0 },
    ]
    const out = frontendToBackend(eventWith(collinear))
    expect(latLongs(out)).toEqual(collinear.map(p => [p.lat, p.long]))
  })

  // Fewer than 3 points is no region (claudePlans/11): the backend rejects 1-2 point regions.
  it("sends no region for boundaries too short to enclose anything", () => {
    expect(frontendToBackend(eventWith([])).Region).toEqual([])
    expect(frontendToBackend(eventWith(undefined)).Region).toEqual([])
    expect(frontendToBackend(eventWith([{ lat: 1, long: 2 }])).Region).toEqual([])
    expect(frontendToBackend(eventWith([{ lat: 1, long: 2 }, { lat: 3, long: 4 }])).Region).toEqual([])
  })
})

describe("citations", () => {
  it("are read in order with their source, and sent as links only", () => {
    const Source = { EventId: "s1", Revision: 3, Title: "Lives", ISBN: null, Authors: ["Suetonius"], LBYear: 121, UBYear: 122 }
    const { citations } = backendToFrontend({ Citations: [
      { SourceEventId: "s2", Where: null, OrderIndex: 1, Source: null },
      { SourceEventId: "s1", Where: "ch. 3", OrderIndex: 0, Source },
    ] })
    expect(citations).toMatchObject([
      { sourceEventId: "s1", whereInSource: "ch. 3", source: { eventId: "s1", title: "Lives", authors: ["Suetonius"], eventTime: { earliestYear: "121", latestYear: "122" } } },
      { sourceEventId: "s2", whereInSource: "", source: null },
    ])
    expect(frontendToBackend({ citations }).Citations).toEqual([
      { SourceEventId: "s1", Link: "SupportedBy", Where: "ch. 3", OrderIndex: 0 },
      { SourceEventId: "s2", Link: "SupportedBy", Where: null, OrderIndex: 1 },
    ])
  })
})
