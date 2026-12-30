import { test, expect, type Page } from '@playwright/test'
import fixtureEvents from './fixtures/events.json' with { type: 'json' }
import { FIXTURE_PNG_BASE64 } from './fixtures/fixtureImage'
import { EVENT_LIST } from './fixtures/apiRoutes'

// Taking the image off an event (claudePlans/14). The fixture's image is loaded by Id only, the
// tricky case: there are no bytes in the edit state to compare, so a removal could pass for
// "unchanged" and silently keep the image through ExistingImageId.

const png = { name: 'a.png', mimeType: 'image/png', buffer: Buffer.from(FIXTURE_PNG_BASE64, 'base64') }
const preview = (page: Page) => page.getByTestId('edit-image-preview')
const remove = (page: Page) => page.getByTestId('remove-image-button')
const submit = (page: Page) => page.getByTestId('submit-event-button')
let posted: any

test.beforeEach(async ({ page }) => {
  posted = null
  await page.route(EVENT_LIST, (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(fixtureEvents) }))
  await page.route('**/api/HistoricalEvent/GetAllRevisions/**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(fixtureEvents) }))
  await page.route('**/api/HistoricalEvent/GetImage/**', (r) => r.fulfill({ status: 200, contentType: 'image/png', body: png.buffer }))
  await page.route('**/api/HistoricalEvent/Create', async (r) => {
    posted = r.request().postDataJSON()
    await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ Id: 'x', EventImageId: null }) })
  })
  await page.goto('/')
  await page.getByTestId('search-result-item').first().click()
  await page.getByTestId('edit-event-button').click()
  await expect(preview(page)).toBeVisible()
})

test('removing an image loaded by Id submits the event without any image', async ({ page }) => {
  await expect(submit(page)).toBeDisabled()
  await remove(page).click()
  await expect(preview(page)).toHaveCount(0)
  await expect(remove(page)).toHaveCount(0)
  await submit(page).click() // the removal alone counts as a change
  await expect.poll(() => posted).not.toBeNull()
  expect(posted).not.toHaveProperty('EventImage')
  expect(posted).not.toHaveProperty('ExistingImageId')
})

test('discarding the edit keeps the image', async ({ page }) => {
  await remove(page).click()
  await page.getByRole('button', { name: 'Cancel' }).click()
  await page.getByRole('button', { name: 'Discard' }).click()
  await expect(page.getByTestId('display-event-image')).toBeVisible()
})

test('the same file can be picked again after removing it', async ({ page }) => {
  await page.getByTestId('image-upload-input').setInputFiles(png)
  await remove(page).click()
  await expect(preview(page)).toHaveCount(0)
  await page.getByTestId('image-upload-input').setInputFiles(png)
  await expect(preview(page)).toBeVisible()
  await submit(page).click()
  await expect.poll(() => posted).not.toBeNull()
  expect(posted.EventImage.ImageBinary.length).toBeGreaterThan(0)
})

test('the Delete button sits on the image and turns solid on hover', async ({ page }) => {
  await expect(remove(page)).toHaveText('Delete')
  await page.mouse.move(0, 0)
  await expect(remove(page)).toHaveCSS('opacity', '0.4')
  const button = (await remove(page).boundingBox())!
  const frame = (await preview(page).locator('..').boundingBox())!
  expect(button.x).toBeGreaterThanOrEqual(frame.x)
  expect(button.y).toBeGreaterThanOrEqual(frame.y)
  expect(button.x + button.width).toBeLessThanOrEqual(frame.x + frame.width)
  expect(button.y + button.height).toBeLessThanOrEqual(frame.y + frame.height)
  await remove(page).hover()
  await expect(remove(page)).toHaveCSS('opacity', '1')
})

test('an image that cannot be loaded can still be deleted', async ({ page }) => {
  await page.route('**/api/HistoricalEvent/GetImage/**', (r) => r.fulfill({ status: 404 }))
  await page.reload()
  await page.getByTestId('search-result-item').first().click()
  await page.getByTestId('edit-event-button').click()
  await expect(preview(page)).toHaveCount(0)
  await remove(page).click()
  await expect(remove(page)).toHaveCount(0)
  await expect(submit(page)).toBeEnabled()
})
