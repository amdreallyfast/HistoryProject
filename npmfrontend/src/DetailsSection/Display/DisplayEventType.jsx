import { useSelector } from "react-redux"

export function DisplayEventType() {
  const event = useSelector((state) => state.selectedEventReducer)

  return (
    <div className="flex flex-col gap-1.5 text-sm">
      <Row label="Creation of a record" value={event.eventIsCreationOfSource ? "Yes" : "No"} />
      {event.eventIsCreationOfSource && (
        <>
          <Row label="Authors" value={event.sourceAuthors.join(", ") || "Unknown"} />
          {/* "Not entered" can only be an event from before ISBNs were asked for. */}
          <Row label="ISBN" value={event.isbn || (event.noIsbnAvailable ? "None available" : "Not entered")} />
        </>
      )}
    </div>
  )
}

function Row({ label, value }) {
  return (
    <div>
      <span className="text-ink-muted">{label}: </span>
      <span className="text-ink">{value}</span>
    </div>
  )
}
