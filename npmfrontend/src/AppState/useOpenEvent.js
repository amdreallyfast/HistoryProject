import { useState } from "react"
import { useDispatch, useStore } from "react-redux"
import { backendToFrontend } from "../api/eventMapper"
import { getAllRevisions } from "../api/historyEventApi"
import { eventStateActions } from "./stateSliceEvent"
import { mouseStateActions } from "./stateSliceMouseInfo"

// Shows an event that may not be among the loaded ones, e.g. a cited source.
export function useOpenEvent() {
  const store = useStore()
  const reduxDispatch = useDispatch()
  const [error, setError] = useState(null)

  const openEvent = async (eventId) => {
    setError(null)
    try {
      if (!store.getState().eventReducer.allEvents?.some((e) => e.eventId === eventId)) {
        const revisions = (await getAllRevisions(eventId)).map(backendToFrontend)
        reduxDispatch(eventStateActions.upsertEventRevisions({ eventId, revisions }))
      }
      // SearchSectionMain owns selecting an event: it asks first if an edit would be lost.
      reduxDispatch(mouseStateActions.setPendingGlobeEventSelection({ eventId, centerView: true }))
    } catch (err) {
      setError(err.message)
    }
  }
  return { openEvent, error }
}
