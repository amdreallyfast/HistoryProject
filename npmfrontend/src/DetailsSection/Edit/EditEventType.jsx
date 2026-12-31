import { useEffect, useState } from "react"
import { useDispatch, useSelector } from "react-redux"
import { editEventStateActions } from "../../AppState/stateSliceEditEvent"

export function EditEventType() {
  const editState = useSelector((state) => state.editEventReducer)
  const reduxDispatch = useDispatch()

  const [isCreationOfSource, setIsCreationOfSource] = useState(false)

  // On start, load values from state
  useEffect(() => {
    console.log({ "EditEventType.useEffect[editState.eventIsCreationOfSource]": editState.eventIsCreationOfSource })

    setIsCreationOfSource(editState.eventIsCreationOfSource || false)
  }, [editState.eventIsCreationOfSource])

  // On checkbox change, set state
  const checkboxChanged = (e) => {
    const isChecked = e.target.checked
    setIsCreationOfSource(isChecked)

    reduxDispatch(editEventStateActions.setEventIsCreationOfSource({ eventIsCreationOfSource: isChecked }))
  }

  return (
    <div className="edit-section">
      <div>
        <label className="flex items-center justify-between">
          <span className="text-sm text-ink">This event is the creation of a record</span>
          <input
            type="checkbox"
            checked={isCreationOfSource}
            onChange={checkboxChanged}
            className="ml-2"
          />
        </label>
      </div>
    </div>
  )
}