import { test, expect, type Page } from '@playwright/test'
import fixtureEvents from './fixtures/events.json' with { type: 'json' }
import { EVENT_LIST } from './fixtures/apiRoutes'

// While an event is being placed or edited, the other events' pins and regions are only scenery:
// the cursor goes through them. Reported 2026-12-31: a new event could not be placed where
// another event already was.

const PIN = { lat: 20, long: -20 } // the existing event's pin, away from its region
const REGION_MIDDLE = { lat: 40, long: 12.5 }

const existing = structuredClone(fixtureEvents[0])
existing.SpecificLocation = { Latitude: PIN.lat, Longitude: PIN.long }
existing.Region = [
  { Latitude: 30, Longitude: 0, OrderIndex: 0 },
  { Latitude: 30, Longitude: 25, OrderIndex: 1 },
  { Latitude: 50, Longitude: 25, OrderIndex: 2 },
  { Latitude: 50, Longitude: 0, OrderIndex: 3 },
]

const title = (page: Page) => page.getByTestId('edit-event-title-input')
const rows = (page: Page) => page.getByTestId('region-location-row')
const cursor = (page: Page) => page.locator('canvas').evaluate((c) => (c as HTMLCanvasElement).style.cursor)
const regionColor = (page: Page) =>
  page.evaluate((id) => (window as any).__globeTest.displayRegionColor(id), existing.EventId)

async function screenXY(page: Page, { lat, long }: { lat: number, long: number }) {
  return (await page.evaluate(([lat, long]) => window.__globeTest!.latLongClientXY(lat, long), [lat, long]))!
}

async function clickGlobe(page: Page, at: { lat: number, long: number }) {
  const { x, y } = await screenXY(page, at)
  await page.mouse.move(x, y)
  await page.waitForTimeout(150) // let the per-frame hover raycast run
  await page.mouse.click(x, y)
}

async function expectPinNear(page: Page, at: { lat: number, long: number }) {
  await expect(rows(page)).toHaveCount(1)
  const [lat, long] = (await rows(page).first().innerText()).match(/-?\d+(\.\d+)?/g)!.map(Number)
  expect(Math.abs(lat - at.lat)).toBeLessThan(1)
  expect(Math.abs(long - at.long)).toBeLessThan(1)
}

test.beforeEach(async ({ page }) => {
  for (const path of [EVENT_LIST, '**/api/HistoricalEvent/GetAllRevisions/**']) {
    await page.route(path, (r) => r.fulfill({ json: [existing] }))
  }
  await page.goto('/')
  await page.waitForFunction(() => window.__globeTest !== undefined)
  await page.getByTestId('search-button').click()
  await expect(page.getByTestId('search-result-item')).toHaveCount(1)
})

for (const [what, at] of [['region', REGION_MIDDLE], ['pin', PIN]] as const) {
  test(`a new event can be placed on another event's ${what}`, async ({ page }) => {
    await page.getByRole('button', { name: 'Create New Event', exact: true }).click()
    await clickGlobe(page, at)
    await expect(title(page)).toBeVisible()
    await expect(title(page)).toHaveValue('')
    await expectPinNear(page, at)
  })

  test(`outside placement, clicking an event's ${what} still selects it`, async ({ page }) => {
    await clickGlobe(page, at)
    await expect(page.getByTestId('edit-event-button')).toBeVisible()
  })
}

test('a pin can be dragged onto, and off, another event\'s region', async ({ page }) => {
  await page.getByRole('button', { name: 'Create New Event', exact: true }).click()
  await clickGlobe(page, { lat: 10, long: 0 })
  await expect(title(page)).toBeVisible()

  let from = { lat: 10, long: 0 }
  for (const to of [REGION_MIDDLE, { lat: 5, long: 10 }]) {
    const id = await rows(page).first().getAttribute('id')
    const start = (await page.evaluate((id) => window.__globeTest!.pinClientXY(id!), id))!
    const end = await screenXY(page, to)
    await page.mouse.move(start.x, start.y)
    await expect.poll(() => cursor(page)).toBe('grab')
    await page.mouse.down()
    await page.waitForTimeout(300) // longer than a click
    await page.mouse.move(end.x, end.y, { steps: 8 })
    await page.waitForTimeout(150)
    await page.mouse.up()
    await expect.poll(async () => (await rows(page).first().innerText())).not.toContain(`${from.lat}.`)
    const [lat, long] = (await rows(page).first().innerText()).match(/-?\d+(\.\d+)?/g)!.map(Number)
    // The pin is grabbed a little above its base and keeps that offset, so it lands near the
    // cursor, not exactly on it (the same landing points as on an empty globe).
    expect(Math.abs(lat - to.lat)).toBeLessThan(6)
    expect(Math.abs(long - to.long)).toBeLessThan(6)
    from = to
  }
})

test('another event is not highlighted under the cursor while placing', async ({ page }) => {
  const { x, y } = await screenXY(page, REGION_MIDDLE)
  const normal = await regionColor(page)
  await page.mouse.move(x, y)
  await expect.poll(() => regionColor(page)).not.toBe(normal)

  await page.getByRole('button', { name: 'Create New Event', exact: true }).click()
  await page.mouse.move(x, y)
  await page.waitForTimeout(150)
  expect(await regionColor(page)).toBe(normal)
})
