import { useDispatch, useSelector } from "react-redux"
import { editEventStateActions } from "../../AppState/stateSliceEditEvent"
import { detailRestrictions } from "./detailRestrictions"
import { selectEditProblems } from "./editValidation"

export function EditEventSummary() {
  const summary = useSelector((state) => state.editEventReducer.summary) ?? ""
  const problems = useSelector(selectEditProblems).filter((p) => p.section === "summary")
  const reduxDispatch = useDispatch()
  const invalid = problems.length > 0

  return (
    <div className={`edit-section ${invalid ? "edit-section-invalid" : ""}`}>
      <h3 className="section-heading">Summary</h3>
      <textarea
        className={`field resize-y overflow-auto ${invalid ? "field-invalid" : ""}`}
        aria-invalid={invalid}
        rows={6}
        maxLength={detailRestrictions.maxSummaryLength}
        placeholder={`Summary (max ${detailRestrictions.maxSummaryLength})`}
        value={summary}
        onChange={(e) => reduxDispatch(editEventStateActions.setSummary(e.target.value))} />
      <span className="field-hint text-right">{summary.length}/{detailRestrictions.maxSummaryLength}</span>
      {problems.map((p) => <p key={p.slot} className="field-error">{p.message}</p>)}
    </div>
  )
}
