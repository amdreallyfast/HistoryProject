import { test, expect, type Page } from '@playwright/test'
import fixtureEvents from './fixtures/events.json' with { type: 'json' }
import { EVENT_LIST } from './fixtures/apiRoutes'

// An event that is the creation of a source: it has an ISBN (or says it has none) and authors,
// and needs no source of its own (claudePlans/17, 18).

const json = (body: unknown) => ({ status: 200, contentType: 'application/json', body: JSON.stringify(body) })
const submit = (page: Page) => page.getByTestId('submit-event-button')
const isSource = (page: Page) => page.getByLabel('This event is the creation of a record')
const isbn = (page: Page) => page.getByTestId('edit-isbn-input')
const eventTitle = (page: Page) => page.getByTestId('edit-event-title-input')
const sourceTitle = (page: Page) => page.getByTestId('edit-source-title-input')
const sourceEvent = (record: object) =>
  ({ ...fixtureEvents[0], SourceRecord: { ...fixtureEvents[0].SourceRecord, ...record } })
const addAuthor = (page: Page) => page.getByLabel('Add author')

async function openEditor(page: Page, event: object) {
  let posted: any = null
  let stored: any = event
  await page.route(EVENT_LIST, (r) => r.fulfill(json([event])))
  await page.route('**/api/HistoricalEvent/GetAllRevisions/**', (r) => r.fulfill(json([stored])))
  await page.route('**/api/HistoricalEvent/GetImage/**', (r) => r.fulfill({ status: 404 }))
  await page.route('**/api/HistoricalEvent/Create', async (r) => {
    posted = r.request().postDataJSON()
    stored = { ...posted, Revision: 2 }
    await r.fulfill(json({ Id: 'x', EventImageId: null }))
  })
  await page.goto('/')
  await page.getByTestId('search-result-item').first().click()
  await page.getByTestId('edit-event-button').click()
  await expect(submit(page)).toBeVisible()
  return () => posted
}

test('a source is entered with an ISBN and authors, and without a source of its own', async ({ page }) => {
  const posted = await openEditor(page, { ...fixtureEvents[0], EventIsCreationOfSource: false, SourceRecord: null })
  await expect(isbn(page)).toHaveCount(0)
  await page.getByRole('button', { name: 'Remove source' }).click()
  await expect(page.getByText('Must have at least one source')).toBeVisible()

  await isSource(page).check()
  // The standard title and tag, from the title typed for the event.
  await expect(eventTitle(page)).toHaveValue('Publication of "Test Event One"')
  await expect(page.getByTestId('edit-tag-text')).toHaveText(['rome', 'source'])
  await expect(page.getByText('Must have at least one source')).toHaveCount(0)
  await expect(page.getByTestId('edit-type-section')).toHaveClass(/edit-section-invalid/)
  await expect(isbn(page)).toHaveAttribute('aria-invalid', 'true')
  await expect(submit(page)).toBeDisabled()

  await isbn(page).fill('978-0-306-40615-8')
  await expect(page.getByText('Not a valid ISBN')).toBeVisible()
  await isbn(page).fill('978-0-306-40615-7')
  await expect(isbn(page)).toHaveAttribute('aria-invalid', 'false')

  await page.getByTestId('edit-check-at-input').fill('Library')
  await addAuthor(page).pressSequentially('Miriam Griffin')
  await addAuthor(page).press('Enter')
  await addAuthor(page).pressSequentially('Added By Leaving')
  await submit(page).click()

  await expect.poll(posted).not.toBeNull()
  expect(posted()).toMatchObject({
    EventIsCreationOfSource: true, Citations: [], Title: 'Publication of "Test Event One"',
    SourceRecord: {
      Title: 'Test Event One', Kind: 'Modern', ISBN: '9780306406157', NoIsbnAvailable: false, CheckAt: 'Library',
      Authors: [{ Name: 'Miriam Griffin', OrderIndex: 0 }, { Name: 'Added By Leaving', OrderIndex: 1 }],
    },
  })
  await expect(page.getByTestId('source-record')).toHaveText(
    'SourceTest Event OneModern work · Miriam Griffin, Added By LeavingCheck it yourself: ISBN 978-0-306-40615-7 · Library') // stored without its dashes
  await page.getByTestId('edit-event-button').click()
  await expect(isbn(page)).toHaveValue('978-0-306-40615-7')
  await expect(submit(page)).toBeDisabled() // nothing changed
})

test('"No ISBN available" hides the ISBN, and unchecking it brings a typed one back', async ({ page }) => {
  const posted = await openEditor(page, sourceEvent({ NoIsbnAvailable: false }))
  const noIsbn = page.getByLabel('No ISBN available')
  await expect(submit(page)).toBeDisabled()
  await isbn(page).fill('9780306406157')
  await noIsbn.check()
  await expect(isbn(page)).toHaveCount(0)
  await noIsbn.uncheck()
  await expect(isbn(page)).toHaveValue('978-0-306-40615-7') // dashes added on leaving the box

  // A hidden mistake doesn't matter.
  await isbn(page).fill('123')
  await expect(submit(page)).toBeDisabled()
  await noIsbn.check()
  await submit(page).click()
  await expect.poll(posted).not.toBeNull()
  expect(posted()).toMatchObject({ SourceRecord: { ISBN: null, NoIsbnAvailable: true } })
  await expect(page.getByText('No ISBN available')).toBeVisible()
})

test('unchecking "creation of a record" sends no source details', async ({ page }) => {
  const posted = await openEditor(page, sourceEvent({ ISBN: '9780306406157', NoIsbnAvailable: false, Authors: [{ Name: 'A', OrderIndex: 0 }] }))
  await expect(submit(page)).toBeDisabled() // nothing changed
  await isSource(page).uncheck()
  await submit(page).click()
  await expect.poll(posted).not.toBeNull()
  expect(posted().EventIsCreationOfSource).toBe(false)
  expect(posted()).not.toHaveProperty('SourceRecord')
})

test('"Create Source" starts a source, whose title and kind suggest the event title', async ({ page }) => {
  const posted = await openEditor(page, fixtureEvents[0])
  await page.getByTestId('close-details-button').click() // the editor
  await page.getByTestId('close-details-button').click()
  await page.waitForFunction(() => window.__globeTest !== undefined)
  await page.getByRole('button', { name: 'Create Source' }).click()
  await expect(page.getByText('Click on the globe where the source was created.')).toBeVisible()
  const at = (await page.evaluate(() => window.__globeTest!.latLongClientXY(40, 20)))!
  await page.mouse.click(at.x, at.y)

  await expect(isSource(page)).toBeChecked()
  await expect(page.getByTestId('edit-tag-text')).toHaveText(['source'])
  await expect(sourceTitle(page)).toHaveAttribute('placeholder', 'A Companion to Julius Caesar')
  await expect(page.getByTestId('submit-blocked')).toHaveCount(0) // nothing entered yet
  await page.getByRole('button', { name: 'Ancient text' }).click()
  await expect(sourceTitle(page)).toHaveAttribute('placeholder', 'Saturnalia')
  await expect(isbn(page)).toHaveCount(0)
  await sourceTitle(page).fill('De Mensibus')
  await expect(eventTitle(page)).toHaveValue('Writing of "De Mensibus"')
  await page.getByTestId('edit-check-at-input').fill('Paris, suppl. gr. 257')
  await page.getByPlaceholder(/^Summary/).fill('On the months')
  await page.getByTestId('event-exact-date-checkbox').check()
  await page.getByTestId('event-earliest-subsection').getByRole('textbox').first().fill('552')
  await submit(page).click()
  await expect.poll(posted).not.toBeNull()
  expect(posted()).toMatchObject({
    Title: 'Writing of "De Mensibus"', Tags: [{ Value: 'source' }],
    SourceRecord: { Title: 'De Mensibus', Kind: 'Ancient', ISBN: null, NoIsbnAvailable: false, CheckAt: 'Paris, suppl. gr. 257' },
  })
})

test('a source from before kinds existed asks for its kind when edited', async ({ page }) => {
  await openEditor(page, { ...sourceEvent({ Title: 'Saturnalia', Kind: null }), Title: 'Publication of "Saturnalia"' })
  await expect(page.getByText('Pick what kind of source this is')).toBeVisible()
  await expect(submit(page)).toBeDisabled()
  await page.getByRole('button', { name: 'Ancient text' }).click()
  await expect(eventTitle(page)).toHaveValue('Writing of "Saturnalia"')
  await expect(submit(page)).toBeEnabled()
})
