import { test, expect, Page } from '@playwright/test'
import fixtureEvents from './fixtures/events.json' with { type: 'json' }
import { EVENT_LIST } from './fixtures/apiRoutes'

// Typing a pin's coordinates in the editor's "Where" list: click opens two boxes, Enter applies
// and moves the pin, Escape or going elsewhere discards.

test.beforeEach(async ({ page }) => {
  for (const url of [EVENT_LIST, '**/api/HistoricalEvent/GetAllRevisions/**']) {
    await page.route(url, (route) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(fixtureEvents) }))
  }
  await page.goto('/')
  await page.getByTestId('search-button').click()
  await page.getByTestId('search-result-item').first().click()
  await page.getByTestId('edit-event-button').click()
  await expect(page.getByPlaceholder('Title', { exact: true })).toBeVisible()
})

const row = (page: Page, i: number) => page.getByTestId('region-location-row').nth(i)
const openRow = (page: Page, i: number) => row(page, i).getByTestId('lat-long-text').click()
const lat = (page: Page) => page.getByTestId('lat-input')
const long = (page: Page) => page.getByTestId('long-input')

// How far the pin is drawn from a lat/long, in pixels. Pins stand a little off the surface, so
// this is never exactly 0.
const pinDistance = async (page: Page, i: number, at: [number, number]) => {
  const id = await row(page, i).getAttribute('id')
  return page.evaluate(([id, la, lo]) => {
    const t = (window as any).__globeTest
    const pin = t.pinClientXY(id), spot = t.latLongClientXY(la, lo)
    return pin && spot ? Math.hypot(pin.x - spot.x, pin.y - spot.y) : Infinity
  }, [id, ...at] as [string, number, number])
}

test('typing over the latitude and pressing Enter moves the event pin', async ({ page }) => {
  const { Latitude, Longitude } = fixtureEvents[0].SpecificLocation
  const target: [number, number] = [Latitude - 20, Longitude]
  const before = await pinDistance(page, 0, target)

  await openRow(page, 0)
  // Focused and highlighted, so typing replaces the value.
  await expect(lat(page)).toBeFocused()
  await page.keyboard.type(String(target[0]))
  await page.keyboard.press('Enter')

  await expect(lat(page)).toHaveCount(0)
  await expect(row(page, 0)).toContainText(`${target[0]}, ${Longitude}`)
  await expect.poll(() => pinDistance(page, 0, target)).toBeLessThan(before / 3)
  await expect(page.getByTestId('submit-event-button')).toBeEnabled()
})

test('a region point can be typed too, and Tab goes from latitude to longitude', async ({ page }) => {
  const { Latitude, Longitude } = fixtureEvents[0].Region[0]
  await openRow(page, 1)
  await page.keyboard.type(String(Latitude - 1))
  await page.keyboard.press('Tab')
  await expect(long(page)).toBeFocused()
  await page.keyboard.type(String(Longitude - 1))
  await page.keyboard.press('Enter')

  await expect(row(page, 1)).toContainText(`${Latitude - 1}, ${Longitude - 1}`)
  await expect(page.getByTestId('submit-event-button')).toBeEnabled()
})

test('an invalid value keeps the boxes open and does not move the pin', async ({ page }) => {
  await openRow(page, 0)
  await lat(page).fill('91')
  await long(page).fill('east')
  await page.keyboard.press('Enter')

  await expect(page.getByText('Latitude must be a number from -90 to 90.')).toBeVisible()
  await expect(page.getByText('Longitude must be a number from -180 to 180.')).toBeVisible()
  await expect(lat(page)).toBeFocused()
  await expect(page.getByTestId('submit-event-button')).toBeDisabled()
})

test('Escape and clicking elsewhere discard, glowing only if something was typed', async ({ page }) => {
  const original = await row(page, 0).innerText()

  // Nothing typed: closes at once.
  await openRow(page, 0)
  await page.keyboard.press('Escape')
  await expect(lat(page)).toHaveCount(0, { timeout: 300 })

  await openRow(page, 0)
  await lat(page).fill('10')
  await page.keyboard.press('Escape')
  await expect(lat(page)).toHaveClass(/discarded/)
  await expect(lat(page)).toHaveCount(0)
  expect(await row(page, 0).innerText()).toBe(original)

  await openRow(page, 0)
  await long(page).click() // still inside
  await long(page).fill('10')
  await page.locator('canvas').click({ position: { x: 5, y: 300 }, force: true })
  await expect(long(page)).toHaveClass(/discarded/)
  await expect(long(page)).toHaveCount(0)
  expect(await row(page, 0).innerText()).toBe(original)
  await expect(page.getByTestId('submit-event-button')).toBeDisabled()
})

test('clicking inside the boxes keeps the pin selected', async ({ page }) => {
  await openRow(page, 0)
  await expect(row(page, 0)).toHaveClass(/row-item-selected/)
  await long(page).click()
  await expect(row(page, 0)).toHaveClass(/row-item-selected/)
})

test('Enter without changes is not an edit', async ({ page }) => {
  await openRow(page, 0)
  await page.keyboard.press('Enter')
  await expect(lat(page)).toHaveCount(0)
  await expect(page.getByTestId('submit-event-button')).toBeDisabled()
})
