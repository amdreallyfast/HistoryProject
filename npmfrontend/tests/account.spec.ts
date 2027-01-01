import { test, expect, type Page } from '@playwright/test'
import fixtureEvents from './fixtures/events.json' with { type: 'json' }
import { EVENT_LIST } from './fixtures/apiRoutes'
import { SIGNED_OUT } from './fixtures/signedIn'

// Signing in, 2FA setup and staying signed in (claudePlans/15), against a small stand-in for
// api/Account. The real one is covered by the backend's AccountTests.

test.use({ storageState: SIGNED_OUT })

const PASSWORD = 'correct horse battery'
const CODE = '123456'
const RECOVERY_CODE = 'AAAAA-BBBBB'

type Server = { twoFactor: boolean; recoveryCodesLeft: number | null; exists: boolean; loginEnded: boolean; createAuth: (string | undefined)[]; refreshes: number }
let server: Server

const button = (page: Page) => page.getByTestId('account-button')
const dialog = (page: Page) => page.getByTestId('account-dialog')
const tokens = () => ({ tokenType: 'Bearer', accessToken: 'access', refreshToken: 'refresh', expiresIn: 3600 })

test.beforeEach(async ({ page }) => {
  server = { twoFactor: true, recoveryCodesLeft: 10, exists: true, loginEnded: false, createAuth: [], refreshes: 0 }
  await page.route(EVENT_LIST, (r) => r.fulfill({ json: [fixtureEvents[0]] }))
  await page.route('**/api/HistoricalEvent/GetAllRevisions/**', (r) => r.fulfill({ json: [fixtureEvents[0]] }))
  await page.route('**/api/HistoricalEvent/GetImage/**', (r) => r.fulfill({ status: 404 }))
  await page.route('**/api/HistoricalEvent/Create', (r) => {
    server.createAuth.push(r.request().headers()['authorization'])
    return r.fulfill({ json: {} })
  })
  await page.route('**/api/Account/**', (r) => {
    const refuse = (status: number, Error: string) => r.fulfill({ status, json: { Error, Message: `refused: ${Error}` } })
    const body = r.request().postDataJSON()
    switch (r.request().url().split('/api/Account/')[1]) {
      case 'Setup':
        if (body.SetupCode !== 'the-setup-code') return refuse(403, 'WrongSetupCode')
        if (server.exists) return refuse(409, 'AlreadySetUp')
        server.exists = true
        return r.fulfill({ status: 200 })
      case 'Login':
        if (!server.exists || body.Password !== PASSWORD) return refuse(401, 'WrongLogin')
        if (server.twoFactor && !body.TwoFactorCode && !body.RecoveryCode) return refuse(401, 'RequiresTwoFactor')
        if (server.twoFactor && body.TwoFactorCode !== CODE && body.RecoveryCode !== RECOVERY_CODE) return refuse(401, 'WrongCode')
        server.loginEnded = false
        return r.fulfill({ json: tokens() })
      case 'Refresh':
        server.refreshes++
        return server.loginEnded ? refuse(401, 'LoginExpired') : r.fulfill({ json: tokens() })
      case 'Me':
        if (!r.request().headers()['authorization']) return r.fulfill({ status: 401 })
        return r.fulfill({ json: { Email: 'owner@example.com', DisplayName: 'owner', IsAdmin: true, CanEdit: server.twoFactor, TwoFactorEnabled: server.twoFactor, RecoveryCodesLeft: server.recoveryCodesLeft } })
      case 'TwoFactor/Setup':
        return r.fulfill({ json: { SharedKey: 'ABCDEFGH', AuthenticatorUri: 'otpauth://totp/x?secret=ABCDEFGH' } })
      case 'TwoFactor/Enable':
        if (body.Code !== CODE) return refuse(422, 'WrongCode')
        server.twoFactor = true
        return r.fulfill({ json: tokens() })
      case 'Password':
        return body.CurrentPassword === PASSWORD ? r.fulfill({ json: tokens() }) : refuse(422, 'WrongPassword')
      case 'TwoFactor/Reset':
        if (body.Password !== PASSWORD || body.RecoveryCode !== RECOVERY_CODE) return refuse(422, 'WrongCode')
        Object.assign(server, { twoFactor: false, recoveryCodesLeft: null })
        return r.fulfill({ json: tokens() })
      case 'SignOutOthers':
        return r.fulfill({ json: tokens() })
      case 'TwoFactor/RecoveryCodes':
        if (server.recoveryCodesLeft !== null && (body.Password !== PASSWORD || body.TwoFactorCode !== CODE)) return refuse(422, 'WrongPassword')
        server.recoveryCodesLeft = 10
        return r.fulfill({ json: { Codes: [RECOVERY_CODE, 'CCCCC-DDDDD'] } })
    }
    return r.fulfill({ status: 404 })
  })
})

const enterPassword = async (page: Page, password = PASSWORD) => {
  await dialog(page).getByLabel('Email').fill('owner@example.com')
  await dialog(page).getByLabel('Password', { exact: true }).fill(password)
  await dialog(page).getByRole('button', { name: 'Sign in' }).click()
}
const signIn = async (page: Page) => {
  await button(page).click()
  await enterPassword(page)
  await page.getByTestId('two-factor-code').fill(CODE)
  await dialog(page).getByRole('button', { name: 'Sign in' }).click()
  await expect(button(page)).toHaveText('owner')
  await expect(dialog(page)).toHaveCount(0)
}
// As if the browser was closed for a while: the stored access token has run out.
const expireAccessToken = (page: Page) => page.evaluate(() => {
  const login = JSON.parse(localStorage.getItem('historyproject.login')!)
  localStorage.setItem('historyproject.login', JSON.stringify({ ...login, expiresAt: 0 }))
})

test('signing in asks for the code after the password, and survives a reload', async ({ page }) => {
  await page.goto('/')
  await expect(button(page)).toHaveText('Sign in')
  await signIn(page)
  await page.reload()
  await expect(button(page)).toHaveText('owner')
  expect(server.refreshes).toBe(0)
})

test('a wrong password and a wrong code show the reason', async ({ page }) => {
  await page.goto('/')
  await button(page).click()
  await enterPassword(page, 'wrong')
  await expect(page.getByTestId('account-error')).toHaveText('refused: WrongLogin')
  await enterPassword(page)
  await page.getByTestId('two-factor-code').fill('000000')
  await dialog(page).getByRole('button', { name: 'Sign in' }).click()
  await expect(page.getByTestId('account-error')).toHaveText('refused: WrongCode')
})

test('a server that is slow and then gone is explained, and a new code is asked for', async ({ page }) => {
  await page.goto('/')
  await button(page).click()
  await enterPassword(page)
  const code = page.getByTestId('two-factor-code')
  await code.fill(CODE)
  let giveUp = () => {}
  await page.route('**/api/Account/Login', async (r) => {
    await new Promise<void>((resolve) => { giveUp = resolve })
    await r.abort()
  }, { times: 1 })
  await dialog(page).getByRole('button', { name: 'Sign in' }).click()
  await expect(dialog(page)).toContainText('Please wait')
  await expect(dialog(page)).not.toContainText('slow to answer')
  await expect(dialog(page)).toContainText('The server is slow to answer.', { timeout: 8000 })
  giveUp()
  await expect(page.getByTestId('account-error')).toContainText('try again with the code your app shows')
  await expect(code).toHaveValue('')

  await code.fill(CODE)
  await dialog(page).getByRole('button', { name: 'Sign in' }).click()
  await expect(button(page)).toHaveText('owner')
})

test('the Show button reveals a typed password and hides it again', async ({ page }) => {
  await page.goto('/')
  await button(page).click()
  const password = dialog(page).getByLabel('Password', { exact: true })
  await password.fill(PASSWORD)
  await expect(password).toHaveAttribute('type', 'password')
  await dialog(page).getByRole('button', { name: 'Show password' }).click()
  await expect(password).toHaveAttribute('type', 'text')
  await expect(password).toHaveValue(PASSWORD)
  await dialog(page).getByRole('button', { name: 'Show password' }).click()
  await expect(password).toHaveAttribute('type', 'password')
})

// How browsers find a login to save: the first password input, and the text field before it.
// With the setup code as a password input, Firefox offered to save a login without a username.
test('the account form is laid out so that browsers save the email with the password', async ({ page }) => {
  await page.goto('/?setup')
  await dialog(page).waitFor()
  const inputs = await dialog(page).locator('input').evaluateAll((all) =>
    all.map((x) => ({ type: (x as HTMLInputElement).type, autocomplete: (x as HTMLInputElement).autocomplete })))
  const firstPassword = inputs.findIndex((x) => x.type === 'password')
  expect(inputs[firstPassword].autocomplete).toBe('new-password')
  expect(inputs[firstPassword - 1].autocomplete).toBe('username')
})

test('a recovery code signs in instead of the app', async ({ page }) => {
  await page.goto('/')
  await button(page).click()
  await enterPassword(page)
  await page.getByRole('button', { name: 'Use a recovery code instead' }).click()
  await dialog(page).getByLabel('Recovery code').fill(RECOVERY_CODE)
  await dialog(page).getByRole('button', { name: 'Sign in' }).click()
  await expect(button(page)).toHaveText('owner')
})

test('a later visit renews the login by itself', async ({ page }) => {
  await page.goto('/')
  await signIn(page)
  await expireAccessToken(page)
  await page.reload()
  await expect(button(page)).toHaveText('owner')
  expect(server.refreshes).toBe(1)
})

test('after too long away you are signed out, without a window in the way', async ({ page }) => {
  await page.goto('/')
  await signIn(page)
  await expireAccessToken(page)
  server.loginEnded = true
  await page.reload()
  await expect(button(page)).toHaveText('Sign in')
  await expect(dialog(page)).toHaveCount(0)
})

test('the account bar is faint until the cursor is on it, then solid with the menu', async ({ page }) => {
  await page.goto('/')
  await signIn(page)
  const bar = page.getByTestId('account-toolbar')
  const menu = page.getByTestId('account-menu')
  await page.mouse.move(500, 300)
  await expect(menu).toHaveCount(0)
  await expect(bar).toHaveCSS('opacity', '0.4')
  await expect(bar).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)')

  await bar.hover()
  await expect(menu).toContainText('owner@example.com')
  await expect(bar).toHaveCSS('opacity', '1')
  await expect(bar).toHaveCSS('background-color', 'rgb(13, 18, 32)')
  await expect(page.getByTestId('account-warning')).toHaveCount(0)
  await menu.hover() // stays open on the way down
  await expect(menu).toBeVisible()
  await page.mouse.move(500, 300)
  await expect(menu).toHaveCount(0)

  await button(page).focus()
  await page.keyboard.press('Enter')
  await expect(menu).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(menu).toHaveCount(0)
})

// Positions relative to "Sign out", the last item: x at its middle, y this far below the menu's edge.
const belowMenu = async (page: Page, distance: number) => {
  const box = (await page.getByTestId('account-toolbar').boundingBox())!
  return [box.x + box.width / 2, box.y + box.height + distance] as const
}
const CLOSE_DELAY = 500

test('a hovered account menu forgives an overshoot, and closes after a moment away', async ({ page }) => {
  await page.goto('/')
  await signIn(page)
  const menu = page.getByTestId('account-menu')
  await page.getByTestId('account-toolbar').hover()
  await expect(menu).toBeVisible()

  // The margin counts as the menu, for as long as the cursor is there.
  await page.mouse.move(...await belowMenu(page, 15))
  await page.waitForTimeout(CLOSE_DELAY * 2)
  await expect(menu).toBeVisible()

  // Further out and back again in time: still open, also after the delay has passed.
  await page.mouse.move(...await belowMenu(page, 60))
  await page.waitForTimeout(100)
  expect(await menu.isVisible()).toBe(true)
  await page.mouse.move(...await belowMenu(page, -15))
  await page.waitForTimeout(CLOSE_DELAY * 2)
  await expect(menu).toBeVisible()

  await page.mouse.move(...await belowMenu(page, 60))
  await expect(menu).toHaveCount(0)
  // With the menu closed there is no margin: passing near the bar doesn't open it.
  await page.mouse.move(...await belowMenu(page, 10))
  await page.waitForTimeout(100)
  await expect(menu).toHaveCount(0)
})

test('a click keeps the account menu open until a click elsewhere, Esc or the bar again', async ({ page }) => {
  await page.goto('/')
  await signIn(page)
  const menu = page.getByTestId('account-menu')
  const openAndLeave = async () => {
    await button(page).click()
    await page.mouse.move(500, 300)
    await page.waitForTimeout(CLOSE_DELAY * 2)
    await expect(menu).toBeVisible()
  }

  await openAndLeave()
  await page.mouse.click(...await belowMenu(page, 10)) // a near miss
  await menu.getByText('owner@example.com').click()
  await page.waitForTimeout(100)
  await expect(menu).toBeVisible()
  await page.mouse.move(500, 300)
  await page.keyboard.press('Escape') // the focus has left the bar by now
  await expect(menu).toHaveCount(0)

  await openAndLeave()
  await page.mouse.click(500, 300)
  await expect(menu).toHaveCount(0)

  await openAndLeave()
  await button(page).click()
  await expect(menu).toHaveCount(0)
})

test('tabbing past the end of the account menu closes it', async ({ page }) => {
  await page.goto('/')
  await signIn(page)
  const menu = page.getByTestId('account-menu')
  await button(page).focus()
  await page.keyboard.press('Enter')
  await menu.getByRole('button', { name: 'Sign out', exact: true }).focus()
  await expect(menu).toBeVisible()
  await page.keyboard.press('Tab')
  await expect(menu).toHaveCount(0)
})

test('the account menu shows a warning about the server settings', async ({ page }) => {
  await page.route('**/api/Account/Me', (r) => r.fulfill({ json: { Email: 'owner@example.com', DisplayName: 'owner', CanEdit: true, TwoFactorEnabled: true, RecoveryCodesLeft: 10, Warning: 'Login secrets are not encrypted.' } }))
  await page.goto('/')
  await signIn(page)
  await button(page).click()
  await expect(page.getByTestId('account-warning')).toHaveText('Login secrets are not encrypted.')
})

test('signing out forgets the login', async ({ page }) => {
  await page.goto('/')
  await signIn(page)
  await button(page).click()
  await page.getByTestId('account-menu').getByRole('button', { name: 'Sign out', exact: true }).click()
  await expect(button(page)).toHaveText('Sign in')
  await page.reload()
  await expect(button(page)).toHaveText('Sign in')
})

test('the ?setup page creates the account, then sets up 2FA and recovery codes', async ({ page }) => {
  Object.assign(server, { exists: false, twoFactor: false, recoveryCodesLeft: null })
  await page.goto('/?setup')
  await dialog(page).getByLabel('Setup code', { exact: true }).fill('the-setup-code')
  await dialog(page).getByLabel('Email').fill('owner@example.com')
  await dialog(page).getByLabel('Public name').fill('owner')
  await dialog(page).getByLabel('Password', { exact: true }).fill(PASSWORD)
  await dialog(page).getByLabel('Password again', { exact: true }).fill('something else')
  await expect(dialog(page)).toContainText('Not the same as the password above.')
  await dialog(page).getByRole('button', { name: 'Create account' }).click()
  expect(server.exists).toBe(false)
  await dialog(page).getByLabel('Password again', { exact: true }).fill(PASSWORD)
  await expect(dialog(page)).not.toContainText('Not the same as the password above.')
  await dialog(page).getByRole('button', { name: 'Create account' }).click()

  await expect(page.getByTestId('two-factor-qr').locator('svg')).toBeVisible()
  await expect(page.getByTestId('two-factor-key')).toHaveText('ABCD EFGH')
  expect(new URL(page.url()).search).toBe('')
  await page.getByTestId('two-factor-code').fill(CODE)
  await dialog(page).getByRole('button', { name: 'Turn on' }).click()

  await dialog(page).getByRole('button', { name: 'Create codes' }).click()
  await expect(page.getByTestId('recovery-codes').getByRole('listitem')).toHaveCount(2)
  await dialog(page).getByRole('button', { name: "I've saved them" }).click()
  await expect(dialog(page)).toHaveCount(0)
  await expect(button(page)).toHaveText('owner')
})

test('editing needs a login, and starts working once signed in', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Create New Event' }).click()
  await expect(dialog(page)).toContainText('Sign in to create and edit events.')
  await page.keyboard.press('Escape')
  await expect(dialog(page)).toHaveCount(0)

  await page.getByTestId('search-result-item').first().click()
  await page.getByTestId('edit-event-button').click()
  await expect(page.getByTestId('edit-event-title-input')).toHaveCount(0)
  await enterPassword(page)
  await page.getByTestId('two-factor-code').fill(CODE)
  await dialog(page).getByRole('button', { name: 'Sign in' }).click()
  await expect(dialog(page)).toHaveCount(0)

  await page.getByTestId('edit-event-button').click()
  await expect(page.getByTestId('edit-revision-author')).toHaveText('owner')
})

test('editing without 2FA opens its setup instead', async ({ page }) => {
  server.twoFactor = false
  await page.goto('/')
  await button(page).click()
  await enterPassword(page)
  await dialog(page).getByRole('button', { name: 'Not now' }).click()
  await expect(button(page)).toHaveText('owner')
  await page.getByRole('button', { name: 'Create New Event' }).click()
  await expect(page.getByTestId('two-factor-qr')).toBeVisible()
})

test('a returning visitor is shown as signed in while the server wakes up', async ({ page }) => {
  await page.goto('/')
  await signIn(page)
  await page.route('**/api/Account/Me', () => {}) // never answers
  await page.reload()
  await expect(button(page)).toHaveText('owner')
})

const openFromMenu = async (page: Page, item: string) => {
  await button(page).click()
  await page.getByTestId('account-menu').getByRole('button', { name: item }).click()
}

test('changing the password asks for the current one, and keeps this browser signed in', async ({ page }) => {
  await page.goto('/')
  await signIn(page)
  await openFromMenu(page, 'Change password')
  const change = async (current: string, next: string) => {
    await dialog(page).getByLabel('Current password', { exact: true }).fill(current)
    await dialog(page).getByLabel('New password', { exact: true }).fill(next)
    await dialog(page).getByLabel('New password again', { exact: true }).fill(next)
    await dialog(page).getByRole('button', { name: 'Change password' }).click()
  }
  await change('wrong password', 'another good password')
  await expect(dialog(page)).toContainText('refused: WrongPassword')
  await change(PASSWORD, 'another good password')
  await expect(dialog(page)).toContainText('Your password is changed.')
  await dialog(page).getByRole('button', { name: 'Close' }).click()
  await expect(button(page)).toHaveText('owner')
})

test('new recovery codes ask for the password and a code', async ({ page }) => {
  await page.goto('/')
  await signIn(page)
  await openFromMenu(page, 'New recovery codes')
  await dialog(page).getByLabel('Password', { exact: true }).fill('wrong password')
  await page.getByTestId('two-factor-code').fill(CODE)
  await dialog(page).getByRole('button', { name: 'Create codes' }).click()
  await expect(dialog(page)).toContainText('refused: WrongPassword')
  await dialog(page).getByLabel('Password', { exact: true }).fill(PASSWORD)
  await dialog(page).getByRole('button', { name: 'Create codes' }).click()
  await expect(page.getByTestId('recovery-codes').getByRole('listitem')).toHaveCount(2)
})

test('moving 2FA to a new phone works with a recovery code and shows a new QR code', async ({ page }) => {
  await page.goto('/')
  await signIn(page)
  await openFromMenu(page, 'Move two-factor')
  await dialog(page).getByLabel('Password', { exact: true }).fill(PASSWORD)
  await dialog(page).getByRole('button', { name: 'Use a recovery code instead' }).click()
  await dialog(page).getByLabel('Recovery code').fill(RECOVERY_CODE)
  await dialog(page).getByRole('button', { name: 'Continue' }).click()
  await expect(page.getByTestId('two-factor-qr')).toBeVisible()
  await page.getByTestId('two-factor-code').fill(CODE)
  await dialog(page).getByRole('button', { name: 'Turn on' }).click()
  await expect(dialog(page).getByRole('button', { name: 'Create codes' })).toBeVisible()
})

test('signing out other devices keeps this one', async ({ page }) => {
  await page.goto('/')
  await signIn(page)
  await openFromMenu(page, 'Sign out other devices')
  await dialog(page).getByRole('button', { name: 'Sign them out' }).click()
  await expect(dialog(page)).toContainText('Other devices have to sign in again')
  await dialog(page).getByRole('button', { name: 'Close' }).click()
  await expect(button(page)).toHaveText('owner')
})

const createAccount = async (page: Page, password: string) => {
  await page.goto('/?setup')
  await dialog(page).getByLabel('Setup code', { exact: true }).fill('the-setup-code')
  await dialog(page).getByLabel('Email').fill('owner@example.com')
  await dialog(page).getByLabel('Public name').fill('owner')
  await dialog(page).getByLabel('Password', { exact: true }).fill(password)
  await dialog(page).getByLabel('Password again', { exact: true }).fill(password)
  await dialog(page).getByRole('button', { name: 'Create account' }).click()
}

test('creating the account again after a lost answer signs in to it and goes on', async ({ page }) => {
  Object.assign(server, { exists: true, twoFactor: false, recoveryCodesLeft: null })
  await createAccount(page, PASSWORD)
  await expect(page.getByTestId('two-factor-qr').locator('svg')).toBeVisible()
})

test('if the account exists and the password is another one, the form says so and leads to sign in', async ({ page }) => {
  await createAccount(page, 'not the right password')
  await expect(dialog(page)).toContainText('An account already exists, with a different email or password')
  await dialog(page).getByRole('button', { name: 'Go to sign in' }).click()
  await enterPassword(page)
  await expect(page.getByTestId('two-factor-code')).toBeVisible()
})

test('if the login ends during an edit, you sign in over the editor and lose nothing', async ({ page }) => {
  await page.goto('/')
  await signIn(page)
  await page.getByTestId('search-result-item').first().click()
  await page.getByTestId('edit-event-button').click()
  await page.getByTestId('edit-event-title-input').fill('Half-finished')
  await expireAccessToken(page)
  server.loginEnded = true

  await page.getByTestId('submit-event-button').click()
  await expect(page.getByTestId('login-ended')).toBeVisible()
  expect(server.createAuth).toEqual([])

  await enterPassword(page)
  await page.getByTestId('two-factor-code').fill(CODE)
  await dialog(page).getByRole('button', { name: 'Sign in' }).click()
  await expect(dialog(page)).toHaveCount(0)
  await expect(page.getByTestId('edit-event-title-input')).toHaveValue('Half-finished')
  await page.getByTestId('submit-event-button').click()
  await expect.poll(() => server.createAuth).toEqual(['Bearer access'])
})
