import { test, expect, type Page } from '@playwright/test'
import fixtureEvents from './fixtures/events.json' with { type: 'json' }
import { EVENT_LIST } from './fixtures/apiRoutes'
import { citeSource, mockSourceSearch, mockSupport, source } from './fixtures/sources'

// "Supported by" (why to believe an event) and "Draws on" (what a source studied), claudePlans/18.

const submit = (page: Page) => page.getByTestId('submit-event-button')
const saturnalia = source('saturnalia', 'Saturnalia', 431, { Kind: 'Ancient', Authors: ['Macrobius'] })
const study = source('study', 'Macrobius', 2006, { Authors: ['Flamant'], ISBN: '9789004122598' })
const url = source('url', 'Web Edition', 2010, { CheckAt: 'https://example.com/a' })

async function open(page: Page, event: object, supportedBy: Record<string, string[]>) {
  let posted: any = null
  const sources = [saturnalia, study, url, source('test-event-1', 'This Source', 150)]
  await page.route(EVENT_LIST, (r) => r.fulfill({ json: [event] }))
  await page.route('**/api/HistoricalEvent/GetAllRevisions/**', (r) => r.fulfill({ json: [posted ?? event] }))
  await page.route('**/api/HistoricalEvent/GetImage/**', (r) => r.fulfill({ status: 404 }))
  await page.route('**/api/HistoricalEvent/Create', (r) => {
    posted = { ...r.request().postDataJSON(), Revision: 2 }
    posted.Citations.forEach((c: any) => { c.Source = sources.find((s) => s.EventId === c.SourceEventId) })
    return r.fulfill({ json: { Id: 'x', EventImageId: null } })
  })
  await mockSourceSearch(page, sources)
  await mockSupport(page, sources, supportedBy)
  await page.goto('/')
  await page.getByTestId('search-result-item').first().click()
  return () => posted
}

test('"Why trust this?" opens step by step, down to what anyone can check', async ({ page }) => {
  await open(page, {
    ...fixtureEvents[0], EventIsCreationOfSource: false, SourceRecord: null,
    Citations: [
      { SourceEventId: 'saturnalia', Link: 'SupportedBy', Where: '1.12.34', OrderIndex: 0, Source: saturnalia },
      { SourceEventId: 'url', Link: 'SupportedBy', Where: null, OrderIndex: 1, Source: url },
    ],
  }, { saturnalia: ['study'] })
  const section = page.getByTestId('supported-by')
  await expect(section.getByRole('heading')).toHaveText('Why trust this?')
  await expect(page.getByTestId('draws-on')).toHaveCount(0)

  const steps = section.getByTestId('cited-source')
  await expect(steps).toHaveCount(2)
  await steps.first().click()
  await expect(steps).toHaveText([/Macrobius, Saturnalia, 1.12.34Ancient text/, /Flamant, Macrobius/, /Web Edition/])
  await expect(section.getByTestId('check-it')).toHaveCount(0)
  await steps.nth(1).click()
  await expect(section.getByTestId('check-it')).toHaveText('Check it yourself: ISBN 978-90-04-12259-8')
  await steps.first().click()
  await expect(steps).toHaveCount(2)
  await steps.nth(1).click()
  await expect(section.getByRole('link', { name: 'https://example.com/a' })).toHaveAttribute('target', '_blank')
})

test('a source lists what supports it apart from what it draws on', async ({ page }) => {
  const posted = await open(page, {
    ...fixtureEvents[0], Citations: [], LBYear: 1977, UBYear: 1977,
    SourceRecord: { ...fixtureEvents[0].SourceRecord, ISBN: '9780306406157', NoIsbnAvailable: false },
  }, {})
  await expect(page.getByTestId('supported-by')).toHaveText('Supported byISBN publishing record')
  await page.getByTestId('edit-event-button').click()

  const background = page.getByTestId('edit-draws-on-section')
  await page.getByTestId('add-draws-on-button').click()
  await page.getByTestId('source-search-result').filter({ hasText: 'Flamant' }).click()
  await expect(background.getByText('This was written after')).toBeVisible()
  await expect(submit(page)).toBeDisabled()
  await background.getByRole('button', { name: 'Remove source' }).click()

  await page.getByTestId('add-draws-on-button').click()
  await page.getByTestId('source-search-result').filter({ hasText: 'Saturnalia' }).click()
  await citeSource(page, 'Flamant')
  await expect(page.getByTestId('edit-sources-section').getByTestId('source-card-title')).toHaveText(['Macrobius'])
  await submit(page).click()
  await expect.poll(posted).not.toBeNull()
  expect(posted().Citations).toMatchObject([
    { SourceEventId: 'study', Link: 'SupportedBy' }, { SourceEventId: 'saturnalia', Link: 'DrawsOn' },
  ])
  await expect(page.getByTestId('draws-on-source')).toHaveText('Macrobius, Saturnalia431')
  await expect(page.getByTestId('supported-by').getByTestId('cited-source')).toContainText('Flamant, Macrobius')
})

test('support in a circle is refused by name, and can become "Draws on"', async ({ page }) => {
  const posted = await open(page, { ...fixtureEvents[0], Citations: [] }, { saturnalia: ['study'], study: ['test-event-1'] })
  await page.getByTestId('edit-event-button').click()
  await citeSource(page, 'Saturnalia')
  await expect(page.getByTestId('edit-sources-section')).toContainText(
    'This goes in a circle. Saturnalia is supported by Macrobius, which is supported by This Source, so it can\'t support it in return.')
  await expect(submit(page)).toBeDisabled()
  await page.getByTestId('event-earliest-subsection').getByRole('textbox').first().fill('500')
  await page.getByTestId('event-latest-subsection').getByRole('textbox').first().fill('500')
  await page.getByRole('button', { name: 'Move it to "Draws on"' }).click()
  await expect(page.getByTestId('edit-draws-on-section').getByTestId('source-card-title')).toHaveText(['Saturnalia'])
  await submit(page).click()
  await expect.poll(posted).not.toBeNull()
  expect(posted().Citations).toMatchObject([{ SourceEventId: 'saturnalia', Link: 'DrawsOn' }])
})

test('a source is added at the top of the list, and sources are shown by title', async ({ page }) => {
  const posted = await open(page, {
    ...fixtureEvents[0], EventIsCreationOfSource: false, SourceRecord: null,
    Citations: [{ SourceEventId: 'url', Link: 'SupportedBy', Where: null, OrderIndex: 0, Source: url }],
  }, {})
  await page.getByTestId('edit-event-button').click()
  await citeSource(page, 'Flamant')
  await citeSource(page, 'Saturnalia')
  await expect(page.getByTestId('source-card-title')).toHaveText(['Saturnalia', 'Macrobius', 'Web Edition'])
  await submit(page).click()
  await expect.poll(posted).not.toBeNull()
  await expect(page.getByTestId('cited-source')).toHaveText([/Flamant, Macrobius/, /Macrobius, Saturnalia/, /Web Edition/])
})

test('a source lists what it supports and what used it', async ({ page }) => {
  await page.route('**/api/HistoricalEvent/GetCiting/**', (r) => r.fulfill({ json: [
    { EventId: 'battle', Title: 'Battle', SourceTitle: null, Kind: null, Authors: [], Link: 'SupportedBy', Where: 'p. 3', LBYear: 100, UBYear: 100 },
    { EventId: 'study', Title: 'Publication of "Macrobius"', SourceTitle: 'Macrobius', Kind: 'Modern', Authors: ['Flamant'], Link: 'DrawsOn', Where: null, LBYear: 2006, UBYear: 2006 },
    { EventId: 'armistice', Title: 'Armistice', SourceTitle: null, Kind: null, Authors: [], Link: 'SupportedBy', Where: null, LBYear: 101, UBYear: 101 },
  ] }))
  await open(page, { ...fixtureEvents[0], Citations: [] }, {})
  await expect(page.getByTestId('supports-event')).toHaveText(['Armistice101', 'BattleCites p. 3100'])
  await expect(page.getByTestId('used-by-event')).toHaveText(['Flamant, Macrobius2006'])
  const opened = page.waitForRequest('**/GetAllRevisions/study')
  await page.getByTestId('used-by-event').click()
  await opened
})
