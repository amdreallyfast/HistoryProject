import { useSelector } from "react-redux"

export function DisplayEventHeader() {
  const selectedEventState = useSelector((state) => state.selectedEventReducer)

  return (
    <div className="flex flex-col gap-2.5">
      <h2 data-testid="details-event-title" className="m-0 font-display text-xl font-semibold leading-snug text-ink">
        {selectedEventState.title}
      </h2>
      {selectedEventState.tags?.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {selectedEventState.tags.map((t) => (
            <span key={t} data-testid="display-tag" className="chip">{t}</span>
          ))}
        </div>
      )}
    </div>
  )
}
