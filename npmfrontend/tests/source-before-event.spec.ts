import { test, expect, type Page } from '@playwright/test'
import { EVENT_LIST } from './fixtures/apiRoutes'
import { citeSource, mockSourceSearch, source } from './fixtures/sources'

// A source can't be written before its event happened (claudePlans/10). Rule: the event's
// earliest date must be on or before the source's latest date. Overlap is allowed, and so is
// an event that ends before the source begins.

const eventYear = (page: Page, which: 0 | 1) => page.getByPlaceholder('YYYY', { exact: true }).nth(which)
const error = (page: Page) => page.getByTestId('source-before-event-error')
const submit = (page: Page) => page.getByTestId('submit-event-button')

test.beforeEach(async ({ page }) => {
  await page.route(EVENT_LIST, (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: '[]' })
  )
  await mockSourceSearch(page, [
    source('before', 'Before', 1040, { UBYear: 1050 }),
    source('after', 'After', 1070, { UBYear: 1080 }),
    source('march', 'Only March', 1066, { LBMonth: 3, UBMonth: 3 }),
    source('year', 'Sometime that year', 1066),
  ])
  await page.goto('/')
  await page.waitForFunction(() => window.__globeTest !== undefined)
  await page.getByRole('button', { name: 'Create New Event' }).click()
  const at = (await page.evaluate(() => window.__globeTest!.latLongClientXY(40, 12.5)))!
  await page.mouse.click(at.x, at.y)
  await expect(submit(page)).toBeVisible()

  // Everything else Submit requires, so only the source's date decides it.
  await page.getByTestId('edit-event-title-input').fill('Hastings')
  await page.getByTestId('edit-tag-input').fill('battle')
  await page.getByTestId('edit-tag-input').press('Enter')
  await page.getByPlaceholder(/^Summary/).fill('A battle.')
  await eventYear(page, 0).fill('1066')
  await eventYear(page, 1).fill('1066')
})

test('a source entirely before the event shows an error and blocks Submit', async ({ page }) => {
  await citeSource(page, 'Before')

  await expect(error(page)).toBeVisible()
  // Both dates are named: "the event's earliest date" alone was misread as the source's own.
  await expect(error(page)).toContainText("latest date (1050 AD)")
  await expect(error(page)).toContainText("event's earliest date (1066 AD")
  await expect(error(page).locator('strong')).toHaveText("event's")
  await expect(submit(page)).toBeDisabled()
  await expect(page.getByTestId('source-card')).toHaveClass(/card-invalid/)

  // An event that is itself a source may cite an older one, e.g. an edition its original.
  const isSource = page.getByLabel('This event is the creation of a record')
  await isSource.check()
  await expect(error(page)).toHaveCount(0)
  await isSource.uncheck()
  await expect(error(page)).toBeVisible()

  // Moving the event earlier makes the ranges overlap, which is allowed.
  await eventYear(page, 0).fill('1045')
  await expect(error(page)).toHaveCount(0)
  await expect(submit(page)).toBeEnabled()
})

test('a source written after the event is fine', async ({ page }) => {
  await citeSource(page, 'After')

  await expect(error(page)).toHaveCount(0)
  await expect(submit(page)).toBeEnabled()
})

test('partial dates: compared by month when months are given', async ({ page }) => {
  const month = (i: number) => page.getByPlaceholder('MM', { exact: true }).nth(i)

  // Event Oct 1066; source written in Mar 1066 → before the event.
  await month(0).fill('10')
  await month(1).fill('10')
  await citeSource(page, 'Only March')
  await expect(error(page)).toBeVisible()

  // "Sometime in 1066" could be after October → allowed.
  await page.getByRole('button', { name: 'Remove source' }).click()
  await citeSource(page, 'Sometime that year')
  await expect(error(page)).toHaveCount(0)
})
