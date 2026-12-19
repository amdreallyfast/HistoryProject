// The search panel loads its event list from GetRandom/{count} (claudePlans/13); GetFirst100
// is still served by the backend. Mock both with one route so a spec doesn't depend on which.
export const EVENT_LIST = /\/api\/HistoricalEvent\/(GetFirst100|GetRandom\/\d+)(\?.*)?$/
