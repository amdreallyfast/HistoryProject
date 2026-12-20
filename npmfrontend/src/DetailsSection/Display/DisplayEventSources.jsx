import { useSelector } from "react-redux"
import { DisplayEventSource } from "./DisplayEventSource"

export function DisplayEventSources() {
  const selectedEventState = useSelector((state) => state.selectedEventReducer)
  const sources = selectedEventState.sources ?? []

  return (
    <div className="flex flex-col gap-2">
      <h3 className="section-heading">Sources</h3>
      {sources.length === 0
        ? <span className="text-xs text-ink-faint">None yet</span>
        : sources.map((source, index) => <DisplayEventSource key={index} source={source} />)}
    </div>
  )
}
