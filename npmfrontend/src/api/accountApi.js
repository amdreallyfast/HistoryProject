import { clearTokens, fetchWithLogin, readTokens, saveAccount, saveTokens } from "./loginTokens"

const url = (path) => `${import.meta.env.VITE_API_BASE_URL}/api/Account/${path}`

// A refusal the server explained. `code` is its fixed word for it, e.g. "RequiresTwoFactor".
export class AccountError extends Error {
  constructor(code, message) {
    super(message)
    this.name = "AccountError"
    this.code = code
  }
}

const post = (body) => ({
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body ?? {}),
})

async function throwIfRefused(resp) {
  if (resp.ok) return resp
  const body = await resp.json().catch(() => null)
  throw new AccountError(body?.Error ?? "Unknown", body?.Message ?? `The server answered with an error (${resp.status}).`)
}

// Without a limit, a request can hang for minutes while the server starts (measured: 83 seconds).
// By then the 2FA code has run out, so it is better to stop and ask for a new one.
const LOGIN_TIMEOUT_MS = 45_000

// Code fields are only sent when given; the server says "RequiresTwoFactor" if one is needed.
export async function login({ email, password, twoFactorCode, recoveryCode }) {
  const resp = await throwIfRefused(await fetch(url("Login"), {
    ...post({ Email: email, Password: password, TwoFactorCode: twoFactorCode, RecoveryCode: recoveryCode }),
    signal: AbortSignal.timeout(LOGIN_TIMEOUT_MS),
  }))
  saveTokens(await resp.json())
}

export function logout() {
  clearTokens()
}

export async function createOwnerAccount({ setupCode, email, password, displayName }) {
  await throwIfRefused(await fetch(url("Setup"), post({
    SetupCode: setupCode, Email: email, Password: password, DisplayName: displayName,
  })))
}

export async function getAccount() {
  const info = await (await throwIfRefused(await fetchWithLogin(url("Me")))).json()
  const account = {
    email: info.Email,
    displayName: info.DisplayName,
    canEdit: info.CanEdit,
    twoFactorEnabled: info.TwoFactorEnabled,
    recoveryCodesLeft: info.RecoveryCodesLeft, // null if none were made yet
    warning: info.Warning ?? null, // a problem with the server's settings, for the admin
  }
  // Not if signed out while waiting for the answer.
  if (readTokens()) saveAccount(account)
  return account
}

export async function getTwoFactorSetup() {
  const setup = await (await throwIfRefused(await fetchWithLogin(url("TwoFactor/Setup"), post()))).json()
  return { sharedKey: setup.SharedKey, authenticatorUri: setup.AuthenticatorUri }
}

// Turning on 2FA ends older logins, so the server returns a new one.
export async function enableTwoFactor(code) {
  const resp = await throwIfRefused(await fetchWithLogin(url("TwoFactor/Enable"), post({ Code: code })))
  saveTokens(await resp.json())
}

// These three end the other logins, so the server returns a new one for this browser.
async function changeAccount(path, body) {
  const resp = await throwIfRefused(await fetchWithLogin(url(path), post(body)))
  saveTokens(await resp.json())
}

export const changePassword = ({ currentPassword, newPassword }) =>
  changeAccount("Password", { CurrentPassword: currentPassword, NewPassword: newPassword })

export const resetTwoFactor = ({ password, twoFactorCode, recoveryCode }) =>
  changeAccount("TwoFactor/Reset", { Password: password, TwoFactorCode: twoFactorCode, RecoveryCode: recoveryCode })

export const signOutOthers = () => changeAccount("SignOutOthers")

// The first time after turning on 2FA, nothing has to be given.
export async function createRecoveryCodes({ password, twoFactorCode, recoveryCode } = {}) {
  const resp = await throwIfRefused(await fetchWithLogin(url("TwoFactor/RecoveryCodes"),
    post({ Password: password, TwoFactorCode: twoFactorCode, RecoveryCode: recoveryCode })))
  return (await resp.json()).Codes
}
