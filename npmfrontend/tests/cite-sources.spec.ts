import { test, expect, type Page } from '@playwright/test'
import fixtureEvents from './fixtures/events.json' with { type: 'json' }
import { EVENT_LIST } from './fixtures/apiRoutes'
import { citeSource, mockSourceSearch, mockSupport, source } from './fixtures/sources'

// Sources are cited by searching the source events, and only so (claudePlans/17). Entering a
// missing one on the way is in drafts.spec.ts.

const submit = (page: Page) => page.getByTestId('submit-event-button')
const cards = (page: Page) => page.getByTestId('source-card-title')
const results = (page: Page) => page.getByTestId('source-search-result')
const search = (page: Page) => page.getByLabel('Search sources')

const lives = source('lives', 'Lives of the Caesars', 121, { Authors: ['Suetonius'], ISBN: '9780306406157' })
const plutarch = source('plutarch', 'Parallel Lives', 100, { Authors: ['Plutarch'] })

async function open(page: Page, event: object) {
  let posted: any = null
  await page.route(EVENT_LIST, (r) => r.fulfill({ json: [event] }))
  await page.route('**/api/HistoricalEvent/GetAllRevisions/**', (r) => {
    const id = r.request().url().split('/').pop()
    return r.fulfill({ json: [id === 'lives'
      ? { ...fixtureEvents[0], EventId: 'lives', Title: lives.Title, Citations: [] }
      : posted ? { ...posted, Revision: 2, Citations: [{ ...posted.Citations[0], Source: lives }] } : event] })
  })
  await page.route('**/api/HistoricalEvent/GetImage/**', (r) => r.fulfill({ status: 404 }))
  await page.route('**/api/HistoricalEvent/Create', (r) => {
    posted = r.request().postDataJSON()
    return r.fulfill({ json: { Id: 'x', EventImageId: null } })
  })
  await mockSupport(page, [lives], {})
  await mockSourceSearch(page, [lives, plutarch, source('test-event-1', 'Lives in this very event', 100)])
  await page.goto('/')
  await page.getByTestId('search-result-item').first().click()
  return () => posted
}
const edit = (page: Page) => page.getByTestId('edit-event-button').click()

const plainEvent = { ...fixtureEvents[0], EventIsCreationOfSource: false, SourceRecord: null, Citations: [] }

test('a source is found by title or author, cited, and opened from the event', async ({ page }) => {
  const posted = await open(page, plainEvent)
  await edit(page)
  await page.getByTestId('add-source-button').click()
  await expect(search(page)).toBeFocused()
  await expect(results(page)).toHaveCount(2) // everything but the event itself
  await search(page).fill('suetonius')
  await expect(results(page)).toHaveText(['Lives of the CaesarsSuetonius · 121'])
  await results(page).click()
  await expect(cards(page)).toHaveText(['Lives of the Caesars'])
  await expect(search(page)).toHaveCount(0)
  await page.getByLabel('Where in source').fill('Caesar 82')

  // The same source can't be added twice.
  await page.getByTestId('add-source-button').click()
  await expect(results(page).filter({ hasText: 'Already added' })).toBeDisabled()
  await page.getByRole('button', { name: 'Close source search' }).click()

  await submit(page).click()
  await expect.poll(posted).not.toBeNull()
  expect(posted().Citations).toEqual([{ SourceEventId: 'lives', Link: 'SupportedBy', Where: 'Caesar 82', OrderIndex: 0 }])
  expect(posted()).not.toHaveProperty('Sources')

  const cited = page.getByTestId('cited-source')
  await expect(cited).toContainText('Suetonius, Lives of the Caesars, Caesar 82Modern work · 121')
  await cited.click()
  await page.getByRole('button', { name: 'Open its page' }).click()
  await expect(page.getByTestId('details-event-title')).toHaveText('Lives of the Caesars')
})

test('a source typed in before is shown as not linked, and found by its title', async ({ page }) => {
  await open(page, { ...plainEvent, Sources: [{
    Title: 'Lives of the Caesars', ISBN: null, Where: 'ch. 3', Authors: [{ Name: 'Suetonius' }],
    PublicationLBYear: 121, PublicationLBMonth: null, PublicationLBDay: null,
    PublicationUBYear: 121, PublicationUBMonth: null, PublicationUBDay: null,
  }] })
  await expect(page.getByText('Not linked to a source event')).toBeVisible()

  await edit(page)
  await expect(page.getByText('Must have at least one source')).toBeVisible()
  await page.getByRole('button', { name: 'Find', exact: true }).click()
  await expect(search(page)).toHaveValue('Lives of the Caesars')
  await results(page).click()
  await expect(cards(page)).toHaveText(['Lives of the Caesars'])
  await expect(page.getByLabel('Where in source')).toHaveValue('ch. 3')
  await expect(page.getByTestId('typed-sources')).toHaveCount(0)
  await expect(submit(page)).toBeEnabled()
})

test('entering an ISBN that another source has points to that source', async ({ page }) => {
  await open(page, fixtureEvents[0])
  await edit(page)
  await page.getByLabel('No ISBN available').uncheck()
  await page.getByTestId('edit-isbn-input').fill('978-0-306-40615-7')
  await expect(page.getByTestId('same-isbn')).toContainText('Lives of the Caesars')
  await expect(submit(page)).toBeEnabled() // a warning only
  await page.getByRole('button', { name: 'Open it' }).click()
  await page.getByRole('button', { name: 'Discard', exact: true }).click()
  await expect(page.getByTestId('details-event-title')).toHaveText('Lives of the Caesars')
})

test('a failed search says so and can be tried again', async ({ page }) => {
  await open(page, plainEvent)
  let fail = true
  await page.route('**/api/HistoricalEvent/SearchSources**', (r) => fail ? r.fulfill({ status: 500 }) : r.fallback())
  await edit(page)
  await page.getByTestId('add-source-button').click()
  await expect(page.getByText('Searching sources failed: 500')).toBeVisible()
  fail = false
  await page.getByRole('button', { name: 'Try again' }).click()
  await expect(results(page)).toHaveCount(2)
})

// Regression: a new event once showed the sources of the event edited before it.
test('a new event starts with no sources after cancelling one that had a source', async ({ page }) => {
  await open(page, plainEvent)
  await page.getByTestId('close-details-button').click()
  await page.waitForFunction(() => window.__globeTest !== undefined)
  const startNewEvent = async () => {
    await page.getByRole('button', { name: 'Create New Event' }).click()
    const at = (await page.evaluate(() => window.__globeTest!.latLongClientXY(40, 20)))!
    await page.mouse.click(at.x, at.y)
    await expect(submit(page)).toBeVisible()
  }
  await startNewEvent()
  await citeSource(page, 'Parallel Lives')
  await page.getByRole('button', { name: 'Cancel' }).click()
  await page.getByRole('button', { name: 'Discard' }).click()
  await startNewEvent()
  await expect(cards(page)).toHaveCount(0)
})
