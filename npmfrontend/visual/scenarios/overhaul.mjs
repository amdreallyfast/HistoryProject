// Visual check: the glass-panel layout (claudePlans/13).
// Run: npm run visual:overhaul   (output in visual-output/overhaul/)
//
// Ten color-coded events loaded through Search, one selected. Saves:
//   1-auto.png     blur chosen automatically (off under Xvfb's software renderer)
//   2-blur-on.png  ?blur=on, cursor resting on the details panel (its focused, more opaque look)
//   3-edit.png     the same event in edit mode (blur on)
//   4-errors.png, 5-source-errors.png   a bad month and a source dated before the event
//   6-discard-prompt.png   the X with unsaved changes
// Checks: the canvas fills the screen, the three panels are present, the timeline stacks the
// overlapping events into 3 rows, and the selected event is ringed on the timeline.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { openSession, FRONTEND_DIR } from '../harness.mjs'

const base = JSON.parse(readFileSync(join(FRONTEND_DIR, 'tests/fixtures/events.json'), 'utf8'))[0]
const NAMES = [
  ['African Shape', 1410, 1460], ['Test Event 2 E2E', 1440, 1520], ['Another event with image', 1588, 1590],
  ['Big picture of a me scan', 1702, 1740], ['Brazil Event', 1720, 1780], ['The northern route', 1750, 1770],
  ['The washing machine big picture', 1762, 1762], ['Test event 1', 1800, 1850], ['The second event', 1815, 1830],
  ['The new one', 1901, 1945],
]
const events = NAMES.map(([Title, LBYear, UBYear], i) => ({
  ...base, Title, LBYear, UBYear, EventIsCreationOfSource: false,
  Id: `00000000-0000-0000-0000-0000000000${10 + i}`,
  EventId: `10000000-0000-0000-0000-0000000000${10 + i}`,
}))

const session = await openSession({
  name: 'overhaul',
  mockApi: async (page) => {
    await page.route(/\/api\/HistoricalEvent\/(GetFirst100|GetRandom\/\d+)/, (route) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(events) }))
    await page.route('**/api/HistoricalEvent/GetAllRevisions/**', (route) => {
      const id = route.request().url().split('/').pop()
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(events.filter((e) => e.EventId === id)) })
    })
  },
})

const failures = []
try {
  const { page, mouse, capture } = session
  const load = async () => {
    await page.waitForFunction(() => window.__globeTest !== undefined)
    await page.getByTestId('search-button').click()
    await page.getByTestId('search-result-item').filter({ hasText: 'The washing machine' }).click()
    await page.getByTestId('details-event-title').waitFor()
    await page.waitForTimeout(800)
  }

  await load()
  const vp = await page.evaluate(() => ({ w: innerWidth, h: innerHeight }))
  const canvas = await page.locator('canvas').boundingBox()
  if (Math.round(canvas.width) !== vp.w || Math.round(canvas.height) !== vp.h) failures.push(`canvas ${canvas.width}x${canvas.height} should fill ${vp.w}x${vp.h}`)
  for (const name of ['Search', 'Event details', 'Timeline']) {
    if (!(await page.getByRole('region', { name }).isVisible())) failures.push(`${name} panel missing`)
  }
  const summary = await page.getByTestId('timeline-summary').textContent()
  if (!summary.includes('3 rows')) failures.push(`timeline should stack into 3 rows, says "${summary}"`)
  const ringed = await page.getByRole('button', { name: /^The washing machine big picture,/ }).getAttribute('aria-current')
  if (ringed !== 'true') failures.push('selected event is not ringed on the timeline')
  const blurAuto = await page.locator('html').getAttribute('data-glass-blur')
  console.log(`blur (auto): ${blurAuto}`)
  await mouse.moveTo({ x: vp.w / 2, y: vp.h / 3 })
  const shots = [capture.screen('1-auto')]

  await page.goto(page.url().split('?')[0] + '?blur=on')
  mouse.recalibrate()
  await load()
  const details = await page.getByRole('region', { name: 'Event details' }).boundingBox()
  await mouse.moveTo({ x: details.x + details.width / 2, y: details.y + details.height - 40 })
  await page.waitForTimeout(400)
  shots.push(capture.screen('2-blur-on'))

  await page.getByTestId('edit-event-button').click()
  await page.getByTestId('edit-event-title-input').waitFor()
  await page.waitForTimeout(500)
  await mouse.moveTo({ x: vp.w / 2, y: vp.h / 3 })
  shots.push(capture.screen('3-edit'))

  // A bad month and a source dated before the event: red field, card and sections.
  await page.getByTestId('event-earliest-subsection').getByRole('textbox').nth(1).fill('13')
  for (const bound of ['earliest', 'latest']) {
    await page.getByTestId(`event-${bound}-subsection`).getByRole('textbox').nth(0).fill('2010') // its source is from 2000
  }
  await page.waitForTimeout(300)
  shots.push(capture.screen('4-errors'))
  await page.getByTestId('edit-sources-section').scrollIntoViewIfNeeded()
  await page.getByTestId('source-card').evaluate((el) => el.scrollIntoView({ block: 'end' }))
  await page.waitForTimeout(300)
  shots.push(capture.screen('5-source-errors'))

  await page.getByTestId('close-details-button').click()
  await page.getByTestId('discard-prompt').waitFor()
  await page.waitForTimeout(300)
  shots.push(capture.screen('6-discard-prompt'))

  console.log(`\nstrip: ${capture.strip('strip', shots)}`)
} finally {
  await session.close()
}

if (failures.length) {
  console.error(`\n${failures.length} check(s) failed:\n  ${failures.join('\n  ')}`)
  process.exit(1)
}
console.log('all checks passed')
