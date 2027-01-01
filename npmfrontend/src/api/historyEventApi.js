import { backendToCitedSource, backendToCitingEvent } from "./eventMapper"
import { imageBinaryToDataUrl } from "./imageDataUrl"
import { fetchWithLogin, LoginEndedError } from "./loginTokens"

const baseUrl = import.meta.env.VITE_API_BASE_URL

// Search results come without image bytes, like revisions below (claudePlans/12).
export async function getFirst100() {
  const resp = await fetch(`${baseUrl}/api/HistoricalEvent/GetFirst100`)
  if (!resp.ok) throw new Error(`GetFirst100 failed: ${resp.status}`)
  return resp.json()
}

// `count` random events (latest revision each), same contract as getFirst100. The search
// panel's Search and Shuffle buttons use this until real search exists (claudePlans/13).
export async function getRandom(count) {
  const resp = await fetch(`${baseUrl}/api/HistoricalEvent/GetRandom/${count}`)
  if (!resp.ok) throw new Error(`GetRandom failed: ${resp.status}`)
  return resp.json()
}

// Source events whose title, authors or ISBN match, at most 20 (claudePlans/17). Empty text
// returns the first ones by title.
export async function searchSources(text) {
  const resp = await fetch(`${baseUrl}/api/HistoricalEvent/SearchSources?text=${encodeURIComponent(text)}`)
  if (!resp.ok) throw new Error(`Searching sources failed: ${resp.status}`)
  return (await resp.json()).map(backendToCitedSource)
}

// A source with every source that supports it, directly or not (claudePlans/18):
// { [eventId]: { source, supportedBy: [{ sourceEventId, whereInSource }] } }
export async function getSupport(sourceEventId) {
  const resp = await fetch(`${baseUrl}/api/HistoricalEvent/GetSupport/${sourceEventId}`)
  if (!resp.ok) throw new Error(`GetSupport failed: ${resp.status}`)
  return Object.fromEntries((await resp.json()).map(({ Source, SupportedBy }) => [Source.EventId, {
    source: backendToCitedSource(Source),
    supportedBy: SupportedBy.map((s) => ({ sourceEventId: s.SourceEventId, whereInSource: s.Where ?? "" })),
  }]))
}

// The events that cite a source: { eventId, title, source, link, whereInSource, eventTime }.
// `source` is set if the citing event is itself a source; `whereInSource` is a place in the cited one.
export async function getCiting(sourceEventId) {
  const resp = await fetch(`${baseUrl}/api/HistoricalEvent/GetCiting/${sourceEventId}`)
  if (!resp.ok) throw new Error(`GetCiting failed: ${resp.status}`)
  return (await resp.json()).map(backendToCitingEvent)
}

// Revisions come without image bytes: each has EventImage { Id, ImageBinary: "" }. Show an
// image by fetching it with getImageDataUrl(EventImage.Id) (see useEventImageDataUrl).
export async function getAllRevisions(eventId) {
  const resp = await fetch(`${baseUrl}/api/HistoricalEvent/GetAllRevisions/${eventId}`)
  if (!resp.ok) throw new Error(`GetAllRevisions failed: ${resp.status}`)
  return resp.json()
}

// One image's bytes as a data URL, by image row Id. null if the event has no image (204).
// The backend marks the response cacheable forever (image rows never change).
export async function getImageDataUrl(imageId) {
  const resp = await fetch(`${baseUrl}/api/HistoricalEvent/GetImage/${imageId}`)
  if (resp.status === 204) return null
  if (!resp.ok) throw new Error(`GetImage failed: ${resp.status}`)
  return imageBinaryToDataUrl(bytesToBase64(new Uint8Array(await resp.arrayBuffer())))
}

function bytesToBase64(bytes) {
  // Chunked: String.fromCharCode(...bigArray) overflows the call stack for multi-MB images.
  let binary = ""
  const chunk = 0x8000
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk))
  }
  return btoa(binary)
}

export async function createEvent(backendEvent) {
  const resp = await fetchWithLogin(`${baseUrl}/api/HistoricalEvent/Create`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(backendEvent),
  })
  // Not signed in after all, e.g. signed out in another tab.
  if (resp.status === 401) throw new LoginEndedError()
  if (!resp.ok) {
    // Include the response body so callers can show the backend's reason — e.g. a 422
    // from image validation ("Image exceeds 5MB limit.") — instead of a bare status code.
    const body = await resp.text().catch(() => "")
    throw new Error(body ? `Create failed: ${resp.status} — ${body}` : `Create failed: ${resp.status}`)
  }
  return resp.json()
}
