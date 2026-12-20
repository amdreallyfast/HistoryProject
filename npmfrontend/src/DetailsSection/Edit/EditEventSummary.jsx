import { useEffect, useRef, useState } from "react"
import { useDispatch, useSelector } from "react-redux"
import { editEventStateActions } from "../../AppState/stateSliceEditEvent"
import { detailRestrictions } from "./detailRestrictions"

export function EditEventSummary() {
  const editState = useSelector((state) => state.editEventReducer)
  const reduxDispatch = useDispatch()

  const summaryInputRef = useRef()
  const charCountLabelRef = useRef()
  const [error, setError] = useState(null)

  // Validation function
  const isComplete = (summary) => {
    if (!summary || summary.trim() === "") {
      setError("Missing required value: 'Summary'")
      return false
    }
    setError(null)
    return true
  }

  // Determine border color based on validation state
  const getBorderClass = () => {
    if (error) {
      return "edit-section-invalid"
    } else {
      return ""
    }
  }

  // On start, load values from state
  useEffect(() => {
    console.log({ "EditEventSummary.useEffect[editState.Summary]": editState.summary })

    if (!summaryInputRef.current || !charCountLabelRef.current) {
      return
    }

    charCountLabelRef.current.innerHTML = `0/${detailRestrictions.maxSummaryLength}`
    if (editState.summary) {
      // A <textarea>'s live value is `.value`, not `.innerHTML` — setting innerHTML after
      // mount changes the default/child text but leaves the displayed value blank.
      summaryInputRef.current.value = editState.summary
      charCountLabelRef.current.innerHTML = `${editState.summary.length}/${detailRestrictions.maxSummaryLength}`
    }
    isComplete(editState.summary)
  // eslint-disable-next-line react-hooks/exhaustive-deps -- ref.current dep is deliberate (re-run once the element mounts); removing it could skip the effect
  }, [summaryInputRef.current, charCountLabelRef.current, editState.summary])

  // On text change, set state
  const summaryTextChanged = (e) => {
    let newText = e.target.value
    reduxDispatch(editEventStateActions.setSummary(newText))
    charCountLabelRef.current.innerHTML = `${newText.length}/${detailRestrictions.maxSummaryLength}`
    isComplete(newText)
  }

  return (
    <div className={`edit-section ${getBorderClass()}`}>
      <h3 className="section-heading">Summary</h3>
      {/* Summary */}
      <textarea ref={summaryInputRef}
        className="field resize-y overflow-auto"
        rows={6}
        maxLength={detailRestrictions.maxSummaryLength}
        placeholder={`Summary (max ${detailRestrictions.maxSummaryLength})`}
        onChange={(e) => summaryTextChanged(e)} />

      {/* char count */}
      <label ref={charCountLabelRef} className="field-hint text-right"></label>

      {/* Error display */}
      {error && <p className="field-error">{error}</p>}
    </div>
  )
}
