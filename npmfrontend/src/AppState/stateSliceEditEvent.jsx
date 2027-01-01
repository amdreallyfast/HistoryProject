import { createSlice } from "@reduxjs/toolkit";
import { v4 as uuid } from "uuid";
import { sourceTag, sourceTitleFromEventTitle, suggestedEventTitle } from "../DetailsSection/sourceKinds";

const initialState = {
  editModeOn: false,
  newEventAwaitingPlacement: false,
  newEventIsSource: false,  // "Create Source" was clicked

  eventId: null,
  revisionAuthor: "",
  title: null,
  tags: [],
  eventIsCreationOfSource: false,
  // About the source itself; used only when eventIsCreationOfSource (claudePlans/18).
  sourceTitle: null,
  sourceKind: null,   // a key of sourceKinds; null on sources from before kinds existed
  checkAt: null,      // where to check that the source is real
  isbn: null,
  noIsbnAvailable: false,
  sourceAuthors: [],  // names, in order
  imageDataUrl: null,
  summary: null,

  // Event time bounds
  eventTime: {
    earliestYear: null,   // required
    earliestMonth: null,  // optional
    earliestDay: null,    // optional
    latestYear: null,     // required
    latestMonth: null,    // optional
    latestDay: null,      // optional
  },

  // The source events this one relies on (claudePlans/17), in order. Format:
  //  { sourceEventId, link, whereInSource, source,   // link: see citationLinks; source: see backendToCitedSource
  //    circle }   // why it can't support this source (supportCircle), once EditCitation has checked
  citations: [],

  // Sources typed in before citations existed. Shown so they can be linked, never submitted.
  sources: [],

  // Format for location and region boundaries:
  //  {
  //    id,
  //    lat,
  //    long,
  //    x,
  //    y,
  //    z
  //  }
  primaryLoc: null,

  // Where the camera was last asked to go (CameraCentering), or null: { lat, long }. Each request
  // is a new object, so asking for the same place again works.
  cameraCenter: null,

  // Format:
  //  Same as primaryLoc.
  // Note: _Must_ be an array. Order is important for the "ear clipping" algorithm.
  regionBoundaries: [],

  // Whether the current region boundary can actually be rendered (correct winding AND
  // triangulates). Published by EditRegionMesh — which already triangulates to build the
  // mesh — and read by EditEvent to gate Submit, so the two never disagree and we never
  // triangulate twice. Default true = "no error / nothing to block". Resets automatically
  // on edit-mode enter/leave because every entry action spreads ...initialState.
  regionValid: true,

  // Can't put ThreeJs meshes into this state machine (function objects are non-serializable), so
  // use integer counters to indicate when there has been a change in meshes that the cursor
  // should be able to hover over.
  updatedPrimaryPinMeshInScene: 0,
  updatedRegionMeshesInScene: 0,

  // For use during clicking and dragging a single point or the entire region.
  // Note: Using "meshUuid" instead of "meshId" because ThreeJs uses the field "Id" as an
  // integer for some kind of counting, and it uses "uuid" for the global ID. I don't know why.
  // Format: null or
  //  {
  //    // Fixed for duration of click-and-drag.
  //    mesh: {
  //      name: <name>,
  //      uuid: <guid>,
  //      userData: {
  //        eventId: <eventId>,
  //        locationId: <spherePoint.Id>
  //      }
  //    },
  //
  //    // Fixed for duration of click-and-drag. Prevents click-and-drag from snapping the mesh's
  //    // origin to the cursor the moment the cursor moves a single pixel.
  //    // Note: Covers difference betwwen the 3D point where the raycast intersected a mesh and
  //    // where the rayasr intersected the globe underneath.
  //    initialOffsetQuaternion: { w, x, y, z },
  //
  //    // Continuously updated. Represents the movement of a mesh from its starting position to
  //    // wherever the cursor is currently intersecting the globe
  //    rotorQuaternion: { w, x, y, z }
  //  },
  clickAndDrag: null,

  // Snapshot of the event as it was when Edit was clicked, for change detection
  originalEvent: null,

  // The saved draft this edit was last saved to or resumed from (claudePlans/17), or null:
  //  { version, savedAt, content, imageDataUrl,   // as saved, to tell what changed since
  //    newerRevision }                            // { Revision, RevisionAuthor } or null
  draft: null,

  // Set while the "Discard your changes?" prompt is open (claudePlans/14): where the user was
  // going. { eventId } = to that event; {} = just out of the editor. null = no prompt.
  pendingExit: null,

  // Set while entering a source that a saved draft needs but the search didn't find: { title, link }
  // of that draft and of the citation it gets. Once the source is submitted, returnToDraft offers the way back:
  // { title, citation }.
  sourceForDraft: null,
  returnToDraft: null,
}

// The event's title follows the source's until the user gives it one of their own.
const withSource = (state, change) => {
  const follows = !state.title?.trim() || state.title === suggestedEventTitle(state.sourceKind, state.sourceTitle)
  const next = { ...state, ...change }
  return follows ? { ...next, title: suggestedEventTitle(next.sourceKind, next.sourceTitle) || null } : next
}

// A new one goes on top, next to the button that adds it.
const withCitation = (citations, citation) =>
  citations.some((c) => c.sourceEventId === citation.sourceEventId) ? citations : [citation, ...citations]

export const stateSliceEditEvent = createSlice({
  name: "stateSliceEditEvent",
  initialState,
  reducers: {
    setThing: (state, action) => {
      console.log("stateSliceEditEvent.setThing")
      return {
        ...state,
        thing: action.payload
      }
    },

    startEditMode: () => {
      // console.log("stateSliceEditEvent.startEditMode")

      // let eventId = action.payload.eventId
      return {
        ...initialState,
        editModeOn: true
      }
    },

    endEditMode: () => {
      // console.log("stateSliceEditEvent.endEditMode")
      return initialState
    },

    requestExit: (state, action) => ({ ...state, pendingExit: action.payload ?? {} }),

    cancelExit: (state) => ({ ...state, pendingExit: null }),

    loadEvent: (state, action) => {
      console.log({ "stateSliceEditEvent.loadEvent": action.payload })

      let event = action.payload
      let snapshot = {
        eventId: event.eventId,
        title: event.title,
        tags: event.tags || [],
        eventIsCreationOfSource: event.eventIsCreationOfSource || false,
        sourceTitle: event.sourceTitle || null,
        sourceKind: event.sourceKind || null,
        checkAt: event.checkAt || null,
        isbn: event.isbn || null,
        noIsbnAvailable: event.noIsbnAvailable || false,
        sourceAuthors: event.sourceAuthors || [],
        imageDataUrl: event.imageDataUrl || null,
        // Backend image row id of the revision being edited; if the image is left unchanged,
        // submit sends this as ExistingImageId instead of the bytes (EditEvent).
        imageId: event.imageId ?? null,
        summary: event.summary || null,
        eventTime: {
          earliestYear: event.eventTime?.earliestYear || null,
          earliestMonth: event.eventTime?.earliestMonth || null,
          earliestDay: event.eventTime?.earliestDay || null,
          latestYear: event.eventTime?.latestYear || null,
          latestMonth: event.eventTime?.latestMonth || null,
          latestDay: event.eventTime?.latestDay || null,
        },
        citations: event.citations || [],
        sources: event.sources || [],
        primaryLoc: event.primaryLoc || null,
        regionBoundaries: event.regionBoundaries || [],
      }
      return {
        ...initialState,
        ...snapshot,
        editModeOn: true,
        originalEvent: snapshot,
      }
    },

    // `event` and `original` come from parseDraftContent; `imageDataUrl` is a newly chosen image.
    // `citation`, if any, is a source entered for this draft.
    resumeDraft: (state, action) => {
      const { event, original, imageDataUrl, draft, citation } = action.payload
      return {
        ...initialState,
        ...event,
        citations: citation ? withCitation(event.citations, citation) : event.citations,
        imageDataUrl,
        editModeOn: true,
        originalEvent: original,
        draft,
      }
    },

    // There is one draft per account, so saving this edit replaced the draft it was a source for.
    setDraft: (state, action) => ({ ...state, draft: action.payload, sourceForDraft: null }),

    // Payload: { isSource } or { sourceForDraft }, or nothing for an ordinary new event.
    prepareNewEvent: (state, action) => {
      return {
        ...initialState,
        sourceForDraft: action.payload?.sourceForDraft ?? null,
        newEventIsSource: Boolean(action.payload?.isSource || action.payload?.sourceForDraft),
        newEventAwaitingPlacement: true,
      }
    },

    startNewEvent: (state, action) => {
      let spherePoint = action.payload
      let primaryLoc = {
        id: spherePoint.id,
        lat: spherePoint.lat,
        long: spherePoint.long,
        x: spherePoint.x,
        y: spherePoint.y,
        z: spherePoint.z,
      }
      const source = state.newEventIsSource
        ? { eventIsCreationOfSource: true, sourceKind: "Modern", tags: [sourceTag] }
        : {}
      // Empty snapshot except for the pin just placed, so the event counts as changed as soon
      // as the user enters anything, but leaving right after placing the pin doesn't ask.
      let blankSnapshot = {
        eventId: null,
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
        sources: [],
        primaryLoc,
        regionBoundaries: [],
        ...source,
      }
      return {
        ...initialState,
        editModeOn: true,
        newEventAwaitingPlacement: false,
        eventId: uuid(),
        ...source,
        sourceForDraft: state.sourceForDraft,
        primaryLoc,
        originalEvent: blankSnapshot,
      }
    },

    setRevisionAuthor: (state, action) => {
      console.log({ "stateSliceEditEvent.setRevisionAuthor": action.payload })

      return {
        ...state,
        revisionAuthor: action.payload.revisionAuthor
      }
    },

    setTitle: (state, action) => {
      console.log({ "stateSliceEditEvent.setTitle": action.payload })

      return {
        ...state,
        title: action.payload
      }
    },

    setTags: (state, action) => {
      console.log({ "stateSliceEditEvent.setTags": action.payload })

      return {
        ...state,
        tags: action.payload
      }
    },

    setEventIsCreationOfSource: (state, action) => {
      console.log({ "stateSliceEditEvent.setEventIsCreationOfSource": action.payload })

      const { eventIsCreationOfSource } = action.payload
      const otherTags = state.tags.filter((t) => t !== sourceTag)
      // The title stays as it is, and so does what was entered about the source, in case of a
      // misclick.
      if (!eventIsCreationOfSource) return { ...state, eventIsCreationOfSource, tags: otherTags }

      const next = {
        ...state,
        eventIsCreationOfSource,
        tags: [...otherTags, sourceTag].sort(),
        sourceKind: state.sourceKind ?? "Modern",
      }
      if (state.sourceTitle) return next
      const sourceTitle = sourceTitleFromEventTitle(state.title)
      return { ...next, sourceTitle, title: suggestedEventTitle(next.sourceKind, sourceTitle) || null }
    },

    setSourceTitle: (state, action) => withSource(state, { sourceTitle: action.payload }),
    setSourceKind: (state, action) => withSource(state, { sourceKind: action.payload }),
    setCheckAt: (state, action) => ({ ...state, checkAt: action.payload }),
    setIsbn: (state, action) => ({ ...state, isbn: action.payload }),
    setNoIsbnAvailable: (state, action) => ({ ...state, noIsbnAvailable: action.payload }),
    setSourceAuthors: (state, action) => ({ ...state, sourceAuthors: action.payload }),

    setImageDataUrl: (state, action) => {
      console.log({ "stateSliceEditEvent.setImageDataUrl": action.payload })

      let dataUrl = action.payload.dataUrl
      return {
        ...state,
        imageDataUrl: dataUrl
      }
    },

    // Clears the backend image Id as well as any uploaded bytes: an image loaded by Id has no
    // bytes here, so clearing only those would change nothing.
    removeImage: (state) => ({ ...state, imageDataUrl: null, imageId: null }),

    setSummary: (state, action) => {
      console.log({ "stateSliceEditEvent.setSummary": action.payload })

      return {
        ...state,
        summary: action.payload
      }
    },

    setEventTimeEarliestYear: (state, action) => {
      console.log({ "stateSliceEditEvent.setEventTimeEarliestYear": action.payload })

      return {
        ...state,
        eventTime: { ...state.eventTime, earliestYear: action.payload }
      }
    },

    setEventTimeEarliestMonth: (state, action) => {
      console.log({ "stateSliceEditEvent.setEventTimeEarliestMonth": action.payload })

      return {
        ...state,
        eventTime: { ...state.eventTime, earliestMonth: action.payload }
      }
    },

    setEventTimeEarliestDay: (state, action) => {
      console.log({ "stateSliceEditEvent.setEventTimeEarliestDay": action.payload })

      return {
        ...state,
        eventTime: { ...state.eventTime, earliestDay: action.payload }
      }
    },

    setEventTimeLatestYear: (state, action) => {
      console.log({ "stateSliceEditEvent.setEventTimeLatestYear": action.payload })

      return {
        ...state,
        eventTime: { ...state.eventTime, latestYear: action.payload }
      }
    },

    setEventTimeLatestMonth: (state, action) => {
      console.log({ "stateSliceEditEvent.setEventTimeLatestMonth": action.payload })

      return {
        ...state,
        eventTime: { ...state.eventTime, latestMonth: action.payload }
      }
    },

    setEventTimeLatestDay: (state, action) => {
      console.log({ "stateSliceEditEvent.setEventTimeLatestDay": action.payload })

      return {
        ...state,
        eventTime: { ...state.eventTime, latestDay: action.payload }
      }
    },

    // `typedIndex` is the position of the typed-in source that this one was found for, if any.
    addCitation: (state, action) => {
      const { citation, typedIndex } = action.payload
      return {
        ...state,
        citations: withCitation(state.citations, citation),
        sources: state.sources.filter((_, i) => i !== typedIndex),
      }
    },
    removeCitation: (state, action) => ({
      ...state,
      citations: state.citations.filter((c) => c.sourceEventId !== action.payload),
    }),
    setCitationLink: (state, action) => ({
      ...state,
      citations: state.citations.map((c) =>
        c.sourceEventId === action.payload.sourceEventId ? { ...c, link: action.payload.link } : c),
    }),
    setCitationCircle: (state, action) => ({
      ...state,
      citations: state.citations.map((c) =>
        c.sourceEventId === action.payload.sourceEventId ? { ...c, circle: action.payload.circle } : c),
    }),
    setWhereInSource: (state, action) => ({
      ...state,
      citations: state.citations.map((c) =>
        c.sourceEventId === action.payload.sourceEventId ? { ...c, whereInSource: action.payload.whereInSource } : c),
    }),

    offerReturnToDraft: (state, action) => ({ ...state, returnToDraft: action.payload }),
    dismissReturnToDraft: (state) => ({ ...state, returnToDraft: null }),

    setPrimaryLoc: (state, action) => {
      // console.log({ msg: "stateSliceEditEvent.setPrimaryLoc", payload: action.payload })

      let spherePoint = action.payload
      return {
        ...state,
        primaryLoc: {
          id: spherePoint.id,
          lat: spherePoint.lat,
          long: spherePoint.long,
          x: spherePoint.x,
          y: spherePoint.y,
          z: spherePoint.z
        },
      }
    },

    centerCameraOn: (state, action) => ({
      ...state,
      cameraCenter: { lat: action.payload.lat, long: action.payload.long },
    }),

    setUpdatedPrimaryPinMeshInScene: (state) => {
      // console.log({ msg: "stateSliceEditEvent.setUpdatedPrimaryPinMeshInScene", payload: action.payload })

      return {
        ...state,
        updatedPrimaryPinMeshInScene: state.updatedPrimaryPinMeshInScene + 1
      }
    },

    setRegionBoundaries: (state, action) => {
      // console.log({ msg: "stateSliceEditEvent.setRegionBoundaries", payload: action.payload })

      return {
        ...state,
        regionBoundaries: action.payload
      }
    },

    setRegionValid: (state, action) => {
      // console.log({ msg: "stateSliceEditEvent.setRegionValid", payload: action.payload })

      return {
        ...state,
        regionValid: action.payload
      }
    },

    setUpdatedRegionMeshesInScene: (state) => {
      // console.log({ msg: "stateSliceEditEvent.updatedRegionMeshesInScene", payload: action.payload })

      return {
        ...state,
        updatedRegionMeshesInScene: state.updatedRegionMeshesInScene + 1
      }
    },

    updateRegionBoundary: (state, action) => {
      // console.log({ msg: "stateSliceEditEvent.updateRegionBoundary", payload: action.payload })

      // Expected format: See comment block on field.
      let updatedLocation = action.payload
      let updatedBoundaries = state.regionBoundaries.map((regionBoundary) => {
        if (regionBoundary.id == updatedLocation.id) {
          // console.log("that's me")
          return updatedLocation
        }
        else {
          // Don't change the others
          // console.log("not this pin")
          return regionBoundary
        }
      })

      return {
        ...state,
        regionBoundaries: updatedBoundaries
      }
    },

    enableClickAndDrag: (state, action) => {
      // console.log({ msg: "stateSliceEditEvent.startClickAndDrag", payload: action.payload })

      // Expected format: See comment block on field.
      return {
        ...state,
        clickAndDrag: {
          mesh: action.payload.mesh,
          initialOffsetQuaternion: action.payload.initialOffsetQuaternion,
          rotorQuaternion: action.payload.rotorQuaternion
        }
      }
    },

    disableClickAndDrag: (state) => {
      // console.log({ msg: "stateSliceEditEvent.disableClickAndDrag", payload: action.payload })

      return {
        ...state,
        clickAndDrag: null
      }
    }
  }
})

export const editEventStateActions = stateSliceEditEvent.actions
