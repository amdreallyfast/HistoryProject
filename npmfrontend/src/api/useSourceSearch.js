import { useEffect, useState } from "react"
import { keepPreviousData, useQuery } from "@tanstack/react-query"
import { searchSources } from "./historyEventApi"

const TYPING_PAUSE_MS = 250

// Searches source events as the user types. `text` null means don't search.
export function useSourceSearch(text) {
  const [searched, setSearched] = useState(text)
  useEffect(() => {
    const timer = setTimeout(() => setSearched(text), TYPING_PAUSE_MS)
    return () => clearTimeout(timer)
  }, [text])

  const query = useQuery({
    queryKey: ["sources", searched],
    queryFn: () => searchSources(searched),
    enabled: searched !== null,
    placeholderData: keepPreviousData,
    retry: 1,
  })
  // Whether the results are for something typed earlier.
  return { ...query, outdated: searched !== text || query.isPlaceholderData || query.isLoading }
}
