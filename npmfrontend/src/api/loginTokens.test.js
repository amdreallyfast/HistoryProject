import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { clearTokens, fetchWithLogin, getAccessToken, LoginEndedError, readTokens, saveTokens } from "./loginTokens"

const reply = (n) => ({ accessToken: `access-${n}`, refreshToken: `refresh-${n}`, expiresIn: 3600 })
const json = (body, status = 200) => new Response(JSON.stringify(body), { status })
const refreshCalls = () => fetch.mock.calls.filter(([url]) => url.endsWith("/Account/Refresh"))
const HOUR = 3600_000

beforeEach(() => {
  const stored = new Map()
  vi.stubGlobal("localStorage", {
    getItem: (key) => stored.get(key) ?? null,
    setItem: (key, value) => stored.set(key, value),
    removeItem: (key) => stored.delete(key),
  })
  vi.stubGlobal("fetch", vi.fn())
  vi.useFakeTimers()
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe("getAccessToken", () => {
  it("is null when signed out", async () => {
    expect(await getAccessToken()).toBeNull()
  })

  it("uses the stored token while it is valid", async () => {
    saveTokens(reply(1))
    expect(await getAccessToken()).toBe("access-1")
    expect(fetch).not.toHaveBeenCalled()
  })

  it("renews an expired token once, however many ask", async () => {
    saveTokens(reply(1))
    vi.advanceTimersByTime(HOUR)
    fetch.mockResolvedValueOnce(json(reply(2)))
    expect(await Promise.all([getAccessToken(), getAccessToken()])).toEqual(["access-2", "access-2"])
    expect(refreshCalls()).toHaveLength(1)
    expect(readTokens().refreshToken).toBe("refresh-2")
  })

  it("ends the login when the server refuses the refresh token", async () => {
    saveTokens(reply(1))
    vi.advanceTimersByTime(HOUR)
    fetch.mockResolvedValueOnce(json({ Error: "LoginExpired" }, 401))
    await expect(getAccessToken()).rejects.toBeInstanceOf(LoginEndedError)
    expect(readTokens()).toBeNull()
  })

  it("keeps the login when the server is unreachable or failing", async () => {
    saveTokens(reply(1))
    vi.advanceTimersByTime(HOUR)
    fetch.mockRejectedValueOnce(new TypeError("Failed to fetch"))
    await expect(getAccessToken()).rejects.toThrow("Failed to fetch")
    fetch.mockResolvedValueOnce(json({}, 503))
    await expect(getAccessToken()).rejects.toThrow("503")
    expect(readTokens().refreshToken).toBe("refresh-1")
  })

  it("stays signed out if you sign out during a renewal", async () => {
    saveTokens(reply(1))
    vi.advanceTimersByTime(HOUR)
    fetch.mockImplementationOnce(async () => { clearTokens(); return json(reply(2)) })
    await getAccessToken()
    expect(readTokens()).toBeNull()
  })
})

describe("fetchWithLogin", () => {
  it("sends no login when signed out", async () => {
    fetch.mockResolvedValueOnce(json({}))
    await fetchWithLogin("/x", { method: "POST" })
    expect(fetch).toHaveBeenCalledWith("/x", { method: "POST" })
  })

  it("adds the login and keeps the other headers", async () => {
    saveTokens(reply(1))
    fetch.mockResolvedValueOnce(json({}))
    await fetchWithLogin("/x", { headers: { "Content-Type": "application/json" } })
    expect(fetch.mock.calls[0][1].headers).toEqual({ "Content-Type": "application/json", Authorization: "Bearer access-1" })
  })

  it("renews and retries once when a token that looks valid is refused", async () => {
    saveTokens(reply(1))
    fetch
      .mockResolvedValueOnce(json({}, 401))
      .mockResolvedValueOnce(json(reply(2)))
      .mockResolvedValueOnce(json({ ok: true }))
    expect((await fetchWithLogin("/x")).status).toBe(200)
    expect(fetch.mock.calls[2][1].headers.Authorization).toBe("Bearer access-2")
  })
})
