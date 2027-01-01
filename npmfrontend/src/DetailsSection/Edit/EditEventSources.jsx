import { useState } from "react"
import { useDispatch, useSelector } from "react-redux"
import { editEventStateActions } from "../../AppState/stateSliceEditEvent"
import { drawsOn, linkOf, supportedBy } from "../citationLinks"
import { EditCitation } from "./EditCitation"
import { SourceSearch } from "./SourceSearch"
import { selectEditProblems } from "./editValidation"

// The event's sources, each found by a search of the source events (claudePlans/17). A source has
// two lists: what supports it, and what it drew on (claudePlans/18).
// `onEnterNewSource` leaves this event as a draft to enter a source the search doesn't have.
export function EditEventSources({ onEnterNewSource, saving }) {
  const { eventIsCreationOfSource: isSource, sourceKind, isbn, citations } = useSelector((state) => state.editEventReducer)
  const typedSources = useSelector((state) => state.editEventReducer.sources)
  // Only works draw on other works. Kept in sight while there is something in it.
  const showDrawsOn = isSource && (sourceKind !== "Object" || citations.some((c) => linkOf(c, isSource) === drawsOn))
  const shared = { onEnterNewSource, saving }

  return (
    <>
      <SourceList {...shared} link={supportedBy} typedSources={typedSources}
        heading={isSource ? "Supported by" : "Sources"}
        emptyHint={isSource && (isbn && sourceKind === "Modern"
          ? "Optional. The ISBN publishing record is what shows when it appeared."
          : "Why to believe when and where it was made, such as a modern study.")} />
      {showDrawsOn && (
        <SourceList {...shared} link={drawsOn} typedSources={NO_SOURCES} heading="Draws on"
          emptyHint="Optional. Other works it studied. Background, not a reason to believe its dates." />
      )}
    </>
  )
}

const NO_SOURCES = []

function SourceList({ link, heading, emptyHint, typedSources, onEnterNewSource, saving }) {
  const isSource = useSelector((state) => state.editEventReducer.eventIsCreationOfSource)
  const eventId = useSelector((state) => state.editEventReducer.eventId)
  const allCitations = useSelector((state) => state.editEventReducer.citations)
  const citations = allCitations.filter((c) => linkOf(c, isSource) === link)
  const problems = useSelector(selectEditProblems).filter((p) => p.section === "sources"
    && (p.sourceId ? citations.some((c) => c.sourceEventId === p.sourceId) : link === supportedBy))
  const reduxDispatch = useDispatch()
  // null = closed; otherwise { typedIndex }, which typed-in source is being looked for, if any.
  const [search, setSearch] = useState(null)
  const typedSource = typedSources[search?.typedIndex]

  const onPick = (source) => {
    reduxDispatch(editEventStateActions.addCitation({
      citation: { sourceEventId: source.eventId, link, whereInSource: typedSource?.whereInSource ?? "", source },
      typedIndex: search.typedIndex,
    }))
    setSearch(null)
  }

  return (
    <div data-testid={link === drawsOn ? "edit-draws-on-section" : "edit-sources-section"} className={`edit-section ${problems.length ? "edit-section-invalid" : ""}`}>
      {/* Header row. "Add source" lives here, not under the last source, so it can't be
          read as "add something to that source". */}
      <div className="flex flex-row items-center justify-between">
        <h3 className="section-heading">{heading}</h3>
        <button
          data-testid={link === drawsOn ? "add-draws-on-button" : "add-source-button"}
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
          citedIds={allCitations.map((c) => c.sourceEventId)}
          onPick={onPick}
          onClose={() => setSearch(null)}
          onEnterNewSource={() => onEnterNewSource(link)}
          saving={saving}
        />
      )}

      {emptyHint && citations.length === 0 && !search && <span className="field-hint">{emptyHint}</span>}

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
