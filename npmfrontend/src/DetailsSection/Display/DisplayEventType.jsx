import { useSelector } from "react-redux"

export function DisplayEventType() {
  const selectedEventState = useSelector((state) => state.selectedEventReducer)

  return (
    <div className="text-sm">
      <span className="text-ink-muted">Creation of a record: </span>
      <span className="text-ink">{selectedEventState.eventIsCreationOfSource ? "Yes" : "No"}</span>
    </div>
  )
}
