import { fetchWithLogin, LoginEndedError } from "./loginTokens"

// The signed-in account's one draft (claudePlans/17).
const url = `${import.meta.env.VITE_API_BASE_URL}/api/Draft`

// Thrown when a save would overwrite a draft that it didn't name. `draft` is that draft.
export class DraftExistsError extends Error {
  constructor(draft) {
    super("You already have a saved draft.")
    this.name = "DraftExistsError"
    this.draft = draft
  }
}

async function send(path, options, what) {
  const resp = await fetchWithLogin(url + path, options)
  if (resp.status === 401) throw new LoginEndedError()
  if (resp.ok || resp.status === 409) return resp
  const body = await resp.text().catch(() => "")
  throw new Error(`${what} failed: ${resp.status}${body ? ` — ${body}` : ""}`)
}

// { Version, Title, SavedAt }, or null when there is no draft.
export async function getDraftSummary() {
  const resp = await send("", {}, "Checking for a draft")
  return resp.status === 204 ? null : resp.json()
}

// The summary plus { Content, ImageBinary, NewerRevision }.
export async function getDraft() {
  return (await send("/Content", {}, "Loading the draft")).json()
}

// `draft` is { Title, EventId, Content, ImageBinary, Replaces }. Returns the new summary.
export async function saveDraft(draft) {
  const resp = await send("", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(draft),
  }, "Saving the draft")
  if (resp.status === 409) throw new DraftExistsError(await resp.json())
  return resp.json()
}

// Does nothing if the draft has been saved again since `version`.
export async function discardDraft(version) {
  await send(`/${version}`, { method: "DELETE" }, "Discarding the draft")
}
