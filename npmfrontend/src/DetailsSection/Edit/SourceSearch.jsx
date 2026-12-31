import { useEffect, useRef, useState } from "react"
import { useSourceSearch } from "../../api/useSourceSearch"
import { sourceByline } from "../sourceByline"

const MAX_RESULTS = 20 // Citations.MaxSearchResults on the backend

// Finds a source event to cite. The only way to add a source (claudePlans/17).
export function SourceSearch({ initialText, ownEventId, citedIds, onPick, onClose, onEnterNewSource, saving }) {
  const [text, setText] = useState(initialText)
  const { data, isError, error, refetch, outdated } = useSourceSearch(text.trim())
  const results = data?.filter((s) => s.eventId !== ownEventId)

  // Opens at the bottom of the panel, where it would be mostly out of sight.
  const boxRef = useRef(null)
  const loaded = data !== undefined
  useEffect(() => { boxRef.current.scrollIntoView({ block: "nearest" }) }, [loaded])

  return (
    <div ref={boxRef} data-testid="source-search" className="card gap-2">
      <div className="flex items-center gap-2">
        <input
          type="search"
          className="field min-w-0 flex-1 text-sm"
          aria-label="Search sources"
          placeholder="Title, author or ISBN"
          maxLength={256}
          autoFocus
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
        <button className="btn-icon" aria-label="Close source search" onClick={onClose}>✕</button>
      </div>

      {isError ? (
        <div role="alert" className="flex items-center gap-2 text-xs text-danger-soft">
          <span>{error.message}</span>
          <button className="btn-quiet min-h-7 px-2 text-xs" onClick={() => refetch()}>Try again</button>
        </div>
      ) : (
        <ul aria-busy={outdated} className={`m-0 flex max-h-56 list-none flex-col overflow-y-auto p-0 ${outdated ? "opacity-60" : ""}`}>
          {results?.map((source) => {
            const cited = citedIds.includes(source.eventId)
            return (
              <li key={source.eventId}>
                <button
                  data-testid="source-search-result"
                  className="row-item flex w-full flex-col px-2 py-1.5 text-sm text-ink disabled:opacity-50"
                  disabled={cited}
                  onClick={() => onPick(source)}
                >
                  <span className="break-words">{source.title}</span>
                  <span className="text-xs text-ink-faint">{cited ? "Already added" : sourceByline(source)}</span>
                </button>
              </li>
            )
          })}
        </ul>
      )}
      <span role="status" className="field-hint">
        {outdated && !isError && "Searching…"}
        {!outdated && results?.length === 0 && "No source found."}
        {!outdated && data?.length === MAX_RESULTS && `Showing the first ${MAX_RESULTS}. Type more to narrow it down.`}
      </span>

      <div className="flex flex-col items-start gap-1 border-t border-white/[0.08] pt-2">
        <button className="btn-quiet min-h-8 px-2.5 text-xs" onClick={onEnterNewSource} disabled={saving}>
          {saving ? "Saving…" : "Not listed? Enter a new source"}
        </button>
        <span className="field-hint">Saves this event as your draft, so you can come back to it.</span>
      </div>
    </div>
  )
}
