import { test, expect, type Page } from '@playwright/test'
import fixtureEvents from './fixtures/events.json' with { type: 'json' }
import gatingEvents from './fixtures/events-region-gating.json' with { type: 'json' }
import { EVENT_LIST } from './fixtures/apiRoutes'

// Location required, region optional (claudePlans/11). An event always has a primary
// location; a region is only added when the place is uncertain or covers an area.
// - New events start as a single point, with an "Add region" button.
// - Editing an event with no region must not quietly add one (it used to add the default
//   8-point ring, which also enabled Submit with no real change).
// - "Remove region" clears the ring, and the event is submitted with Region: [].

const DEFAULT_RING_POINTS = 8

const regionless = {
  ...structuredClone(fixtureEvents[0]),
  Id: '00000000-0000-0000-0000-0000000000b1',
  EventId: '00000000-0000-0000-0000-0000000000b2',
  Title: 'Point event',
  Region: [],
}

const rows = (page: Page) => page.getByTestId('region-location-row')

function trackPageErrors(page: Page) {
  const errors: string[] = []
  page.on('pageerror', (err) => errors.push(err.message))
  return errors
}

async function serveEvents(page: Page, events: unknown[]) {
  await page.route(EVENT_LIST, (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(events) })
  )
  await page.route('**/api/HistoricalEvent/GetAllRevisions/**', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(events) })
  )
}

function capturePosts(page: Page) {
  const posted: any[] = []
  page.route('**/api/HistoricalEvent/Create', async (route) => {
    posted.push(route.request().postDataJSON())
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ Id: 'x', EventImageId: null }) })
  })
  return posted
}

async function openEditFor(page: Page, title: string) {
  await page.getByTestId('search-button').click()
  await page.getByTestId('search-result-item').filter({ hasText: title }).click()
  await page.getByTestId('edit-event-button').click()
  await expect(page.getByTestId('edit-event-title-input')).toBeVisible()
}

test('a new event starts as a single point, and a region can be added and removed', async ({ page }) => {
  const errors = trackPageErrors(page)
  await serveEvents(page, [])
  await page.goto('/')
  await page.waitForFunction(() => window.__globeTest !== undefined)

  await page.getByRole('button', { name: 'Create New Event' }).click()
  const at = (await page.evaluate(() => window.__globeTest!.latLongClientXY(40, 12.5)))!
  await page.mouse.click(at.x, at.y)
  await expect(page.getByTestId('submit-event-button')).toBeVisible()

  // Just the primary location; no ring until asked for.
  await expect(rows(page)).toHaveCount(1)
  await expect(page.getByTestId('add-region-button')).toBeVisible()
  await expect(page.getByTestId('remove-region-button')).toHaveCount(0)
  await expect(page.getByTestId('subdivide-region-button')).toHaveCount(0)

  await page.getByTestId('add-region-button').click()
  await expect(rows(page)).toHaveCount(1 + DEFAULT_RING_POINTS)
  await expect(page.getByTestId('add-region-button')).toHaveCount(0)
  await expect(page.getByTestId('subdivide-region-button')).toBeVisible()

  await page.getByTestId('remove-region-button').click()
  await expect(rows(page)).toHaveCount(1)
  await expect(page.getByTestId('add-region-button')).toBeVisible()
  expect(errors).toEqual([])
})

test('editing an event with no region leaves it without one', async ({ page }) => {
  const errors = trackPageErrors(page)
  await serveEvents(page, [regionless])
  const posted = capturePosts(page)
  await page.goto('/')

  // Displays fine with no polygon.
  await page.getByTestId('search-button').click()
  await page.getByTestId('search-result-item').first().click()
  await page.getByTestId('edit-event-button').click()

  const submit = page.getByTestId('submit-event-button')
  await expect(rows(page)).toHaveCount(1)
  // No phantom default ring, so nothing has changed yet.
  await expect(submit).toBeDisabled()

  await page.getByTestId('edit-event-title-input').fill('Point event, edited')
  await submit.click()

  await expect.poll(() => posted.length).toBe(1)
  expect(posted[0].Region).toEqual([])
  expect(posted[0].SpecificLocation).toMatchObject({
    Latitude: regionless.SpecificLocation.Latitude,
    Longitude: regionless.SpecificLocation.Longitude,
  })
  expect(errors).toEqual([])
})

test('adding a region to a point event submits the ring', async ({ page }) => {
  await serveEvents(page, [regionless])
  const posted = capturePosts(page)
  await page.goto('/')
  await openEditFor(page, 'Point event')

  const submit = page.getByTestId('submit-event-button')
  await page.getByTestId('add-region-button').click()
  // Adding a region is a real change on its own.
  await expect(submit).toBeEnabled()
  await submit.click()

  await expect.poll(() => posted.length).toBe(1)
  expect(posted[0].Region).toHaveLength(DEFAULT_RING_POINTS)
})

test('removing a region submits the event with no region', async ({ page }) => {
  await serveEvents(page, fixtureEvents)
  const posted = capturePosts(page)
  await page.goto('/')
  await openEditFor(page, fixtureEvents[0].Title)

  const submit = page.getByTestId('submit-event-button')
  await expect(rows(page)).toHaveCount(1 + fixtureEvents[0].Region.length)
  await expect(submit).toBeDisabled()

  await page.getByTestId('remove-region-button').click()
  await expect(rows(page)).toHaveCount(1)
  // Removing the region is a real change on its own.
  await expect(submit).toBeEnabled()
  await submit.click()

  await expect.poll(() => posted.length).toBe(1)
  expect(posted[0].Region).toEqual([])
  expect(posted[0].SpecificLocation).not.toBeNull()
})

// The ghost of the saved region turns dull red once the region is removed in the editor,
// so it reads as "going away" instead of "still here" (reported 2026-12-16).
test('the saved-region ghost turns dull red after Remove region', async ({ page }) => {
  await serveEvents(page, fixtureEvents)
  await page.goto('/')
  await page.waitForFunction(() => window.__globeTest !== undefined)
  await openEditFor(page, fixtureEvents[0].Title)

  const eventId = fixtureEvents[0].EventId
  const ghostColor = () => page.evaluate((id) => window.__globeTest!.displayRegionColor(id), eventId)
  await expect.poll(ghostColor).toBe(0x00aaff) // selected blue while the region is being edited

  await page.getByTestId('remove-region-button').click()
  await expect.poll(ghostColor).toBe(0x8b2a2a)

  // Putting a region back returns the ghost to the normal reference color.
  await page.getByTestId('add-region-button').click()
  await expect.poll(ghostColor).toBe(0x00aaff)
})

// A broken region blocks Submit; removing it is a way out, so it must unblock Submit.
test('removing an invalid region unblocks Submit', async ({ page }) => {
  await serveEvents(page, gatingEvents)
  await page.goto('/')
  await openEditFor(page, 'Clockwise Region')

  const submit = page.getByTestId('submit-event-button')
  await page.getByTestId('edit-event-title-input').fill('Clockwise Region edited')
  await expect(submit).toBeDisabled()

  await page.getByTestId('remove-region-button').click()
  await expect(submit).toBeEnabled()
})
