import { createSlice } from "@reduxjs/toolkit";

const initialState = {
  eventId: null,
  revision: null,
  title: null,
  tags: [],
  eventIsCreationOfSource: false,
  sourceTitle: null,
  sourceKind: null,
  checkAt: null,
  isbn: null,
  noIsbnAvailable: false,
  sourceAuthors: [],
  imageDataUrl: null,
  // Backend image row id; carried into edit mode so an unchanged image is reused, not re-uploaded.
  imageId: null,
  summary: null,
  eventTime: {
    earliestYear: null,
    earliestMonth: null,
    earliestDay: null,
    latestYear: null,
    latestMonth: null,
    latestDay: null,
  },
  citations: [],
  sources: [],  // typed in before citations existed
  revisionAuthor: "",
  primaryLoc: null,
  regionBoundaries: [],
}

export const stateSliceSelectedEvent = createSlice({
  name: "stateSliceSelectedEvent",
  initialState,
  reducers: {
    load: (state, action) => {
      console.log({ "stateSliceSelectedEvent: load": action.payload })

      return {
        ...initialState,
        eventId: action.payload.eventId,
        revision: action.payload.revision ?? null,
        title: action.payload.title,
        tags: action.payload.tags || [],
        eventIsCreationOfSource: action.payload.eventIsCreationOfSource || false,
        sourceTitle: action.payload.sourceTitle || null,
        sourceKind: action.payload.sourceKind || null,
        checkAt: action.payload.checkAt || null,
        isbn: action.payload.isbn || null,
        noIsbnAvailable: action.payload.noIsbnAvailable || false,
        sourceAuthors: action.payload.sourceAuthors || [],
        imageDataUrl: action.payload.imageDataUrl || null,
        imageId: action.payload.imageId ?? null,
        summary: action.payload.summary || null,
        eventTime: action.payload.eventTime || initialState.eventTime,
        citations: action.payload.citations || [],
        sources: action.payload.sources || [],
        primaryLoc: action.payload.primaryLoc || null,
        regionBoundaries: action.payload.regionBoundaries || [],
        revisionAuthor: action.payload.revisionAuthor || "",
      }
    },
    clear: () => initialState,
  }
})

export const selectedEventStateActions = stateSliceSelectedEvent.actions
