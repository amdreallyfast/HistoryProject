// Keeps the login alive (claudePlans/15): a one-hour access token, traded for a new one with a
// refresh token that the server accepts for 10 days after it was issued. Each trade returns a
// new refresh token, so only 10 days without a visit end the login.
//
// Kept in localStorage so a login survives closing the browser and is shared between tabs.

const baseUrl = import.meta.env.VITE_API_BASE_URL
export const STORAGE_KEY = "historyproject.login"
const ACCOUNT_KEY = "historyproject.account"
// Renew slightly early, so a token can't run out on its way to the server.
const EARLY_MS = 60_000

// The login has ended for good: the server refused the refresh token.
export class LoginEndedError extends Error {
  constructor() {
    super("Your login has ended. Please sign in again.")
    this.name = "LoginEndedError"
  }
}

export function readTokens() {
  try {
    const tokens = JSON.parse(localStorage.getItem(STORAGE_KEY))
    return tokens?.accessToken && tokens?.refreshToken ? tokens : null
  } catch {
    return null
  }
}

// `response` is the server's token reply: { accessToken, refreshToken, expiresIn (seconds) }.
export function saveTokens(response) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify({
    accessToken: response.accessToken,
    refreshToken: response.refreshToken,
    expiresAt: Date.now() + response.expiresIn * 1000,
  }))
}

export function clearTokens() {
  localStorage.removeItem(STORAGE_KEY)
  localStorage.removeItem(ACCOUNT_KEY)
}

// Who the login belongs to, as last seen, so the page knows at once instead of waiting for a
// sleeping server. Only for display: the server decides what a login may do.
export function readAccount() {
  if (!readTokens()) return null
  try {
    return JSON.parse(localStorage.getItem(ACCOUNT_KEY))
  } catch {
    return null
  }
}

export function saveAccount(account) {
  localStorage.setItem(ACCOUNT_KEY, JSON.stringify(account))
}

const isFresh = (tokens) => tokens.expiresAt - EARLY_MS > Date.now()

// One refresh at a time, shared by everyone who asks meanwhile.
let refreshing = null
function refresh(tokens) {
  refreshing ??= requestRefresh(tokens).finally(() => { refreshing = null })
  return refreshing
}

async function requestRefresh(tokens) {
  const resp = await fetch(`${baseUrl}/api/Account/Refresh`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ RefreshToken: tokens.refreshToken }),
  })
  // If the login was replaced meanwhile (another tab, a new sign-in, a sign-out), leave that be.
  const replaced = readTokens()?.refreshToken !== tokens.refreshToken
  if (resp.status === 401) {
    if (!replaced) clearTokens()
    throw new LoginEndedError()
  }
  // Anything else, e.g. the server waking up, says nothing about the login. Keep it.
  if (!resp.ok) throw new Error(`Could not renew the login: ${resp.status}`)
  const response = await resp.json()
  if (!replaced) saveTokens(response)
  return response.accessToken
}

// A usable access token, renewed first if needed, or null when signed out.
export async function getAccessToken() {
  const tokens = readTokens()
  if (!tokens) return null
  return isFresh(tokens) ? tokens.accessToken : refresh(tokens)
}

// fetch() with the login attached, or a plain fetch when signed out. Throws LoginEndedError if
// the login turns out to have ended.
export async function fetchWithLogin(url, options = {}) {
  const send = (token) => fetch(url, token
    ? { ...options, headers: { ...options.headers, Authorization: `Bearer ${token}` } }
    : options)

  const token = await getAccessToken()
  const resp = await send(token)
  if (resp.status !== 401 || !token) return resp

  // Refused although it looked usable, e.g. this computer's clock is off. Renew and retry once.
  const tokens = readTokens()
  if (!tokens) throw new LoginEndedError()
  return send(await refresh(tokens))
}
