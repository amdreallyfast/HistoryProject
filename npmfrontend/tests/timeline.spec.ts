import { test, expect } from '@playwright/test'
import fixtureEvents from './fixtures/events.json' with { type: 'json' }
import { FIXTURE_PNG_BASE64 } from './fixtures/fixtureImage'
import { EVENT_LIST } from './fixtures/apiRoutes'

// Timeline panel (claudePlans/13): a colored block per loaded event, overlapping events in
// separate rows, clicking a block selects the event like clicking its search row.

const base = fixtureEvents[0]
const ev = (n: number, title: string, from: number, to: number) => ({
  ...base,
  Id: `00000000-0000-0000-0000-0000000000${10 + n}`,
  EventId: `10000000-0000-0000-0000-0000000000${10 + n}`,
  Title: title, LBYear: from, UBYear: to,
})
// 1702-1740 and 1750-1770 share a row; 1720-1780 overlaps both; 1762 overlaps 1720-1780 and
// 1750-1770, so it needs a third row. 1410-1460 stands apart.
const EVENTS = [
  ev(1, 'African Shape', 1410, 1460),
  ev(2, 'Big picture', 1702, 1740),
  ev(3, 'Brazil Event', 1720, 1780),
  ev(4, 'Washing machine', 1762, 1762),
  ev(5, 'Northern route', 1750, 1770),
]

test.beforeEach(async ({ page }) => {
  await page.route(EVENT_LIST, (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(EVENTS) }))
  await page.route('**/api/HistoricalEvent/GetAllRevisions/**', (r) => {
    const id = r.request().url().split('/').pop()
    r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(EVENTS.filter((e) => e.EventId === id)) })
  })
  await page.route('**/api/HistoricalEvent/GetImage/**', (r) =>
    r.fulfill({ status: 200, contentType: 'image/png', body: Buffer.from(FIXTURE_PNG_BASE64, 'base64') }))
  await page.goto('/')
})

test('while nothing is loaded the timeline invites a search', async ({ page }) => {
  // Events load on startup; make that load fail so nothing is loaded.
  await page.unroute(EVENT_LIST)
  await page.route(EVENT_LIST, (r) => r.fulfill({ status: 500, body: 'down' }))
  await page.reload()
  await expect(page.getByText('Search to see events on the timeline.')).toBeVisible()
  await expect(page.getByTestId('timeline-block')).toHaveCount(0)
})

test('one block per event, in its search color, overlapping events stacked', async ({ page }) => {
  await page.getByTestId('search-button').click()
  const blocks = page.getByTestId('timeline-block')
  await expect(blocks).toHaveCount(5)
  await expect(page.getByTestId('timeline-summary')).toHaveText('5 events · 3 rows where they overlap')

  const rowOf = async (name: string) => page.getByRole('button', { name: new RegExp(`^${name},`) }).getAttribute('data-row')
  expect(await rowOf('African Shape')).toBe('0')
  expect(await rowOf('Big picture')).toBe('0')
  expect(await rowOf('Brazil Event')).toBe('1')
  expect(await rowOf('Northern route')).toBe('0')
  expect(await rowOf('Washing machine')).toBe('2')

  // Same color as the search row's swatch.
  const swatch = page.getByTestId('search-result-item').filter({ hasText: 'Brazil Event' }).getByTestId('search-result-swatch')
  const swatchColor = await swatch.evaluate((el) => getComputedStyle(el).backgroundColor)
  await expect(page.getByRole('button', { name: /^Brazil Event,/ })).toHaveCSS('background-color', swatchColor)
})

test('clicking a block selects the event and rings the block', async ({ page }) => {
  await page.getByTestId('search-button').click()
  const block = page.getByRole('button', { name: /^Brazil Event,/ })
  await block.click()
  await expect(page.getByTestId('details-event-title')).toHaveText('Brazil Event')
  await expect(block).toHaveAttribute('aria-current', 'true')
  await expect(page.getByTestId('search-result-item').filter({ hasText: 'Brazil Event' })).toHaveAttribute('aria-current', 'true')
})

test('the timeline never takes more than a quarter of the screen', async ({ page }) => {
  // 12 events all overlapping: 12 rows would be ~230px; the panel caps at 25vh and scrolls.
  const many = Array.from({ length: 12 }, (_, i) => ev(20 + i, `Overlap ${i}`, 1700 + i, 1800))
  await page.unroute(EVENT_LIST)
  await page.route(EVENT_LIST, (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(many) }))
  await page.getByTestId('search-button').click()
  await expect(page.getByTestId('timeline-block')).toHaveCount(12)
  const box = (await page.getByRole('region', { name: 'Timeline' }).boundingBox())!
  expect(box.height).toBeLessThanOrEqual(page.viewportSize()!.height * 0.25 + 1)
})
