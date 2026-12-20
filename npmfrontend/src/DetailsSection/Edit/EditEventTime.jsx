import { useDispatch, useSelector } from "react-redux"
import { editEventStateActions } from "../../AppState/stateSliceEditEvent"
import { EditDateRange } from "./EditDateRange"
import { selectEditProblems } from "./editValidation"

const SETTERS = {
  earliestYear: editEventStateActions.setEventTimeEarliestYear,
  earliestMonth: editEventStateActions.setEventTimeEarliestMonth,
  earliestDay: editEventStateActions.setEventTimeEarliestDay,
  latestYear: editEventStateActions.setEventTimeLatestYear,
  latestMonth: editEventStateActions.setEventTimeLatestMonth,
  latestDay: editEventStateActions.setEventTimeLatestDay,
}

export function EditEventTime() {
  const eventTime = useSelector((state) => state.editEventReducer.eventTime)
  const problems = useSelector(selectEditProblems).filter((p) => p.section === "time")
  const reduxDispatch = useDispatch()

  return (
    <div className={`edit-section ${problems.length ? "edit-section-invalid" : ""}`}>
      <h3 className="section-heading">When</h3>
      <EditDateRange
        range={eventTime}
        problems={problems}
        onChange={(field, value) => reduxDispatch(SETTERS[field](value || null))}
        yearPlaceholder="YYYY (ex: -500)"
        testIdPrefix="event"
      />
    </div>
  )
}
