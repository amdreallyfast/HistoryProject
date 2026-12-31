// Visual check: removing and adding an event's region in edit mode (claudePlans/11).
// Run: npm run visual:region   (output in visual-output/optional-region/)
//
// Saves strip.png: with region, after Remove region (pin only, no polygon left behind),
// after Add region (the default 8-point ring around the pin). After Remove, the ghost of the
// saved shape should be dull red.. Also asserts that the spot
// where the removed polygon was no longer reacts to the mouse (default cursor, not the
// region's four-way arrows), i.e. the cleared mesh can't be grabbed.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { openSession, FRONTEND_DIR } from '../harness.mjs'

const events = JSON.parse(readFileSync(join(FRONTEND_DIR, 'tests/fixtures/events.json'), 'utf8'))
events[0].SpecificLocation = { Latitude: 33, Longitude: -5 }
events[0].Region = [[30, 0], [30, 25], [50, 25], [50, 0]].map(([la, lo], i) => ({ Latitude: la, Longitude: lo, OrderIndex: i }))

const session = await openSession({
  name: 'optional-region',
  mockApi: async (page) => {
    // The search panel loads GetRandom/{count}; GetFirst100 kept for safety (claudePlans/13).
    for (const path of [/\/api\/HistoricalEvent\/(GetFirst100|GetRandom\/\d+)/, '**/api/HistoricalEvent/GetAllRevisions/**']) {
      await page.route(path, (route) =>
        route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(events) }))
    }
  },
})

const failures = []
try {
  const { page, mouse, capture } = session
  await page.getByTestId('search-button').click()
  await page.getByTestId('search-result-item').first().click()
  await page.getByTestId('edit-event-button').click()
  await page.getByPlaceholder('Title', { exact: true }).waitFor()
  await page.waitForTimeout(500)

  const isRegionCursor = () => page.locator('canvas').evaluate((c) => c.style.cursor.startsWith('url('))
  const inside = await page.evaluate(() => window.__globeTest.latLongClientXY(40, 12.5))
  const hover = async () => {
    await mouse.moveTo({ x: inside.x - 30, y: inside.y })
    await mouse.moveTo(inside)
    await page.waitForTimeout(200)
  }

  await hover()
  if (!(await isRegionCursor())) failures.push('with region: hovering inside the polygon should show the region cursor')
  const shots = [capture.screen('1-with-region')]

  await page.getByTestId('remove-region-button').click()
  await page.waitForTimeout(300)
  await hover()
  if (await isRegionCursor()) failures.push('after Remove region: the empty spot still reacts like a region')
  shots.push(capture.screen('2-removed'))

  await page.getByTestId('add-region-button').click()
  await page.waitForTimeout(300)
  shots.push(capture.screen('3-added'))

  console.log(`\nstrip: ${capture.strip('strip', shots)}`)
} finally {
  await session.close()
}

if (failures.length) {
  console.error(`\n${failures.length} check(s) failed:\n  ${failures.join('\n  ')}`)
  process.exit(1)
}
console.log('all checks passed')
