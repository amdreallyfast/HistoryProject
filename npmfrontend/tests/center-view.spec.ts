import { test, expect, Page } from '@playwright/test'
import fixtureEvents from './fixtures/events.json' with { type: 'json' }
import { EVENT_LIST } from './fixtures/apiRoutes'

// The globe turns to an event's pin when the event is picked in the search results or on the
// timeline, or opened as a source, or when the "Where" heading is clicked. Clicking it on the globe doesn't.

const event = (id: string, title: string, Latitude: number, Longitude: number) => ({
  ...structuredClone(fixtureEvents[0]),
  Id: id, EventId: id, Title: title, Region: [],
  SpecificLocation: { Id: id, Latitude, Longitude },
})
const ROME = event('11111111-1111-4111-8111-111111111111', 'In Rome', 41.89, 12.49)
const NEW_HAVEN = event('22222222-2222-4222-8222-222222222222', 'In New Haven', 41.31, -72.93)

test.beforeEach(async ({ page }) => {
  await page.route(EVENT_LIST, (route) =>
    route.fulfill({ contentType: 'application/json', body: JSON.stringify([ROME, NEW_HAVEN]) }))
  await page.route('**/api/HistoricalEvent/GetAllRevisions/**', (route) =>
    route.fulfill({ contentType: 'application/json', body: JSON.stringify([route.request().url().includes(ROME.EventId) ? ROME : NEW_HAVEN]) }))
  await page.goto('/')
  await expect(page.getByTestId('search-result-item')).toHaveCount(2)
  await page.waitForFunction(() => (window as any).__globeTest)
})

const pick = (page: Page, title: string) => page.getByTestId('search-result-item').filter({ hasText: title }).click()

const view = (page: Page) => page.evaluate(() => {
  const p = (window as any).__globeTest.cameraPosition()
  const d = Math.hypot(p.x, p.y, p.z)
  return [Math.asin(p.y / d) * 180 / Math.PI, Math.atan2(p.x, p.z) * 180 / Math.PI].map((n) => Math.round(n * 10) / 10)
})
const expectView = (page: Page, e: typeof ROME) =>
  expect.poll(() => view(page)).toEqual([e.SpecificLocation.Latitude, e.SpecificLocation.Longitude].map((n) => Math.round(n * 10) / 10))

const lookAway = async (page: Page) => {
  const before = await view(page)
  const c = (await page.locator('canvas').boundingBox())!
  const [x, y] = [c.x + c.width / 2, c.y + c.height / 2]
  await page.mouse.move(x + 20, y + 60)
  await page.mouse.down()
  await page.mouse.move(x + 120, y + 60, { steps: 5 })
  await page.mouse.up()
  await expect.poll(() => view(page)).not.toEqual(before)
}

test('a quick drag on the globe keeps the event open, a click with a slight slip closes it', async ({ page }) => {
  await pick(page, 'In Rome')
  await expectView(page, ROME)
  await lookAway(page)
  await expect(page.getByTestId('details-event-title')).toHaveText('In Rome')

  const c = (await page.locator('canvas').boundingBox())!
  const [x, y] = [c.x + c.width / 2, c.y + c.height / 2 + 100]
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + 3, y + 2)
  await page.mouse.up()
  await expect(page.getByTestId('details-event-title')).toHaveCount(0)
})

test('picking an event in search centers its pin', async ({ page }) => {
  await pick(page, 'In New Haven')
  await expectView(page, NEW_HAVEN)
  await pick(page, 'In Rome')
  await expectView(page, ROME)
})

test('so does picking one after discarding an edit, but not before', async ({ page }) => {
  await pick(page, 'In Rome')
  await expectView(page, ROME)
  await page.getByTestId('edit-event-button').click()
  await page.getByTestId('edit-event-title-input').fill('Changed')

  await pick(page, 'In New Haven')
  await expect(page.getByTestId('discard-prompt')).toBeVisible()
  await expectView(page, ROME)
  await page.getByRole('button', { name: 'Discard' }).click()
  await expect(page.getByTestId('details-event-title')).toHaveText('In New Haven')
  await expectView(page, NEW_HAVEN)
})

test('the Where heading brings the view back to the pin, in display and edit mode', async ({ page }) => {
  await pick(page, 'In Rome')
  await expectView(page, ROME)
  await lookAway(page)
  await page.getByTestId('where-heading').click()
  await expectView(page, ROME)

  await page.getByTestId('edit-event-button').click()
  await lookAway(page)
  await page.getByTestId('where-heading').click()
  await expectView(page, ROME)
})

test('picking an event on the timeline centers its pin, also after discarding an edit', async ({ page }) => {
  const block = (title: string) => page.getByTestId('timeline-block').and(page.getByRole('button', { name: title }))
  await block('In New Haven').click()
  await expectView(page, NEW_HAVEN)
  await block('In Rome').click()
  await expectView(page, ROME)

  await page.getByTestId('edit-event-button').click()
  await page.getByTestId('edit-event-title-input').fill('Changed')
  await block('In New Haven').click()
  await expect(page.getByTestId('discard-prompt')).toBeVisible()
  await expectView(page, ROME)
  await page.getByRole('button', { name: 'Discard' }).click()
  await expectView(page, NEW_HAVEN)
})
