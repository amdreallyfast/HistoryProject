import { useState, useEffect, useRef } from "react"
import { useSelector, useDispatch } from "react-redux"
import { eventStateActions } from "../AppState/stateSliceEvent"
import { cameraStateActions } from "../AppState/stateSliceCamera"
import { selectedEventStateActions } from "../AppState/stateSliceSelectedEvent"
import { selectEvent } from "../AppState/selectEvent"
import { getLatestRevisions } from "../AppState/getLatestRevisions"
import { useLoadedEvents, formatYearRange } from "../AppState/useLoadedEvents"
import { editEventStateActions } from "../AppState/stateSliceEditEvent"
import { mouseStateActions } from "../AppState/stateSliceMouseInfo"
import { getRandom } from "../api/historyEventApi"
import { selectHasUnsavedEdits } from "../DetailsSection/Edit/editHasChanges"
import { backendToFrontend } from "../api/eventMapper"

// Search and Shuffle load this many random events (claudePlans/13).
const RANDOM_COUNT = 100

export function SearchSectionMain() {
  // The search filter values are captured from the inputs but not yet applied to the query.
  /* eslint-disable no-unused-vars */
  const [searchText, setSearchText] = useState()
  const [lowerBoundYear, setLowerBoundYear] = useState()
  const [upperBoundYear, setUpperBoundYear] = useState()
  /* eslint-enable no-unused-vars */
  const [searchError, setSearchError] = useState(null)
  const [loading, setLoading] = useState(false)
  // Only the newest request may update the list (startup load and quick re-clicks overlap).
  const latestRequestRef = useRef(0)

  const selectedEvent = useSelector((state) => state.eventReducer.selectedEvent)
  const allEvents = useSelector((state) => state.eventReducer.allEvents)
  const editModeOn = useSelector((state) => state.editEventReducer.editModeOn)
  const editHasUnsavedChanges = useSelector(selectHasUnsavedEdits)
  const newEventAwaitingPlacement = useSelector((state) => state.editEventReducer.newEventAwaitingPlacement)
  const pendingGlobeEventSelection = useSelector((state) => state.mouseInfoReducer.pendingGlobeEventSelection)
  const reduxDispatch = useDispatch()

  // `centerView`: also turn the globe to the event's pin. For every way of picking an event except
  // clicking it on the globe, where it is already in view.
  const onEventClicked = (eventId, { centerView = false } = {}) => {
    // Ignore search-result clicks while awaiting globe placement for a new event.
    if (newEventAwaitingPlacement) return

    // Look up the latest revision from current allEvents
    const isSelected = selectedEvent?.eventId === eventId
    const eventJson = getLatestRevisions(allEvents).find(ev => ev.eventId === eventId)
    const centerOn = centerView && !isSelected ? eventJson?.primaryLoc : null

    // In edit mode with changes that aren't in a saved draft, ask first (DiscardPrompt comes back here on Discard).
    if (editModeOn) {
      if (editHasUnsavedChanges) {
        reduxDispatch(editEventStateActions.requestExit({ eventId, centerOn }))
        return
      }
      reduxDispatch(editEventStateActions.endEditMode())
    }

    // If already selected, de-select.
    if (isSelected) {
      reduxDispatch(eventStateActions.setSelectedEvent(null))
      reduxDispatch(selectedEventStateActions.clear())
      return
    }

    if (!eventJson) return

    // Select this event (globe/search highlight + details panel, with sphere-point conversion)
    selectEvent(reduxDispatch, eventJson)
    if (centerOn) reduxDispatch(cameraStateActions.centerOn(centerOn))
  }

  const onSearchTextChanged = (e) => {
    setSearchText(e.target.value)
  }

  const onSearchTextKeyUp = (e) => {
    if (e.key == "Enter") {
      onSearchClicked()
    }
  }

  const onSearchClicked = async () => {
    const request = ++latestRequestRef.current
    setSearchError(null)
    setLoading(true)

    try {
      const rawEvents = await getRandom(RANDOM_COUNT)
      if (request !== latestRequestRef.current) return
      const frontendEvents = rawEvents.map(backendToFrontend)
      reduxDispatch(eventStateActions.setAllEvents(frontendEvents))
    }
    catch (error) {
      if (request !== latestRequestRef.current) return
      console.error({ "SearchSectionMain.onSearchClicked": error.message })
      setSearchError(error.message)
    }
    finally {
      if (request === latestRequestRef.current) setLoading(false)
    }
  }

  // Load a random sample on startup, so the globe and timeline aren't empty until Search.
  useEffect(() => {
    onSearchClicked()
  // eslint-disable-next-line react-hooks/exhaustive-deps -- once, on mount
  }, [])

  // Bridge clicks elsewhere (globe, timeline, a cited source) to event selection. They set
  // pendingGlobeEventSelection with just the eventId; this component owns the full selection logic (sphere point
  // conversion, selectedEventStateActions.load), so it handles it here.
  useEffect(() => {
    if (!pendingGlobeEventSelection) return
    reduxDispatch(mouseStateActions.setPendingGlobeEventSelection(null))
    onEventClicked(pendingGlobeEventSelection.eventId, pendingGlobeEventSelection)
  // eslint-disable-next-line react-hooks/exhaustive-deps -- deps deliberately narrow; the handler is recreated each render and would re-run this every render
  }, [pendingGlobeEventSelection])

  // Track previous allEvents reference so the re-sync below only fires when
  // allEvents itself changed (new submit), not when selectedEvent changes (user
  // browsing revision history).
  const prevAllEventsRef = useRef(null)

  // When allEvents changes (after an edit submit), re-sync selectedEvent to latest revision.
  useEffect(() => {
    const allEventsChanged = prevAllEventsRef.current !== allEvents
    prevAllEventsRef.current = allEvents
    if (!allEventsChanged || !allEvents || !selectedEvent) return

    const latest = getLatestRevisions(allEvents).find(e => e.eventId === selectedEvent.eventId)
    if (!latest || latest.revision === selectedEvent.revision) return

    selectEvent(reduxDispatch, latest)
  }, [allEvents, selectedEvent, reduxDispatch])

  // Latest revision per event, sorted by title, each with its color (shared with the
  // timeline). Sorting keeps the order independent of edit history: without it,
  // upsertEventRevisions rebuilds allEvents as [...others, ...revisions] after a submit and the
  // event you just edited would jump to the bottom. Highlighting is keyed on eventId.
  const loadedEvents = useLoadedEvents()

  return (
    // The form stays put; only the results list scrolls.
    <div className="flex h-full min-h-0 flex-col gap-3.5 p-[18px] text-left">
      <h2 className="m-0 font-display text-lg font-semibold tracking-[0.01em]">History Project</h2>

      <label className="flex flex-col gap-1.5 text-xs text-ink-muted">
        Search titles, descriptions, sources, tags
        <input type='search'
          data-testid="search-input"
          className='field text-sm'
          placeholder='e.g. Carthage, 1762, treaty'
          onChange={onSearchTextChanged}
          onKeyUp={onSearchTextKeyUp} />
      </label>

      {/* Year filters: captured, not applied yet (search runs "random 100" for now). */}
      <div className="grid grid-cols-2 gap-2">
        <label className="flex flex-col gap-1.5 text-xs text-ink-muted">
          From
          <input type='number' className='field text-sm' placeholder='Year'
            onChange={(e) => setLowerBoundYear(e.target.value)} />
        </label>
        <label className="flex flex-col gap-1.5 text-xs text-ink-muted">
          To
          <input type='number' className='field text-sm' placeholder='Year'
            onChange={(e) => setUpperBoundYear(e.target.value)} />
        </label>
      </div>

      <button type='button' data-testid="search-button" className='btn-primary w-full' onClick={onSearchClicked} disabled={loading}>
        {loading && <span aria-hidden="true" className="size-4 animate-spin rounded-full border-2 border-accent-ink/30 border-t-accent-ink" />}
        {loading ? "Loading…" : "Search"}
      </button>

      {loading && (
        <p data-testid="search-loading" role="status" className="m-0 text-xs text-ink-faint">
          Loading events… The server can take a while to wake up.
        </p>
      )}

      {searchError && (
        <p className="m-0 text-sm text-danger-soft">Error loading events: {searchError}</p>
      )}

      {loadedEvents && (
        <>
          <div className="flex items-center justify-between border-t border-white/10 pt-3 text-xs text-ink-faint">
            <span data-testid="search-result-count">{loadedEvents.length} random events</span>
            <button type='button' data-testid="shuffle-button" className='btn-secondary min-h-7 px-2.5 text-xs' onClick={onSearchClicked} disabled={loading}>
              Shuffle
            </button>
          </div>
          <ul data-testid="search-results" className="-mx-1 m-0 flex min-h-0 flex-1 list-none flex-col gap-0.5 overflow-y-auto px-1 py-0">
            {loadedEvents.map(({ event, color }) => {
              const selected = event.eventId === selectedEvent?.eventId
              return (
                <li key={event.eventId}>
                  <button
                    type='button'
                    data-testid="search-result-item"
                    aria-current={selected ? "true" : undefined}
                    className={`row-item flex w-full items-center gap-2.5 px-2.5 py-2 text-sm ${selected ? "row-item-selected" : "text-[#d7deec]"}`}
                    onClick={() => onEventClicked(event.eventId, { centerView: true })}
                  >
                    <span aria-hidden="true" data-testid="search-result-swatch" className="h-2.5 w-2.5 flex-none rounded-[3px]" style={{ background: color }} />
                    <span data-testid="search-result-title" className="flex-1">{event.title}</span>
                    <span className="whitespace-nowrap text-xs font-normal text-ink-faint">{formatYearRange(event.eventTime)}</span>
                  </button>
                </li>
              )
            })}
          </ul>
        </>
      )}
    </div>
  )
}
