import { useSelector, useDispatch } from "react-redux"
import { DisplayEventHeader } from "./DisplayEventHeader"
import { DisplaySourceRecord } from "./DisplaySourceRecord"
import { DisplayEventImage } from "./DisplayEventImage"
import { DisplayEventTime } from "./DisplayEventTime"
import { DisplayEventRegion } from "./DisplayEventRegion"
import { DisplayEventSummary } from "./DisplayEventSummary"
import { DisplayEventSources } from "./DisplayEventSources"
import { RevisionStack } from "./RevisionStack"
import { PanelHeader } from "../PanelHeader"
import { useEditGuard } from "../../Account/useEditGuard"
import { editEventStateActions } from "../../AppState/stateSliceEditEvent"
import { eventStateActions } from "../../AppState/stateSliceEvent"
import { selectedEventStateActions } from "../../AppState/stateSliceSelectedEvent"

// Read-only view of the selected event (claudePlans/13 style): a scrolling body of sections
// separated by spacing, and a footer bar with the author and the Edit button that stays put.
export function DisplayEvent() {
  const selectedEvent = useSelector((state) => state.selectedEventReducer)
  const reduxDispatch = useDispatch()

  const onEditClick = useEditGuard()(() => {
    reduxDispatch(editEventStateActions.loadEvent(selectedEvent))
  })

  const onCloseClick = () => {
    reduxDispatch(eventStateActions.setSelectedEvent(null))
    reduxDispatch(selectedEventStateActions.clear())
  }

  return (
    <div className="flex h-full min-h-0 flex-col text-left">
      <PanelHeader label={selectedEvent.eventIsCreationOfSource ? "Source" : "Event"} closeLabel="Close event" onClose={onCloseClick} />
      <div className="flex min-h-0 flex-1 flex-col gap-[18px] overflow-y-auto px-[18px] py-4">
        <DisplayEventHeader />
        <DisplayEventImage />
        {selectedEvent.eventIsCreationOfSource && <DisplaySourceRecord />}
        <DisplayEventTime />
        <DisplayEventSummary />
        <DisplayEventRegion />
        <DisplayEventSources />
        <RevisionStack eventId={selectedEvent.eventId} />
      </div>

      <div className="flex items-center gap-2 border-t border-white/[0.08] px-[18px] py-3">
        <span className="text-xs text-ink-faint">Last edited by: {selectedEvent.revisionAuthor || "unknown"}</span>
        <button data-testid="edit-event-button" className="btn-primary ml-auto" onClick={onEditClick}>
          Edit
        </button>
      </div>
    </div>
  )
}
