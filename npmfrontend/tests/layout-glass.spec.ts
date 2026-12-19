import { test, expect } from '@playwright/test'

// Floating glass layout (claudePlans/13): the canvas fills the window, the panels sit on top,
// and blur is off on software renderers (headless Chromium uses SwiftShader) unless ?blur=on.

test.beforeEach(async ({ page }) => {
  await page.route('**/api/HistoricalEvent/**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '[]' }))
})

test('the canvas fills the window and the three panels float over it', async ({ page }) => {
  await page.goto('/')
  await page.waitForFunction(() => (window as any).__globeTest !== undefined)
  const vp = page.viewportSize()!
  const canvas = (await page.locator('canvas').boundingBox())!
  expect(Math.round(canvas.width)).toBe(vp.width)
  expect(Math.round(canvas.height)).toBe(vp.height)
  for (const name of ['Search', 'Event details', 'Timeline']) {
    await expect(page.getByRole('region', { name })).toBeVisible()
  }
})

test('blur is off on a software renderer, with no backdrop filter at all', async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('html')).toHaveAttribute('data-glass-blur', 'off')
  await expect(page.getByRole('region', { name: 'Search' })).toHaveCSS('backdrop-filter', 'none')
})

test('?blur=on forces the blur', async ({ page }) => {
  await page.goto('/?blur=on')
  await expect(page.locator('html')).toHaveAttribute('data-glass-blur', 'on')
  await expect(page.getByRole('region', { name: 'Search' })).toHaveCSS('backdrop-filter', 'blur(14px)')
})
