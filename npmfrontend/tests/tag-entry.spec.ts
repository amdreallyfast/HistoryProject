import { test, expect } from '@playwright/test'
import fixtureEvents from './fixtures/events.json' with { type: 'json' }
import { FIXTURE_PNG_BASE64 } from './fixtures/fixtureImage'

// Tab or Enter in the tag input adds the tag and keeps focus there (rapid entry). With the
// input empty, Tab moves focus on as usual.

test.beforeEach(async ({ page }) => {
  await page.route('**/api/HistoricalEvent/GetFirst100', (route) =>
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

  await expect(page.getByText('zztagone', { exact: true })).toBeVisible()
  await expect(page.getByText('zztagtwo', { exact: true })).toBeVisible()

  // Empty input: Tab is not trapped.
  await page.keyboard.press('Tab')
  await expect(input).not.toBeFocused()
})
