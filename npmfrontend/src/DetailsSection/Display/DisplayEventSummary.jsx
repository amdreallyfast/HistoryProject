import { useSelector } from "react-redux"

export function DisplayEventSummary() {
  const selectedEventState = useSelector((state) => state.selectedEventReducer)
  if (!selectedEventState.summary) return null

  return (
    <p className="m-0 whitespace-pre-wrap text-sm leading-relaxed text-ink-soft">
      {selectedEventState.summary}
    </p>
  )
}
