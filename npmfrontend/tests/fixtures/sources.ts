import type { Page } from '@playwright/test'

// Sources as the backend's SearchSources and an event's Citations[].Source give them.
export const source = (EventId: string, Title: string, year: number, more: object = {}) => ({
  EventId, Title, Kind: 'Modern', CheckAt: null as string | null, Revision: 1, ISBN: null as string | null, Authors: [] as string[],
  LBYear: year, LBMonth: null, LBDay: null, UBYear: year, UBMonth: null, UBDay: null, ...more,
})

export type Source = ReturnType<typeof source>

// Serves `sources`, which a test may add to while it runs. Matches titles, authors and ISBNs
// roughly like the backend does.
export async function mockSourceSearch(page: Page, sources: Source[]) {
  await page.route('**/api/HistoricalEvent/SearchSources**', (r) => {
    const text = (new URL(r.request().url()).searchParams.get('text') ?? '').toLowerCase()
    return r.fulfill({ json: sources.filter((s) => [s.Title, s.ISBN, ...s.Authors].join(' ').toLowerCase().includes(text)) })
  })
}

// Serves what supports each source: { study: ['lives'] } means that lives supports study.
export async function mockSupport(page: Page, sources: Source[], supportedBy: Record<string, string[]>) {
  await page.route('**/api/HistoricalEvent/GetSupport/**', (r) => {
    const found = [r.request().url().split('/').pop()!]
    for (const id of found) found.push(...(supportedBy[id] ?? []).filter((next) => !found.includes(next)))
    return r.fulfill({ json: found.map((id) => ({
      Source: sources.find((s) => s.EventId === id),
      SupportedBy: (supportedBy[id] ?? []).map((SourceEventId) => ({ SourceEventId, Where: null })),
    })) })
  })
}

// Adds a source in the open editor.
export async function citeSource(page: Page, title: string) {
  await page.getByTestId('add-source-button').click()
  await page.getByLabel('Search sources').fill(title)
  await page.getByTestId('source-search-result').filter({ hasText: title }).click()
}
