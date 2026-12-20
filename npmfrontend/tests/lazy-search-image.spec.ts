import { test, expect } from '@playwright/test'
import fixtureEvents from './fixtures/events.json' with { type: 'json' }
import { FIXTURE_IMAGE_ID, FIXTURE_PNG_BASE64 } from './fixtures/fixtureImage'
import { EVENT_LIST } from './fixtures/apiRoutes'

// Search results carry only each event's image Id (claudePlans/12). The image is downloaded from
// GetImage when an event is selected, once, and an edit that keeps it still sends a reference.

const second = {
  ...structuredClone(fixtureEvents[0]),
  EventId: 'test-event-2',
  Title: 'Test Event Two',
  EventImage: { Id: 'img-fixture-2', ImageBinary: '' },
}

test('selecting a search result downloads only its image, once', async ({ page }) => {
  const imageRequests: string[] = []
  await page.route(EVENT_LIST, (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([fixtureEvents[0], second]) })
  )
  await page.route('**/api/HistoricalEvent/GetAllRevisions/**', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([fixtureEvents[0]]) })
  )
  await page.route('**/api/HistoricalEvent/GetImage/**', (route) => {
    imageRequests.push(route.request().url().split('/').pop()!)
    return route.fulfill({ status: 200, contentType: 'image/png', body: Buffer.from(FIXTURE_PNG_BASE64, 'base64') })
  })
  let posted: any = null
  await page.route('**/api/HistoricalEvent/Create', async (route) => {
    posted = route.request().postDataJSON()
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ Id: 'x', EventImageId: FIXTURE_IMAGE_ID }) })
  })

  await page.goto('/')
  await page.getByTestId('search-button').click()
  await expect(page.getByTestId('search-result-item')).toHaveCount(2)
  expect(imageRequests).toEqual([])   // searching downloads no images

  await page.getByTestId('search-result-item').filter({ hasText: 'Test Event One' }).click()
  await expect(page.getByTestId('display-event-image')).toHaveAttribute('src', `data:image/png;base64,${FIXTURE_PNG_BASE64}`)
  expect(imageRequests).toEqual([FIXTURE_IMAGE_ID])   // only the selected event's image

  // Editing previews the cached image and, left unchanged, submits it by reference.
  await page.getByTestId('edit-event-button').click()
  await expect(page.getByTestId('edit-image-preview')).toHaveAttribute('src', /^data:image\/png;base64,/)
  await page.getByPlaceholder('Title', { exact: true }).fill('Edited title')
  await page.getByTestId('submit-event-button').click()
  await expect.poll(() => posted).not.toBeNull()
  expect(posted.ExistingImageId).toBe(FIXTURE_IMAGE_ID)
  expect(posted).not.toHaveProperty('EventImage')
  expect(imageRequests).toEqual([FIXTURE_IMAGE_ID])
})
