import { createSelector, createSlice } from "@reduxjs/toolkit"
import { getLatestRevisions } from "./getLatestRevisions"
import { eventStateActions } from "./stateSliceEvent"
import { buildLinks, highlightedEventIds, highlightedLinks } from "./eventLinks"

const initialState = {
  // The line that was selected: { kind, tag | eventId, eventIds } or null. See eventLinks.js.
  highlight: null,
  hiddenKinds: [],
  writingsOnTagLines: true,
}

export const stateSliceLinks = createSlice({
  name: "stateSliceLinks",
  initialState,
  reducers: {
    setHighlight: (state, action) => { state.highlight = action.payload },
    clearHighlight: (state) => { state.highlight = null },
  },
  extraReducers: (builder) => {
    builder
      // Selecting an event on the highlighted line keeps the line, so it can be followed event by
      // event. Any other event, or none, drops it.
      .addCase(eventStateActions.setSelectedEvent, (state, action) => {
        if (!state.highlight?.eventIds.includes(action.payload?.eventId)) state.highlight = null
      })
      .addCase(eventStateActions.setAllEvents, (state) => { state.highlight = null })
  },
})

export const linkStateActions = stateSliceLinks.actions

const selectEvents = createSelector(
  (state) => state.eventReducer.allEvents,
  (allEvents) => getLatestRevisions(allEvents) ?? [])
const selectOptions = createSelector(
  (state) => state.linkReducer.writingsOnTagLines,
  (writingsOnTagLines) => ({ writingsOnTagLines }))
const selectLinks = createSelector(selectEvents, selectOptions, buildLinks)

// The lines to draw, and what is lit up: { links, hasLinks, litLinkIds, litEventIds, anyLit }. Without a
// selected line, the selected event's own lines are lit.
export const selectLinkView = createSelector(
  selectEvents, selectOptions, selectLinks,
  (state) => state.linkReducer.highlight,
  (state) => state.linkReducer.hiddenKinds,
  (state) => state.eventReducer.selectedEvent?.eventId,
  (events, options, allLinks, highlight, hiddenKinds, selectedEventId) => {
    const shown = allLinks.filter((l) => !hiddenKinds.includes(l.kind))
    const lit = highlight
      ? highlightedLinks(shown, highlight)
      : shown.filter((l) => !l.quiet && (l.from === selectedEventId || l.to === selectedEventId))
    const litLinkIds = new Set(lit.map((l) => l.id))
    const litEventIds = new Set(highlight ? highlightedEventIds(events, allLinks, highlight, options) : lit.flatMap((l) => [l.from, l.to]))
    if (selectedEventId) litEventIds.add(selectedEventId)
    return {
      links: shown.filter((l) => !l.quiet || litLinkIds.has(l.id)),
      hasLinks: allLinks.length > 0, // also those that are drawn only when selected
      litLinkIds,
      litEventIds,
      anyLit: litEventIds.size > 0,
    }
  })

const NO_LINKS = new Set()
// The ids of the selected line's links; none while only an event is selected. The details panel marks
// the sources these belong to: marking all of an event's sources just for opening it says nothing.
export const selectHighlightedLinkIds = (state) =>
  state.linkReducer.highlight ? selectLinkView(state).litLinkIds : NO_LINKS

// Highlights a line, e.g. { kind: "tag", tag: "Julius Caesar" }.
export const highlightLine = (line) => (dispatch, getState) => {
  const state = getState()
  const eventIds = highlightedEventIds(selectEvents(state), selectLinks(state), line, selectOptions(state))
  dispatch(linkStateActions.setHighlight({ ...line, eventIds }))
}
