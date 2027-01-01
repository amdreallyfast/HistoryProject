import { test, expect } from '@playwright/test'
import fixtureEvents from './fixtures/events.json' with { type: 'json' }
import { EVENT_LIST } from './fixtures/apiRoutes'

// The search flow's only backend call is GET .../api/HistoricalEvent/GetRandom/100
// (src/api/historyEventApi.js -> getRandom). Intercept it at the network layer
// so neither the WebAPI nor a database needs to run.
test.beforeEach(async ({ page }) => {
  await page.route(EVENT_LIST, (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(fixtureEvents),
    })
  )
  await page.goto('/')
})

test('search form is visible on load', async ({ page }) => {
  await expect(page.getByTestId('search-input')).toBeVisible()
  await expect(page.getByTestId('search-button')).toBeVisible()
})

test('clicking Search returns results', async ({ page }) => {
  await page.getByTestId('search-button').click()
  await expect(page.getByTestId('search-result-item').first()).toBeVisible()
})

test('empty search still loads results without crashing', async ({ page }) => {
  // The current implementation ignores the text box and always loads 100 random events,
  // so an empty search should surface results rather than error out.
  await page.getByTestId('search-button').click()
  await expect(page.getByTestId('search-result-item')).toHaveCount(fixtureEvents.length)
})

test('result items show the event title', async ({ page }) => {
  await page.getByTestId('search-button').click()
  await expect(page.getByTestId('search-result-title').first()).toHaveText('Test Event One')
})

test('clicking a result shows the event in the details panel', async ({ page }) => {
  await page.getByTestId('search-button').click()
  await page.getByTestId('search-result-item').first().click()
  await expect(page.getByTestId('details-event-title')).toHaveText('Test Event One')
})

test('Search asks for 100 random events; Shuffle asks again', async ({ page }) => {
  // Let the startup load finish first, then count only what Search and Shuffle ask for.
  await expect(page.getByTestId('search-button')).toHaveText('Search')
  const calls: string[] = []
  page.on('request', (r) => { if (r.url().includes('/api/HistoricalEvent/Get')) calls.push(new URL(r.url()).pathname) })
  await page.getByTestId('search-button').click()
  await expect(page.getByTestId('search-result-item').first()).toBeVisible()
  await expect(page.getByTestId('search-result-count')).toHaveText(`${fixtureEvents.length} random events`)
  await page.getByTestId('shuffle-button').click()
  await expect.poll(() => calls.filter((c) => c.endsWith('/GetRandom/100')).length).toBe(2)
  expect(calls.some((c) => c.endsWith('/GetFirst100'))).toBe(false)
})

test('each result has a color swatch and its year', async ({ page }) => {
  await page.getByTestId('search-button').click()
  const row = page.getByTestId('search-result-item').first()
  await expect(row).toContainText('100–200')
  await expect(row.getByTestId('search-result-swatch')).toHaveCSS('background-color', 'rgb(108, 184, 255)')
})

test('a random sample loads on startup, with a loading indicator meanwhile', async ({ page }) => {
  let release: () => void = () => {}
  const held = new Promise<void>((r) => { release = r })
  let calls = 0
  await page.unrouteAll()
  await page.route(EVENT_LIST, async (route) => {
    calls++
    await held
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(fixtureEvents) })
  })
  await page.goto('/')
  // No click: the startup load is in flight.
  await expect(page.getByTestId('search-loading')).toBeVisible()
  await expect(page.getByTestId('search-button')).toBeDisabled()
  await expect(page.getByTestId('search-button')).toHaveText('Loading…')
  release()
  await expect(page.getByTestId('search-result-item').first()).toBeVisible()
  await expect(page.getByTestId('search-loading')).toHaveCount(0)
  await expect(page.getByTestId('search-button')).toHaveText('Search')
  expect(calls).toBeGreaterThanOrEqual(1)
})
