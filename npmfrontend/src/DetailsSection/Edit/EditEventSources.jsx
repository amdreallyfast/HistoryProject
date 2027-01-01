import { useState } from "react"
import { useDispatch, useSelector } from "react-redux"
import { editEventStateActions } from "../../AppState/stateSliceEditEvent"
import { EditCitation } from "./EditCitation"
import { SourceSearch } from "./SourceSearch"
import { selectEditProblems } from "./editValidation"

// The event's sources, each found by a search of the source events (claudePlans/17).
// `onEnterNewSource` leaves this event as a draft to enter a source the search doesn't have.
export function EditEventSources({ onEnterNewSource, saving }) {
  const isSource = useSelector((state) => state.editEventReducer.eventIsCreationOfSource)
  const eventId = useSelector((state) => state.editEventReducer.eventId)
  const citations = useSelector((state) => state.editEventReducer.citations)
  const typedSources = useSelector((state) => state.editEventReducer.sources)
  const problems = useSelector(selectEditProblems).filter((p) => p.section === "sources")
  const reduxDispatch = useDispatch()
  // null = closed; otherwise { typedIndex }, which typed-in source is being looked for, if any.
  const [search, setSearch] = useState(null)
  const typedSource = typedSources[search?.typedIndex]

  const onPick = (source) => {
    reduxDispatch(editEventStateActions.addCitation({
      citation: { sourceEventId: source.eventId, whereInSource: typedSource?.whereInSource ?? "", source },
      typedIndex: search.typedIndex,
    }))
    setSearch(null)
  }

  return (
    <div data-testid="edit-sources-section" className={`edit-section ${problems.length ? "edit-section-invalid" : ""}`}>
      {/* Header row. "Add source" lives here, not under the last source, so it can't be
          read as "add something to that source". */}
      <div className="flex flex-row items-center justify-between">
        <h3 className="section-heading">Sources</h3>
        <button
          data-testid="add-source-button"
          className="btn-quiet min-h-8 px-2.5 text-xs"
          onClick={() => setSearch({})}
          disabled={search !== null}
        >
          + Add source
        </button>
      </div>

      {search && (
        <SourceSearch
          key={search.typedIndex ?? "new"}
          initialText={typedSource?.title ?? ""}
          ownEventId={eventId}
          citedIds={citations.map((c) => c.sourceEventId)}
          onPick={onPick}
          onClose={() => setSearch(null)}
          onEnterNewSource={onEnterNewSource}
          saving={saving}
        />
      )}

      {isSource && citations.length === 0 && !search && (
        <span className="field-hint">Optional, because this event is itself a source.</span>
      )}

      {citations.map((citation) => (
        <EditCitation
          key={citation.sourceEventId}
          citation={citation}
          problems={problems.filter((p) => p.sourceId === citation.sourceEventId)}
        />
      ))}

      {typedSources.length > 0 && (
        <div data-testid="typed-sources" className="card text-xs text-ink-muted">
          <span>Typed in before sources were events of their own. Find each one to keep it in the new revision.</span>
          {typedSources.map((source, index) => (
            <div key={index} className="flex items-center justify-between gap-2">
              <span className="min-w-0 break-words text-ink">{source.title || "Untitled"}</span>
              <button className="btn-quiet min-h-7 px-2 text-xs" onClick={() => setSearch({ typedIndex: index })}>Find</button>
            </div>
          ))}
        </div>
      )}

      {/* Problems of the section itself (no sources); each source shows its own. */}
      {problems.filter((p) => !p.sourceId).map((p) => <p key={p.slot} className="field-error">{p.message}</p>)}
    </div>
  )
}
