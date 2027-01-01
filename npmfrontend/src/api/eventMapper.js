// Backend JSON uses PascalCase (DefaultContractResolver in Newtonsoft.Json).
// These functions convert between backend Event shape and frontend event shape.

import { dataUrlToImageBinary, imageBinaryToDataUrl } from "./imageDataUrl"
import { classifyRegionWinding, regionWinding } from "../GlobeSection/Region/regionMeshGeometry"
import { linkOf, supportedBy } from "../DetailsSection/citationLinks"
import { formatIsbn, submittedIsbn } from "../isbn/isbn"
import { ConvertLatLongToXYZ } from "../GlobeSection/convertLatLongXYZ"

function nullableIntToString(value) {
  return value != null ? String(value) : null
}

const eventTimeOf = (e) => ({
  earliestYear: nullableIntToString(e.LBYear),
  earliestMonth: nullableIntToString(e.LBMonth),
  earliestDay: nullableIntToString(e.LBDay),
  latestYear: nullableIntToString(e.UBYear),
  latestMonth: nullableIntToString(e.UBMonth),
  latestDay: nullableIntToString(e.UBDay),
})

// What a citation or a search result shows of a source event (backend CitedSource).
export function backendToCitedSource(s) {
  return {
    eventId: s.EventId, title: s.Title, kind: s.Kind ?? null, isbn: s.ISBN ?? null, checkAt: s.CheckAt ?? null,
    authors: s.Authors ?? [], eventTime: eventTimeOf(s),
  }
}

export function backendToCitingEvent(e) {
  return {
    eventId: e.EventId, title: e.Title, link: e.Link, whereInSource: e.Where ?? "", eventTime: eventTimeOf(e),
    source: e.SourceTitle ? { title: e.SourceTitle, kind: e.Kind ?? null, authors: e.Authors ?? [] } : null,
  }
}

// The same as backendToCitedSource, from an event that is a source.
export function eventToCitedSource(ev) {
  return {
    eventId: ev.eventId, title: ev.sourceTitle, kind: ev.sourceKind, isbn: ev.isbn, checkAt: ev.checkAt,
    authors: ev.sourceAuthors, eventTime: ev.eventTime,
  }
}

// backend Event → frontend event (for storing in allEvents Redux state)
export function backendToFrontend(e) {
  return {
    eventId: e.EventId,
    revision: e.Revision,
    revisionAuthor: e.RevisionAuthor ?? "",
    revisionDateTime: e.RevisionDateTime ?? null,
    title: e.Title,
    tags: e.Tags?.map(t => t.Value) ?? [],
    summary: e.Summary ?? "",
    eventIsCreationOfSource: e.EventIsCreationOfSource ?? false,
    // Only set on an event that is the creation of a source (claudePlans/18).
    sourceTitle: e.SourceRecord?.Title ?? null,
    sourceKind: e.SourceRecord?.Kind ?? null,
    checkAt: e.SourceRecord?.CheckAt ?? null,
    isbn: formatIsbn(e.SourceRecord?.ISBN ?? null),
    noIsbnAvailable: e.SourceRecord?.NoIsbnAvailable ?? false,
    sourceAuthors: [...(e.SourceRecord?.Authors ?? [])].sort((a, b) => a.OrderIndex - b.OrderIndex).map(a => a.Name),
    // Null for list reads (GetFirst100, GetAllRevisions send no bytes); the image is fetched
    // by imageId when shown (useEventImageDataUrl), so allEvents holds no image data.
    imageDataUrl: imageBinaryToDataUrl(e.EventImage?.ImageBinary),
    // Backend image row id. Lets an edit that keeps the image send a reference
    // (ExistingImageId) instead of re-uploading the bytes; see frontendToBackend.
    imageId: e.EventImage?.Id ?? null,
    eventTime: eventTimeOf(e),
    primaryLoc: e.SpecificLocation
      ? { lat: e.SpecificLocation.Latitude, long: e.SpecificLocation.Longitude }
      : null,
    regionBoundaries: [...(e.Region ?? [])].sort((a, b) => a.OrderIndex - b.OrderIndex).map(loc => ({
      lat: loc.Latitude,
      long: loc.Longitude,
    })),
    // The source events it relies on (claudePlans/17). `source` is as it is now, or null.
    citations: [...(e.Citations ?? [])].sort((a, b) => a.OrderIndex - b.OrderIndex).map(c => ({
      sourceEventId: c.SourceEventId,
      link: c.Link ?? supportedBy,
      whereInSource: c.Where ?? "",
      source: c.Source ? backendToCitedSource(c.Source) : null,
    })),
    // Typed in before citations existed; read-only.
    sources: e.Sources?.map(s => ({
      title: s.Title ?? "",
      isbn: s.ISBN ?? null,
      whereInSource: s.Where ?? "",
      publicationTime: {
        earliestYear: nullableIntToString(s.PublicationLBYear),
        earliestMonth: nullableIntToString(s.PublicationLBMonth),
        earliestDay: nullableIntToString(s.PublicationLBDay),
        latestYear: nullableIntToString(s.PublicationUBYear),
        latestMonth: nullableIntToString(s.PublicationUBMonth),
        latestDay: nullableIntToString(s.PublicationUBDay),
      },
      authors: s.Authors?.map(a => ({ name: a.Name })) ?? [],
    })) ?? [],
  }
}

// Normalize a region boundary to counterclockwise before submitting.
//
// EarClipping requires counterclockwise (viewed from outside the globe) and throws otherwise,
// so a clockwise ring would be a region no viewer could draw. The manual pin-drag UI can
// transiently produce one — drag a pin far enough across the ring and the orientation flips —
// so rather than block the user, reverse it here. Reversing a merely-clockwise ring yields the
// same shape wound the right way.
//
// The backend deliberately does NOT do this: it rejects a clockwise ring with a 422. A bad
// winding arriving at the API means this function was bypassed or has regressed, and quietly
// repairing it there would hide that.
//
// A DEGENERATE ring (collinear, duplicated, zero-area) is returned untouched. There is nothing
// to normalize — it has no orientation to correct — and silently reordering it would disguise
// bad data as good. Submit is already blocked in that case by the triangulation gate
// (regionValid), and if one does reach the API the backend rejects it.
//
// Radius is arbitrary: regionSignedArea normalizes to unit vectors, and only the SIGN is used.
function normalizeRegionWinding(boundaries) {
  // Fewer than 3 points is no region: send none. The backend rejects 1-2 point regions
  // (claudePlans/11), and the editor never builds one (Add region makes a full ring).
  if (!boundaries || boundaries.length < 3) {
    return []
  }

  const asXYZ = boundaries.map(b => ConvertLatLongToXYZ(b.lat, b.long, 1))
  if (classifyRegionWinding(asXYZ) === regionWinding.clockwise) {
    return [...boundaries].reverse()
  }
  return boundaries
}

// frontend event → backend Event shape (for POST /api/HistoricalEvent/Create)
export function frontendToBackend(ev) {
  const toInt = (str) => str != null ? parseInt(str) : null

  return {
    Id: crypto.randomUUID(),
    EventId: ev.eventId,
    Revision: ev.revision,
    RevisionDateTime: new Date().toISOString(),
    // Required by the model, but Create replaces it with the signed-in name.
    RevisionAuthor: ev.revisionAuthor || "unknown",
    Title: ev.title,
    Summary: ev.summary ?? "",
    EventIsCreationOfSource: ev.eventIsCreationOfSource ?? false,
    // The editor keeps these when "creation of a record" is unchecked, in case it is checked
    // again, but only a source has them.
    ...(ev.eventIsCreationOfSource
      ? {
        SourceRecord: {
          Title: ev.sourceTitle,
          Kind: ev.sourceKind,
          // The editor keeps an ISBN typed before the box was checked or the kind was changed, in
          // case of a misclick.
          ISBN: submittedIsbn(ev) || null,
          NoIsbnAvailable: ev.sourceKind === "Modern" && Boolean(ev.noIsbnAvailable),
          CheckAt: ev.checkAt?.trim() || null,
          Authors: ev.sourceAuthors?.map((name, index) => ({ Id: crypto.randomUUID(), Name: name, OrderIndex: index })) ?? [],
        },
      }
      : {}),
    LBYear: toInt(ev.eventTime?.earliestYear) ?? -99999,
    LBMonth: toInt(ev.eventTime?.earliestMonth),
    LBDay: toInt(ev.eventTime?.earliestDay),
    LBHour: null,
    LBMin: null,
    UBYear: toInt(ev.eventTime?.latestYear) ?? 99999,
    UBMonth: toInt(ev.eventTime?.latestMonth),
    UBDay: toInt(ev.eventTime?.latestDay),
    UBHour: null,
    UBMin: null,
    Tags: ev.tags?.map(v => ({ Id: crypto.randomUUID(), Value: v })) ?? [],
    // Unchanged image: send a reference to the earlier revision's image row instead of the
    // bytes (can be several MB). The backend shares that row (claudePlans/8).
    // No image: send no EventImage at all; the backend stores no image row (claudePlans/9).
    ...(ev.existingImageId
      ? { ExistingImageId: ev.existingImageId }
      : ev.imageDataUrl
        ? { EventImage: { Id: crypto.randomUUID(), ImageBinary: dataUrlToImageBinary(ev.imageDataUrl) } }
        : {}),
    SpecificLocation: ev.primaryLoc
      ? { Id: crypto.randomUUID(), Latitude: ev.primaryLoc.lat, Longitude: ev.primaryLoc.long }
      : null,
    // OrderIndex is assigned AFTER normalization, because OrderIndex — not list position —
    // is what both the backend winding check and backendToFrontend treat as the ring order.
    Region: normalizeRegionWinding(ev.regionBoundaries).map((b, index) => ({
      Id: crypto.randomUUID(),
      Latitude: b.lat,
      Longitude: b.long,
      OrderIndex: index,
    })),
    Citations: ev.citations?.map((c, index) => ({
      SourceEventId: c.sourceEventId,
      Link: linkOf(c, ev.eventIsCreationOfSource),
      Where: c.whereInSource?.trim() || null,
      OrderIndex: index,
    })) ?? [],
  }
}
