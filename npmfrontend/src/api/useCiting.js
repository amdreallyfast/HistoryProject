import { useQuery } from "@tanstack/react-query"
import { getCiting } from "./historyEventApi"

// The events that cite a source. Under "sources", so that submitting an event refreshes it.
export const useCiting = (sourceEventId) => useQuery({
  queryKey: ["sources", "citing", sourceEventId],
  queryFn: () => getCiting(sourceEventId),
  enabled: sourceEventId !== null,
  retry: 1,
})
