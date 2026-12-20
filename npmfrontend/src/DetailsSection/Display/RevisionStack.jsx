import { useQuery } from "@tanstack/react-query"
import { useSelector, useDispatch } from "react-redux"
import { getAllRevisions } from "../../api/historyEventApi"
import { backendToFrontend } from "../../api/eventMapper"
import { selectEvent } from "../../AppState/selectEvent"
import { formatRevisionDate } from "./formatRevisionDate"

export function RevisionStack({ eventId }) {
  const dispatch = useDispatch()
  const currentRevision = useSelector(state => state.selectedEventReducer.revision)

  const { data: revisions, isLoading, isError } = useQuery({
    queryKey: ["revisions", eventId],
    queryFn: () => getAllRevisions(eventId).then(rs => rs.map(backendToFrontend)),
    enabled: !!eventId,
    // Revisions only change when someone submits, and a submit from this client refreshes them
    // itself (EditEvent seeds this cache). React Query's defaults (refetch on every window
    // focus, data stale immediately) re-downloaded the whole history, images included, each
    // time the window regained focus and again right after a submit (seen in a HAR capture:
    // 4 extra 35-51 s, 11.7 MB reloads). Re-selecting an event after a minute still refetches,
    // so other people's edits show up.
    refetchOnWindowFocus: false,
    staleTime: 60_000,
  })

  const onRevisionClick = (rev) => {
    selectEvent(dispatch, rev)
  }

  if (isLoading) return <div className="text-xs text-ink-faint">Loading revisions...</div>
  if (isError || !revisions?.length) return null

  return (
    <div className="flex flex-col gap-2">
      <h3 className="section-heading">Revision history</h3>
      {/* Cap the height and scroll: revisions only ever grow (append-only edits), so a
          long-lived event's history would otherwise push the panel arbitrarily tall. */}
      <div className="flex max-h-48 flex-col gap-0.5 overflow-y-auto">
        {revisions.map(rev => {
          const current = rev.revision === currentRevision
          return (
            <button
              key={rev.revision}
              data-testid="revision-row"
              aria-current={current ? "true" : undefined}
              onClick={() => onRevisionClick(rev)}
              className={`row-item grid w-full grid-cols-[1fr_auto] items-baseline gap-2 px-2.5 py-1.5 text-[13px] ${current ? "row-item-selected" : "text-ink-soft"}`}
            >
              <span className="text-left">Rev {rev.revision} — {rev.revisionAuthor}</span>
              <span data-testid="revision-date" className="text-right text-xs font-normal text-ink-faint">{formatRevisionDate(rev.revisionDateTime)}</span>
            </button>
          )
        })}
      </div>
    </div>
  )
}
