import { test, expect, type Locator, type Page } from '@playwright/test'
import fixtureEvents from './fixtures/events.json' with { type: 'json' }
import { EVENT_LIST } from './fixtures/apiRoutes'

// Whatever is wrong in the editor is red (the field, its source card, its section) and blocks
// Submit, from one shared list of rules (claudePlans/14). The rules themselves are unit-tested
// in editValidation.test.js.

const submit = (page: Page) => page.getByTestId('submit-event-button')
const blocked = (page: Page) => page.getByTestId('submit-blocked')
const card = (page: Page) => page.getByTestId('source-card')
const sourcesSection = (page: Page) => page.getByTestId('edit-sources-section')
const eventDate = (page: Page, bound: 'earliest' | 'latest', part: number) =>
  page.getByTestId(`event-${bound}-subsection`).getByRole('textbox').nth(part)
const whenSection = (page: Page) => page.locator('.edit-section').filter({ has: page.getByRole('heading', { name: 'When' }) })
const isRed = (field: Locator) => expect(field).toHaveAttribute('aria-invalid', 'true')
const notRed = (field: Locator) => expect(field).toHaveAttribute('aria-invalid', 'false')

test.beforeEach(async ({ page }) => {
  await page.route(EVENT_LIST, (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(fixtureEvents) }))
  await page.route('**/api/HistoricalEvent/GetAllRevisions/**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(fixtureEvents) }))
  await page.route('**/api/HistoricalEvent/GetImage/**', (r) => r.fulfill({ status: 404 }))
  await page.goto('/')
  await page.getByTestId('search-result-item').first().click()
  await page.getByTestId('edit-event-button').click()
  await expect(submit(page)).toBeVisible()
})

test('an untouched valid event has nothing red', async ({ page }) => {
  await expect(page.locator('.edit-section-invalid, .card-invalid, .field-invalid')).toHaveCount(0)
  await expect(blocked(page)).toHaveCount(0)
})

test('a bad date turns only that field and its section red, until fixed', async ({ page }) => {
  await eventDate(page, 'earliest', 1).fill('13')
  await isRed(eventDate(page, 'earliest', 1))
  await notRed(eventDate(page, 'earliest', 0))
  await expect(eventDate(page, 'earliest', 1)).toHaveClass(/field-invalid/)
  await expect(whenSection(page)).toHaveClass(/edit-section-invalid/)
  await expect(page.locator('.edit-section-invalid')).toHaveCount(1)
  await expect(blocked(page)).toContainText('Fix 1 problem to submit')
  await expect(submit(page)).toBeDisabled()

  await eventDate(page, 'earliest', 1).fill('2')
  await expect(page.locator('.edit-section-invalid')).toHaveCount(0)
  await expect(submit(page)).toBeEnabled()
})

test('an inverted range marks the latest date', async ({ page }) => {
  await eventDate(page, 'latest', 0).fill('50')
  await isRed(eventDate(page, 'latest', 0))
  await notRed(eventDate(page, 'earliest', 0))
  await expect(submit(page)).toBeDisabled()
})

test('a blank year blocks Submit (it used to be sent as -99999)', async ({ page }) => {
  await eventDate(page, 'earliest', 0).fill('')
  await isRed(eventDate(page, 'earliest', 0))
  await expect(submit(page)).toBeDisabled()
})

for (const field of ['title', 'summary'] as const) {
  test(`a missing ${field} blocks Submit`, async ({ page }) => {
    const input = field === 'title' ? page.getByTestId('edit-event-title-input') : page.getByPlaceholder(/^Summary/)
    await input.fill('')
    await isRed(input)
    await expect(submit(page)).toBeDisabled()
    await input.fill('Something')
    await notRed(input)
    await expect(submit(page)).toBeEnabled()
  })
}

test('a missing tag blocks Submit', async ({ page }) => {
  await page.getByTestId('edit-tag').hover()
  await page.getByTestId('remove-tag-button').click()
  await isRed(page.getByTestId('edit-tag-input'))
  await expect(submit(page)).toBeDisabled()
})

test('an event needs at least one source', async ({ page }) => {
  await page.getByLabel('This event is the creation of a record').uncheck()
  await page.getByRole('button', { name: 'Delete source' }).click()
  await expect(page.getByText('Must have at least one source')).toBeVisible()
  await expect(sourcesSection(page)).toHaveClass(/edit-section-invalid/)
  await expect(submit(page)).toBeDisabled()
})

test('a source written before the event is red: its latest date, its card and the section', async ({ page }) => {
  await page.getByTestId('add-source-button').click()
  const added = card(page).nth(1)
  await added.getByLabel('Source title').fill('Too early')
  const years = added.getByPlaceholder('YYYY', { exact: true })
  await years.nth(0).fill('40')
  await years.nth(1).fill('50')

  await expect(added.getByTestId('source-before-event-error')).toBeVisible()
  await isRed(years.nth(1))
  await notRed(years.nth(0))
  await expect(added).toHaveClass(/card-invalid/)
  await expect(card(page).nth(0)).not.toHaveClass(/card-invalid/) // the good source stays plain
  await expect(sourcesSection(page)).toHaveClass(/edit-section-invalid/)
  await expect(submit(page)).toBeDisabled()

  // Editing the EVENT's date fixes it too.
  await eventDate(page, 'earliest', 0).fill('45')
  await expect(added).not.toHaveClass(/card-invalid/)
  await expect(submit(page)).toBeEnabled()
})
