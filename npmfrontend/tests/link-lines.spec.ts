import { test, expect, type Page } from '@playwright/test'
import fixtureEvents from './fixtures/events.json' with { type: 'json' }
import { EVENT_LIST } from './fixtures/apiRoutes'

// Link lines between loaded events (claudePlans/19): selecting a line, a tag or an event lights up
// what belongs to it.

const source = (Title: string) => ({ ...SOURCE, Title })
const SOURCE = { Kind: 'Modern', Isbn: null, CheckAt: null, Creators: [], LBYear: 1980, UBYear: 1980 }
const ev = (id: string, title: string, year: number, tags: string[], citations: [string, string][] = [], isSource = false) => ({
  ...fixtureEvents[0], Id: `id-${id}`, EventId: id, Title: title, LBYear: year, UBYear: year,
  EventIsCreationOfSource: isSource, Sources: [],
  Tags: tags.map((Value) => ({ Id: `${id}-${Value}`, Value })),
  Citations: citations.map(([SourceEventId, Link], OrderIndex) => ({ SourceEventId, Link, Where: null, OrderIndex, Source: source(SourceEventId) })),
})
const EVENTS = [
  ev('death', 'Death of Caesar', -44, ['Julius Caesar', 'Rome'], [['dio', 'SupportedBy']]),
  ev('birth', 'Birth of Caesar', -100, ['Julius Caesar', 'Rome'], [['saturnalia', 'SupportedBy']]),
  ev('dio', 'Roman History', 229, ['source', 'Rome'], [], true),
  ev('saturnalia', 'Saturnalia', 431, ['source', 'Rome'], [['kaster', 'SupportedBy']], true),
  ev('kaster', 'Kaster article', 1980, ['source'], [['saturnalia', 'DrawsOn']], true),
]

test.beforeEach(async ({ page }) => {
  await page.route(EVENT_LIST, (r) => r.fulfill({ json: EVENTS }))
  await page.route('**/api/HistoricalEvent/GetAllRevisions/**', (r) =>
    r.fulfill({ json: EVENTS.filter((e) => e.EventId === r.request().url().split('/').pop()) }))
  await page.route('**/api/HistoricalEvent/GetImage/**', (r) => r.fulfill({ status: 404 }))
  await page.route('**/api/HistoricalEvent/GetSupport/**', (r) => r.fulfill({ json: [] }))
  await page.route('**/api/HistoricalEvent/GetCiting/**', (r) => r.fulfill({ json: r.request().url().endsWith('/saturnalia')
    ? [{ EventId: 'birth', Title: 'Birth of Caesar', Link: 'SupportedBy', Where: null, Source: null, LBYear: -100, UBYear: -100 }] : [] }))
  await page.goto('/')
  await expect(page.getByTestId('timeline-block')).toHaveCount(5)
})

const lines = (page: Page) => page.getByTestId('timeline-link')
const litLines = (page: Page) => page.locator('[data-testid=timeline-link][data-lit=true] title').allTextContents()
const litEvents = async (page: Page) =>
  (await page.locator('[data-testid=timeline-block][data-lit=true]').evaluateAll((els) => els.map((el) => el.getAttribute('aria-label')!.split(',')[0]))).sort()
const clickLine = async (page: Page, name: string) => {
  // A point on the curve that nothing else covers.
  const p = await lines(page).filter({ hasText: name }).first().evaluate((g) => {
    const path = g.querySelector<SVGPathElement>('path[stroke=transparent]')!
    const box = path.ownerSVGElement!.getBoundingClientRect()
    for (let t = 0.1; t < 0.95; t += 0.02) {
      const q = path.getPointAtLength(path.getTotalLength() * t)
      const at = { x: box.left + q.x, y: box.top + q.y }
      if (document.elementFromPoint(at.x, at.y) === path) return at
    }
    throw new Error('the line is covered everywhere')
  })
  await page.mouse.click(p.x, p.y)
}

test('lines join what is related, but not by tags that nearly everything has', async ({ page }) => {
  await expect(lines(page).locator('title')).toHaveText([
    'Julius Caesar: Birth of Caesar, then Death of Caesar',
    'Death of Caesar is supported by Roman History',
    'Birth of Caesar is supported by Saturnalia',
    'Saturnalia is supported by Kaster article',
    'Kaster article draws on Saturnalia',
  ])
  expect(await litLines(page)).toEqual([])
})

test('selecting a "supported by" line lights everything behind the claim; empty space clears it', async ({ page }) => {
  await clickLine(page, 'Birth of Caesar is supported by')
  await expect.poll(() => litEvents(page)).toEqual(['Birth of Caesar', 'Kaster article', 'Saturnalia'])
  expect(await litLines(page)).toEqual(['Birth of Caesar is supported by Saturnalia', 'Saturnalia is supported by Kaster article'])

  const axis = (await page.getByTestId('timeline-axis').boundingBox())!
  await page.mouse.click(axis.x + 3, axis.y + 3)
  await expect.poll(() => litEvents(page)).toEqual([])
})

test('a tag in the details panel lights its line, also one that is normally hidden', async ({ page }) => {
  await page.getByRole('button', { name: /^Birth of Caesar,/ }).click()
  await expect.poll(() => litLines(page)).toHaveLength(2) // the event's own lines

  const tag = page.getByTestId('display-tag').filter({ hasText: 'Rome' })
  await tag.click()
  await expect(tag).toHaveAttribute('aria-pressed', 'true')
  expect(await litEvents(page)).toEqual(['Birth of Caesar', 'Death of Caesar', 'Roman History', 'Saturnalia'])
  expect(await litLines(page)).toHaveLength(3)

  // Another event on the line keeps it; an event off the line drops it.
  await page.getByRole('button', { name: /^Saturnalia,/ }).click()
  await expect(page.getByTestId('details-event-title')).toHaveText('Saturnalia')
  expect(await litLines(page)).toHaveLength(3)
  await page.getByRole('button', { name: /^Kaster article,/ }).click()
  await expect(page.getByTestId('details-event-title')).toHaveText('Kaster article')
  expect(await litEvents(page)).toEqual(['Kaster article', 'Saturnalia'])
})

test('the legend names the lines', async ({ page }) => {
  await expect(page.getByTestId('timeline-legend').getByRole('listitem')).toHaveText(['Tag', 'Supported by', 'Draws on'])
})

test('a selected line marks its sources in the details panel; only selecting the event does not', async ({ page }) => {
  const marked = page.locator('[data-testid=supported-by] [data-lit=true], [data-testid=draws-on] [data-lit=true], [data-testid=supports] [data-lit=true]')
  await page.getByRole('button', { name: /^Birth of Caesar,/ }).click()
  await expect(page.getByTestId('cited-source')).toHaveCount(1)
  await expect(marked).toHaveCount(0)

  await clickLine(page, 'Birth of Caesar is supported by')
  await expect(marked).toHaveText([/saturnalia/])
  await expect(marked).toBeInViewport()

  // On the source's own page: what supports it, and what it supports. Not what it draws on.
  await page.getByRole('button', { name: /^Saturnalia,/ }).click()
  await expect(page.getByTestId('details-event-title')).toHaveText('Saturnalia')
  await expect(marked).toHaveText([/kaster/, /Birth of Caesar/])

  await page.getByRole('button', { name: /^Kaster article,/ }).click()
  await clickLine(page, 'Kaster article draws on')
  await expect(marked).toHaveText([/saturnalia/])
  await expect(page.getByTestId('draws-on').locator('[data-lit=true]')).toHaveCount(1)
})
