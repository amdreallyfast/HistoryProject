import { useEffect } from "react"
import { useDispatch, useSelector } from "react-redux"
import { v4 as uuid } from "uuid"
import { editSourcesStateActions } from "../../AppState/stateSliceEditSources"
import { EditSource } from "./EditSource"
import { selectEditProblems } from "./editValidation"

export function EditEventSources() {
  const isSource = useSelector((state) => state.editEventReducer.eventIsCreationOfSource)
  const loadedSources = useSelector((state) => state.editEventReducer.sources)
  const editSources = useSelector((state) => state.editSources)
  const problems = useSelector(selectEditProblems).filter((p) => p.section === "sources")
  const reduxDispatch = useDispatch()

  // On load: populate the editSources slice from the event's sources array. Always, including
  // an empty array: nothing else resets this slice, so skipping the load for an event with no
  // sources (every new event) left the previously edited event's sources in place.
  useEffect(() => {
    reduxDispatch(editSourcesStateActions.loadSources(loadedSources ?? []))
  }, [loadedSources, reduxDispatch])

  return (
    <div data-testid="edit-sources-section" className={`edit-section ${problems.length ? "edit-section-invalid" : ""}`}>
      {/* Header row. "Add source" lives here, not under the last source, so it can't be
          read as "add something to that source". */}
      <div className="flex flex-row items-center justify-between">
        <h3 className="section-heading">Sources</h3>
        <button
          data-testid="add-source-button"
          className="btn-quiet min-h-8 px-2.5 text-xs"
          onClick={() => reduxDispatch(editSourcesStateActions.newSource({ id: uuid() }))}
        >
          + Add source
        </button>
      </div>

      {isSource && Object.keys(editSources).length === 0 && (
        <span className="field-hint">Optional, because this event is itself a source.</span>
      )}

      {Object.keys(editSources).map((editId) => (
        <EditSource key={editId} editId={editId} problems={problems.filter((p) => p.sourceId === editId)} />
      ))}

      {/* Problems of the section itself (no sources); each source shows its own. */}
      {problems.filter((p) => !p.sourceId).map((p) => <p key={p.slot} className="field-error">{p.message}</p>)}
    </div>
  )
}
