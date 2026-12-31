import { test, expect } from '@playwright/test'
import fixtureEvents from './fixtures/events.json' with { type: 'json' }
import { FIXTURE_PNG_BASE64 } from './fixtures/fixtureImage'
import { EVENT_LIST } from './fixtures/apiRoutes'

// Tab or Enter in the tag input adds the tag and keeps focus there (rapid entry). With the
// input empty, Tab moves focus on as usual.

test.beforeEach(async ({ page }) => {
  await page.route(EVENT_LIST, (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(fixtureEvents) })
  )
  await page.route('**/api/HistoricalEvent/GetAllRevisions/**', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(fixtureEvents) })
  )
  await page.route('**/api/HistoricalEvent/GetImage/**', (route) =>
    route.fulfill({ status: 200, contentType: 'image/png', body: Buffer.from(FIXTURE_PNG_BASE64, 'base64') })
  )
  await page.goto('/')
  await page.getByTestId('search-button').click()
  await page.getByTestId('search-result-item').first().click()
  await page.getByTestId('edit-event-button').click()
  await expect(page.getByTestId('edit-tag-input')).toBeVisible()
})

test('Tab and Enter add tags and keep focus; empty Tab moves on', async ({ page }) => {
  const input = page.getByTestId('edit-tag-input')
  await input.click()

  await input.pressSequentially('zztagone')
  await page.keyboard.press('Tab')
  await expect(input).toBeFocused()
  await expect(input).toHaveValue('')

  await page.keyboard.type('zztagtwo')
  await page.keyboard.press('Enter')
  await expect(input).toBeFocused()
  await expect(input).toHaveValue('')

  await expect(page.getByTestId('edit-tag-text').getByText('zztagone', { exact: true })).toBeVisible()
  await expect(page.getByTestId('edit-tag-text').getByText('zztagtwo', { exact: true })).toBeVisible()

  // Empty input: Tab is not trapped.
  await page.keyboard.press('Tab')
  await expect(input).not.toBeFocused()
})

test('hovering a tag shows an X that removes it without confirmation', async ({ page }) => {
  const input = page.getByTestId('edit-tag-input')
  await input.click()
  await page.keyboard.type('zzdoomed')
  await page.keyboard.press('Enter')

  const tag = page.getByTestId('edit-tag').filter({ hasText: 'zzdoomed' })
  const x = tag.getByTestId('remove-tag-button')
  // Tags sit inline before the input, so the new tag can land under the mouse: move it away.
  await page.mouse.move(5, 5)
  await expect(x).toHaveCSS('opacity', '0')
  await tag.hover()
  await expect(x).toHaveCSS('opacity', '1')
  await x.click()
  await expect(page.getByTestId('edit-tag').filter({ hasText: 'zzdoomed' })).toHaveCount(0)
})

test('removing every tag shows the at-least-one-tag error', async ({ page }) => {
  const tags = page.getByTestId('edit-tag')
  while (await tags.count() > 0) {
    await tags.first().hover()
    await tags.first().getByTestId('remove-tag-button').click()
  }
  await expect(page.getByText('Must have at least one tag')).toBeVisible()
})
