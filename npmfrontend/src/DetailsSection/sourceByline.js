import { formatYearRange } from "../AppState/useLoadedEvents"

// "Suetonius, J. C. Rolfe · 1914", without what isn't known.
export const sourceByline = (source) =>
  [source.authors.join(", "), formatYearRange(source.eventTime)].filter(Boolean).join(" · ")
