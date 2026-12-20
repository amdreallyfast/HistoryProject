import { test, expect, Page } from '@playwright/test'
import fixtureEvents from './fixtures/events.json' with { type: 'json' }
import { FIXTURE_PNG_BASE64 } from './fixtures/fixtureImage'
import { EVENT_LIST } from './fixtures/apiRoutes'

// The globe renders on demand (claudePlans/13): an idle globe draws no frames, and input or
// app-state changes draw again. Uses window.__globeTest.frameCount (GlobeTestHook).

declare global {
  interface Window {
    __globeTest?: { frameCount(): number }
  }
}

const frames = (page: Page) => page.evaluate(() => window.__globeTest!.frameCount())

async function idleFrames(page: Page, ms = 1000) {
  await page.waitForTimeout(400) // let damping and any pending redraw settle
  const before = await frames(page)
  await page.waitForTimeout(ms)
  return (await frames(page)) - before
}

async function canvasCenter(page: Page) {
  const box = (await page.locator('canvas').boundingBox())!
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
}

test.beforeEach(async ({ page }) => {
  await page.route(EVENT_LIST, (r) =>
    r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(fixtureEvents) }))
  await page.route('**/api/HistoricalEvent/GetAllRevisions/**', (r) =>
    r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(fixtureEvents) }))
  await page.route('**/api/HistoricalEvent/GetImage/**', (r) =>
    r.fulfill({ status: 200, contentType: 'image/png', body: Buffer.from(FIXTURE_PNG_BASE64, 'base64') }))
  await page.goto('/')
  await page.waitForFunction(() => window.__globeTest !== undefined)
})

test('an idle globe draws no frames; moving the mouse over it draws again', async ({ page }) => {
  // Cursor parked off the canvas.
  await page.mouse.move(2, 2)
  await expect.poll(() => idleFrames(page, 600), { timeout: 15000 }).toBe(0)

  const c = await canvasCenter(page)
  const before = await frames(page)
  await page.mouse.move(c.x, c.y, { steps: 5 })
  await page.mouse.move(c.x + 40, c.y + 20, { steps: 5 })
  await expect.poll(() => frames(page)).toBeGreaterThan(before)
})

test('rotating draws frames, then it goes idle again', async ({ page }) => {
  const c = await canvasCenter(page)
  await page.mouse.move(c.x, c.y)
  const before = await frames(page)
  await page.mouse.down()
  await page.mouse.move(c.x + 120, c.y, { steps: 10 })
  await page.mouse.up()
  expect(await frames(page)).toBeGreaterThan(before)
  await page.mouse.move(2, 2)
  // OrbitControls damping winds down per frame, so under load (slow software frames) it takes
  // longer in wall time: wait for idle rather than a fixed delay.
  await expect.poll(() => idleFrames(page, 600), { timeout: 15000 }).toBe(0)
})

test('selecting an event draws, and edit mode is idle too', async ({ page }) => {
  await page.mouse.move(2, 2)
  await idleFrames(page, 300)
  const before = await frames(page)
  await page.getByTestId('search-button').click()
  await page.getByTestId('search-result-item').first().click()
  await expect.poll(() => frames(page)).toBeGreaterThan(before)

  await page.getByTestId('edit-event-button').click()
  await expect(page.getByPlaceholder('Title', { exact: true })).toBeVisible()
  await page.mouse.move(2, 2)
  await expect.poll(() => idleFrames(page, 600), { timeout: 15000 }).toBe(0)
})
