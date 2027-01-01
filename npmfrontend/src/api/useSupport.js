import { useQuery } from "@tanstack/react-query"
import { getSupport } from "./historyEventApi"

// A source and everything that supports it. `sourceEventId` null means don't ask. Under "sources",
// so that submitting an event refreshes it.
export const useSupport = (sourceEventId) => useQuery({
  queryKey: ["sources", "support", sourceEventId],
  queryFn: () => getSupport(sourceEventId),
  enabled: sourceEventId !== null,
  retry: 1,
})
