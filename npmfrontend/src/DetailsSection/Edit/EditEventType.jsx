import { useDispatch, useSelector } from "react-redux"
import { editEventStateActions } from "../../AppState/stateSliceEditEvent"
import { EditSourceFields } from "./EditSourceFields"
import { selectEditProblems } from "./editValidation"

// Whether the event is the creation of a source, and if so, the source's own details.
export function EditEventType() {
  const isSource = useSelector((state) => state.editEventReducer.eventIsCreationOfSource)
  const problems = useSelector(selectEditProblems).filter((p) => p.section === "type")
  const reduxDispatch = useDispatch()

  return (
    <div data-testid="edit-type-section" className={`edit-section ${problems.length ? "edit-section-invalid" : ""}`}>
      <label className="flex items-center justify-between">
        <span className="text-sm text-ink">This event is the creation of a record</span>
        <input
          type="checkbox"
          checked={isSource}
          onChange={(e) => reduxDispatch(editEventStateActions.setEventIsCreationOfSource({ eventIsCreationOfSource: e.target.checked }))}
          className="ml-2"
        />
      </label>
      {isSource && <EditSourceFields problems={problems} />}
    </div>
  )
}
