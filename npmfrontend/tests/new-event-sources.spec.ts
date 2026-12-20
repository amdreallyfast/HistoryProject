import { test, expect, type Page } from '@playwright/test'
import { EVENT_LIST } from './fixtures/apiRoutes'

// Regression: starting a new event showed the sources of the event edited before it. The
// sources editor only reloaded its slice when the event HAD sources, so a new event (no
// sources) kept the previous ones.

const sourceTitleInputs = (page: Page) => page.getByPlaceholder(/^Title \(max/)

async function startNewEvent(page: Page) {
  await page.getByRole('button', { name: 'Create New Event' }).click()
  const at = (await page.evaluate(() => window.__globeTest!.latLongClientXY(40, 12.5)))!
  await page.mouse.click(at.x, at.y)
  await expect(page.getByTestId('submit-event-button')).toBeVisible()
}

test('a new event starts with no sources after cancelling one that had a source', async ({ page }) => {
  await page.route(EVENT_LIST, (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: '[]' })
  )
  await page.goto('/')
  await page.waitForFunction(() => window.__globeTest !== undefined)

  await startNewEvent(page)
  await expect(sourceTitleInputs(page)).toHaveCount(0)
  await page.getByTestId('add-source-button').click()
  await sourceTitleInputs(page).first().fill('Leftover source')
  await expect(sourceTitleInputs(page)).toHaveCount(1)
  await page.getByRole('button', { name: 'Cancel' }).click()
  await page.getByRole('button', { name: 'Discard' }).click()

  await startNewEvent(page)
  await expect(sourceTitleInputs(page)).toHaveCount(0)
})

test('a new source is headed "<no title>" until a title is typed, and the title is shown as text', async ({ page }) => {
  await page.route(EVENT_LIST, (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: '[]' })
  )
  await page.goto('/')
  await page.waitForFunction(() => window.__globeTest !== undefined)

  await startNewEvent(page)
  await page.getByTestId('add-source-button').click()
  const summary = page.getByTestId('source-summary')
  await expect(summary).toHaveText('<no title>')
  await expect(page.getByText('Estimated date of writing')).toBeVisible()
  await expect(page.getByText('Publication date is close enough, if available.')).toBeVisible()

  // Markup in a title is shown literally, never parsed into elements.
  await sourceTitleInputs(page).first().fill('<b>Bold</b> Chronicle')
  await expect(summary).toHaveText('<b>Bold</b> Chronicle')
  await expect(summary.locator('b')).toHaveCount(0)
})
