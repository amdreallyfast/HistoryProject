import { useDispatch, useSelector } from "react-redux"
import { tagLink } from "../../AppState/eventLinks"
import { highlightLine, linkStateActions } from "../../AppState/stateSliceLinks"

export function DisplayEventHeader() {
  const selectedEventState = useSelector((state) => state.selectedEventReducer)
  const highlight = useSelector((state) => state.linkReducer.highlight)
  const reduxDispatch = useDispatch()

  const isFollowed = (tag) => highlight?.kind === tagLink && highlight.tag === tag
  const onTagClicked = (tag) =>
    reduxDispatch(isFollowed(tag) ? linkStateActions.clearHighlight() : highlightLine({ kind: tagLink, tag }))

  return (
    <div className="flex flex-col gap-2.5">
      <h2 data-testid="details-event-title" className="m-0 font-display text-xl font-semibold leading-snug text-ink">
        {selectedEventState.title}
      </h2>
      {selectedEventState.tags?.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {selectedEventState.tags.map((t) => (
            <button key={t} type="button" data-testid="display-tag" title="Highlight the loaded events with this tag"
              aria-pressed={isFollowed(t)} onClick={() => onTagClicked(t)}
              className="chip transition-colors hover:bg-accent/30 aria-pressed:bg-accent aria-pressed:text-accent-ink">
              {t}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
