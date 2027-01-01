import { test, expect, type Page } from '@playwright/test'
import fixtureEvents from './fixtures/events.json' with { type: 'json' }
import { EVENT_LIST } from './fixtures/apiRoutes'
import { citeSource, mockSourceSearch, source, type Source } from './fixtures/sources'

// One saved draft per account (claudePlans/17). The mock keeps the draft like the backend does,
// so a reload finds it again.

const card = (page: Page) => page.getByTestId('draft-card')
const title = (page: Page) => page.getByTestId('edit-event-title-input')
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const closeX = (page: Page) => page.getByTestId('close-details-button')
const submit = (page: Page) => page.getByTestId('submit-event-button')

type Draft = { Version: string, Title: string | null, SavedAt: string, Content: string, ImageBinary: string | null, EventId: string }
let draft: Draft | null
let newerRevision: object | null
let saves: number
let created: any
let sources: Source[]

async function open(page: Page) {
  await page.goto('/')
  await page.waitForFunction(() => window.__globeTest !== undefined)
}

test.beforeEach(async ({ page }) => {
  draft = null; newerRevision = null; saves = 0; created = null
  sources = [source('lives', 'Lives', 200, { Authors: ['Suetonius'] })]
  await mockSourceSearch(page, sources)
  const summary = () => ({ Version: draft!.Version, Title: draft!.Title, SavedAt: draft!.SavedAt })
  await page.route(EVENT_LIST, (r) => r.fulfill({ json: fixtureEvents }))
  await page.route('**/api/HistoricalEvent/GetAllRevisions/**', (r) =>
    r.fulfill({ json: [created && r.request().url().endsWith(created.EventId) ? { ...created, Revision: 2 } : fixtureEvents[0]] }))
  await page.route('**/api/HistoricalEvent/GetImage/**', (r) => r.fulfill({ status: 404 }))
  await page.route('**/api/HistoricalEvent/Create', (r) => {
    created = r.request().postDataJSON()
    return r.fulfill({ json: { Id: 'x', EventImageId: null } })
  })
  await page.route('**/api/Draft**', (r) => {
    const request = r.request()
    if (request.method() === 'GET') return draft ? r.fulfill({ json: summary() }) : r.fulfill({ status: 204 })
    const body = request.postDataJSON()
    if (draft && body.Replaces !== draft.Version) return r.fulfill({ status: 409, json: summary() })
    draft = { ...body, Version: `v${++saves}`, SavedAt: '2026-12-31T20:00:00+00:00' }
    return r.fulfill({ json: summary() })
  })
  await page.route('**/api/Draft/*', (r) => {
    if (r.request().method() === 'DELETE') {
      if (draft && r.request().url().endsWith(draft.Version)) draft = null
      return r.fulfill({ status: 204 })
    }
    return r.fulfill({ json: { ...draft, NewerRevision: newerRevision } })
  })
})

async function startNewEvent(page: Page, name: string) {
  await button(page, 'Create New Event').click()
  await startAt(page, 40, 12.5)
  await title(page).fill(name)
}

async function startAt(page: Page, lat: number, long: number) {
  const at = (await page.evaluate(([lat, long]) => window.__globeTest!.latLongClientXY(lat, long), [lat, long]))!
  await page.mouse.click(at.x, at.y)
}

test('an unfinished event is saved, survives a reload, and is resumed and submitted', async ({ page }) => {
  await open(page)
  await expect(card(page)).toHaveCount(0)
  await startNewEvent(page, 'Half an event')
  await citeSource(page, 'Lives')
  await page.getByLabel('Where in source').fill('Caesar 82')
  await expect(submit(page)).toBeDisabled()
  await button(page, 'Save draft').click()
  await expect(page.getByTestId('draft-status')).toContainText('Draft saved')
  await expect(button(page, 'Save draft')).toBeDisabled()
  const pin = JSON.parse(draft!.Content).primaryLoc
  await closeX(page).click() // everything is in the draft, so nothing to ask
  await expect(card(page)).toContainText('Half an event')

  await open(page)
  await button(page, 'Resume draft').click()
  await expect(title(page)).toHaveValue('Half an event')
  await expect(page.getByTestId('source-card')).toContainText('LivesSuetonius · 200')
  await expect(page.getByLabel('Where in source')).toHaveValue('Caesar 82')
  await expect(button(page, 'Save draft')).toBeDisabled()

  await page.getByTestId('edit-tag-input').fill('rome')
  await page.getByTestId('edit-tag-input').press('Enter')
  await page.getByPlaceholder(/^Summary/).fill('Done now')
  for (const bound of ['earliest', 'latest']) {
    await page.getByTestId(`event-${bound}-subsection`).getByRole('textbox').first().fill('100')
  }
  await submit(page).click()
  await expect(page.getByTestId('details-event-title')).toHaveText('Half an event')
  expect(created.SpecificLocation).toMatchObject({ Latitude: pin.lat, Longitude: pin.long })
  expect(created.Citations).toEqual([{ SourceEventId: 'lives', Link: 'SupportedBy', Where: 'Caesar 82', OrderIndex: 0 }])
  await expect.poll(() => draft).toBeNull()
  await closeX(page).click()
  await expect(button(page, 'Create New Event')).toBeVisible()
  await expect(card(page)).toHaveCount(0)
})

test('saving over another draft asks first', async ({ page }) => {
  await open(page)
  await startNewEvent(page, 'First')
  await button(page, 'Save draft').click()
  await expect(page.getByTestId('draft-status')).toBeVisible()
  await closeX(page).click()

  await startNewEvent(page, 'Second')
  const prompt = page.getByTestId('replace-draft-prompt')
  await button(page, 'Save draft').click()
  await expect(prompt).toContainText('"First"')
  await expect(button(page, 'Keep the old draft')).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(prompt).toHaveCount(0)
  expect(draft!.Title).toBe('First')

  // From the discard prompt, replacing also goes on to leave the editor.
  await closeX(page).click()
  await page.getByTestId('discard-prompt').getByRole('button', { name: 'Save draft' }).click()
  await prompt.getByRole('button', { name: 'Replace' }).click()
  await expect(card(page)).toContainText('Second')
})

test('a source missing from the search is entered while the event waits as a draft', async ({ page }) => {
  await open(page)
  await startNewEvent(page, 'Ides of March')
  await citeSource(page, 'Lives')
  await page.getByTestId('add-source-button').click()
  await page.getByLabel('Search sources').fill('Moralia')
  await expect(page.getByText('No source found.')).toBeVisible()
  await button(page, 'Not listed? Enter a new source').click()

  await expect(page.getByText('Your draft "Ides of March" is saved.')).toBeVisible()
  await startAt(page, 38, 20)
  await expect(page.getByTestId('source-for-draft')).toContainText('"Ides of March"')
  await expect(page.getByLabel('This event is the creation of a record')).toBeChecked()
  await page.getByTestId('edit-source-title-input').fill('Moralia')
  await page.getByTestId('edit-tag-input').fill('book')
  await page.getByTestId('edit-tag-input').press('Enter')
  await page.getByPlaceholder(/^Summary/).fill('Essays')
  await page.getByTestId('event-exact-date-checkbox').check()
  await page.getByTestId('event-earliest-subsection').getByRole('textbox').first().fill('100')
  await page.getByLabel('No ISBN available').check()
  await page.getByTestId('edit-check-at-input').fill('Library')
  await submit(page).click()

  await expect(page.getByTestId('details-event-title')).toHaveText('Publication of "Moralia"')
  expect(draft!.Title).toBe('Ides of March')
  await button(page, 'Return to draft').click()
  await expect(title(page)).toHaveValue('Ides of March')
  await expect(page.getByTestId('source-card-title')).toHaveText(['Lives', 'Moralia'])
  await expect(button(page, 'Save draft')).toBeEnabled()
  await expect(page.getByTestId('return-to-draft')).toHaveCount(0)
})

test('leaving with edits made after the last save asks, and Discard keeps the saved draft', async ({ page }) => {
  await open(page)
  await startNewEvent(page, 'Saved')
  await button(page, 'Save draft').click()
  await expect(page.getByTestId('draft-status')).toBeVisible()
  await title(page).fill('Saved and changed')
  await closeX(page).click()
  await expect(page.getByTestId('discard-prompt')).toContainText('The saved draft stays')
  await page.getByTestId('discard-prompt').getByRole('button', { name: 'Discard', exact: true }).click()
  await expect(card(page)).toContainText('Saved')
  await expect(card(page)).not.toContainText('changed')
})

test('a draft is discarded only after confirming', async ({ page }) => {
  await open(page)
  await startNewEvent(page, 'Unwanted')
  await button(page, 'Save draft').click()
  await expect(page.getByTestId('draft-status')).toBeVisible()
  await closeX(page).click()
  await button(page, 'Discard').click()
  await button(page, 'Keep').click()
  await expect(button(page, 'Resume draft')).toBeVisible()
  await button(page, 'Discard').click()
  await button(page, 'Discard').click()
  await expect(card(page)).toHaveCount(0)
  expect(draft).toBeNull()
})

test('a draft edit of an existing event says when a newer revision exists', async ({ page }) => {
  await open(page)
  await page.getByTestId('search-result-item').first().click()
  await page.getByTestId('edit-event-button').click()
  await title(page).fill('Better title')
  await button(page, 'Save draft').click()
  await expect(page.getByTestId('draft-status')).toBeVisible()
  await expect(page.getByTestId('draft-newer-revision')).toHaveCount(0)

  newerRevision = { Revision: 2, RevisionAuthor: 'Someone' }
  await open(page)
  await button(page, 'Resume draft').click()
  await expect(page.getByTestId('draft-newer-revision')).toContainText('Someone submitted revision 2')
  await expect(title(page)).toHaveValue('Better title')
  await expect(submit(page)).toBeEnabled()
})

test('a failed save keeps the editor open and says why', async ({ page }) => {
  await page.route('**/api/Draft', (r) => r.request().method() === 'PUT' ? r.fulfill({ status: 500, body: 'boom' }) : r.fallback())
  await open(page)
  await startNewEvent(page, 'Precious')
  await button(page, 'Save draft').click()
  await expect(page.getByTestId('draft-error')).toContainText('500')
  await expect(title(page)).toHaveValue('Precious')
  await expect(button(page, 'Save draft')).toBeEnabled()
})
