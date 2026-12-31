import { test, expect, type Page } from '@playwright/test'
import fixtureEvents from './fixtures/events.json' with { type: 'json' }
import { EVENT_LIST } from './fixtures/apiRoutes'

// An event that is the creation of a source: it has an ISBN (or says it has none) and authors,
// and needs no source of its own (claudePlans/17).

const json = (body: unknown) => ({ status: 200, contentType: 'application/json', body: JSON.stringify(body) })
const submit = (page: Page) => page.getByTestId('submit-event-button')
const isSource = (page: Page) => page.getByLabel('This event is the creation of a record')
const isbn = (page: Page) => page.getByTestId('edit-isbn-input')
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
  const posted = await openEditor(page, { ...fixtureEvents[0], EventIsCreationOfSource: false, NoIsbnAvailable: false })
  await expect(isbn(page)).toHaveCount(0)
  await page.getByRole('button', { name: 'Remove source' }).click()
  await expect(page.getByText('Must have at least one source')).toBeVisible()

  await isSource(page).check()
  await expect(page.getByText('Must have at least one source')).toHaveCount(0)
  await expect(page.getByTestId('edit-type-section')).toHaveClass(/edit-section-invalid/)
  await expect(isbn(page)).toHaveAttribute('aria-invalid', 'true')
  await expect(submit(page)).toBeDisabled()

  await isbn(page).fill('978-0-306-40615-8')
  await expect(page.getByText('Not a valid ISBN')).toBeVisible()
  await isbn(page).fill('978-0-306-40615-7')
  await expect(isbn(page)).toHaveAttribute('aria-invalid', 'false')

  await addAuthor(page).pressSequentially('Miriam Griffin')
  await addAuthor(page).press('Enter')
  await addAuthor(page).pressSequentially('Added By Leaving')
  await submit(page).click()

  await expect.poll(posted).not.toBeNull()
  expect(posted()).toMatchObject({
    EventIsCreationOfSource: true, ISBN: '9780306406157', NoIsbnAvailable: false, Citations: [],
    SourceAuthors: [{ Name: 'Miriam Griffin', OrderIndex: 0 }, { Name: 'Added By Leaving', OrderIndex: 1 }],
  })
  await expect(page.getByText('Miriam Griffin, Added By Leaving')).toBeVisible()
  await expect(page.getByText('978-0-306-40615-7')).toBeVisible() // stored without its dashes
  await page.getByTestId('edit-event-button').click()
  await expect(isbn(page)).toHaveValue('978-0-306-40615-7')
  await expect(submit(page)).toBeDisabled() // nothing changed
})

test('"No ISBN available" hides the ISBN, and unchecking it brings a typed one back', async ({ page }) => {
  const posted = await openEditor(page, { ...fixtureEvents[0], NoIsbnAvailable: false })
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
  expect(posted()).toMatchObject({ ISBN: null, NoIsbnAvailable: true })
  await expect(page.getByText('None available')).toBeVisible()
})

test('unchecking "creation of a record" sends no source details', async ({ page }) => {
  const posted = await openEditor(page, {
    ...fixtureEvents[0], ISBN: '9780306406157', NoIsbnAvailable: false, SourceAuthors: [{ Name: 'A', OrderIndex: 0 }],
  })
  await expect(submit(page)).toBeDisabled() // nothing changed
  await isSource(page).uncheck()
  await submit(page).click()
  await expect.poll(posted).not.toBeNull()
  expect(posted().EventIsCreationOfSource).toBe(false)
  expect(posted()).not.toHaveProperty('ISBN')
  expect(posted()).not.toHaveProperty('SourceAuthors')
})
