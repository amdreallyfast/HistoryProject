import { test, expect, type Page } from '@playwright/test'
import fixtureEvents from './fixtures/events.json' with { type: 'json' }
import { EVENT_LIST } from './fixtures/apiRoutes'

// Leaving the details panel (claudePlans/14): the X and Cancel, and an in-page prompt only
// when edits would be lost. The browser's own confirm() is never used.

const other = { ...fixtureEvents[0], EventId: 'other-event', Title: 'Other Event' }
const events = [fixtureEvents[0], other]
const row = (page: Page, title: string) => page.getByTestId('search-result-item').filter({ hasText: title })
const closeX = (page: Page) => page.getByTestId('close-details-button')
const prompt = (page: Page) => page.getByTestId('discard-prompt')
const titleInput = (page: Page) => page.getByTestId('edit-event-title-input')
const displayTitle = (page: Page) => page.getByTestId('details-event-title')

let browserDialogs = 0
test.beforeEach(async ({ page }) => {
  browserDialogs = 0
  page.on('dialog', (d) => { browserDialogs++; return d.dismiss() })
  await page.route(EVENT_LIST, (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(events) }))
  await page.route('**/api/HistoricalEvent/GetAllRevisions/**', (r) => {
    const id = r.request().url().split('/').pop()
    return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(events.filter((e) => e.EventId === id)) })
  })
  await page.route('**/api/HistoricalEvent/GetImage/**', (r) => r.fulfill({ status: 404 }))
  await page.goto('/')
  await page.waitForFunction(() => window.__globeTest !== undefined)
  await row(page, 'Test Event One').click()
  await expect(displayTitle(page)).toHaveText('Test Event One')
})
test.afterEach(() => expect(browserDialogs).toBe(0))

test('the X closes the displayed event', async ({ page }) => {
  await closeX(page).click()
  await expect(page.getByText('No event selected')).toBeVisible()
  await expect(row(page, 'Test Event One')).not.toHaveAttribute('aria-current', 'true')
})

for (const way of ['X', 'Cancel']) {
  const leave = (page: Page) => (way === 'X' ? closeX(page) : page.getByRole('button', { name: 'Cancel' })).click()

  test(`${way} leaves the editor at once when nothing changed`, async ({ page }) => {
    await page.getByTestId('edit-event-button').click()
    await leave(page)
    await expect(displayTitle(page)).toHaveText('Test Event One')
  })

  test(`${way} asks before losing changes`, async ({ page }) => {
    await page.getByTestId('edit-event-button').click()
    await titleInput(page).fill('Half-finished')

    await leave(page)
    await expect(prompt(page)).toBeVisible()
    await expect(page.getByRole('button', { name: 'Keep editing' })).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(prompt(page)).toHaveCount(0)
    await expect(titleInput(page)).toHaveValue('Half-finished')

    await leave(page)
    await page.getByRole('button', { name: 'Discard' }).click()
    await expect(displayTitle(page)).toHaveText('Test Event One')
  })
}

test('switching events without changes does not ask', async ({ page }) => {
  await page.getByTestId('edit-event-button').click()
  await row(page, 'Other Event').click()
  await expect(displayTitle(page)).toHaveText('Other Event')
})

for (const from of ['the list', 'the timeline']) {
  test(`switching events from ${from} with changes asks, then goes there on Discard`, async ({ page }) => {
    const goToOther = () => (from === 'the list'
      ? row(page, 'Other Event')
      : page.getByTestId('timeline-block').and(page.getByRole('button', { name: /^Other Event/ }))).click()
    await page.getByTestId('edit-event-button').click()
    await titleInput(page).fill('Half-finished')

    await goToOther()
    await page.getByRole('button', { name: 'Keep editing' }).click()
    await expect(titleInput(page)).toHaveValue('Half-finished')

    await goToOther()
    await page.getByRole('button', { name: 'Discard' }).click()
    await expect(displayTitle(page)).toHaveText('Other Event')
  })
}

test('a new event asks only once something is entered', async ({ page }) => {
  const startNew = async () => {
    await page.getByRole('button', { name: 'Create New Event' }).click()
    const at = (await page.evaluate(() => window.__globeTest!.latLongClientXY(10, 12.5)))!
    await page.mouse.click(at.x, at.y)
    await expect(titleInput(page)).toBeVisible()
  }
  await closeX(page).click()
  await startNew()
  await closeX(page).click()
  await expect(page.getByText('No event selected')).toBeVisible()

  await startNew()
  await titleInput(page).fill('Draft')
  await closeX(page).click()
  await expect(prompt(page)).toBeVisible()
})
