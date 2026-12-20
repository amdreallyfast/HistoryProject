import { test, expect } from '@playwright/test'
import fixtureEvents from './fixtures/events.json' with { type: 'json' }
import { EVENT_LIST } from './fixtures/apiRoutes'

// Submit is enabled only after a change. Reported 2026-12-20 on the test site: events with a
// source were submittable straight away, because a source with no "where in source" loads as
// "" but the editor holds null, and the change check compared them as different.

function eventWithSource(where: string | null) {
  const e = structuredClone(fixtureEvents[0]) as any
  e.Sources = [{
    Title: 'Thanksgivings Eve tinkering', ISBN: null, Where: where,
    PublicationLBYear: 2026, PublicationLBMonth: 11, PublicationLBDay: 25,
    PublicationUBYear: 2026, PublicationUBMonth: 11, PublicationUBDay: 25,
    Authors: [{ Name: 'Someone' }],
  }]
  return e
}

for (const where of [null, '', 'chapter 3']) {
  test(`Submit starts disabled for an event whose source has Where = ${JSON.stringify(where)}`, async ({ page }) => {
    const ev = eventWithSource(where)
    await page.route(EVENT_LIST, (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([ev]) }))
    await page.route('**/api/HistoricalEvent/GetAllRevisions/**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([ev]) }))
    await page.goto('/')
    await page.getByTestId('search-result-item').first().click()
    await page.getByTestId('edit-event-button').click()

    const submit = page.getByTestId('submit-event-button')
    await expect(submit).toBeDisabled()
    await page.getByPlaceholder('Title', { exact: true }).fill('Changed title')
    await expect(submit).toBeEnabled()
  })
}
