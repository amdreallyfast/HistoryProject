import { test, expect } from '@playwright/test'
import fixtureEvents from './fixtures/events.json' with { type: 'json' }
import { EVENT_LIST } from './fixtures/apiRoutes'

test('months and days show two digits once the field is left, and placeholders fit', async ({ page }) => {
  const event = structuredClone(fixtureEvents[0]) // 100/1/1 .. 200/12/31
  await page.route(EVENT_LIST, (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([event]) }))
  await page.goto('/')
  await page.getByTestId('search-button').click()
  await page.getByTestId('search-result-item').first().click()
  await page.getByTestId('edit-event-button').click()

  const year = page.getByLabel('Earliest possible year')
  const month = page.getByLabel('Earliest possible month')
  const day = page.getByLabel('Earliest possible day')

  // Stored as plain numbers; years are never padded.
  await expect(year).toHaveValue('100')
  await expect(month).toHaveValue('01')
  await expect(day).toHaveValue('01')

  // Typing isn't interfered with; leaving the field tidies it, and coming back keeps it tidy.
  await month.fill('')
  await month.pressSequentially('0003')
  await expect(month).toHaveValue('0003')
  await day.focus()
  await expect(month).toHaveValue('03')
  await month.focus()
  await expect(month).toHaveValue('03')

  // An invalid value stays as typed, next to its error.
  await day.fill('0')
  await day.blur()
  await expect(day).toHaveValue('0')

  for (const field of [year, month, day]) {
    await field.fill('')
    const fits = await field.evaluate((el: HTMLInputElement) => {
      const box = getComputedStyle(el)
      const ctx = document.createElement('canvas').getContext('2d')!
      const placeholder = getComputedStyle(el, '::placeholder')
      ctx.font = `${placeholder.fontWeight} ${placeholder.fontSize} ${placeholder.fontFamily}`
      const room = el.clientWidth - parseFloat(box.paddingLeft) - parseFloat(box.paddingRight)
      return { text: ctx.measureText(el.placeholder).width, room }
    })
    expect(fits.text).toBeLessThanOrEqual(fits.room)
  }
})

test('a BC date is shown without a minus sign, but edited as a negative year', async ({ page }) => {
  const event = { ...structuredClone(fixtureEvents[0]), LBYear: -100, LBMonth: 7, LBDay: 12, UBYear: -100, UBMonth: 7, UBDay: 13 }
  await page.route(EVENT_LIST, (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([event]) }))
  await page.goto('/')
  await page.getByTestId('search-button').click()
  await page.getByTestId('search-result-item').first().click()
  await expect(page.getByText("between '100/07/12 BC' and '100/07/13 BC'")).toBeVisible()
  await page.getByTestId('edit-event-button').click()
  await expect(page.getByLabel('Earliest possible year')).toHaveValue('-100')
})
