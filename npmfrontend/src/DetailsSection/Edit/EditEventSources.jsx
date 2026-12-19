import { useEffect, useState } from "react"
import { useDispatch, useSelector } from "react-redux"
import { EditSource } from "./EditSource"
import { v4 as uuid } from "uuid"
import { editSourcesStateActions } from "../../AppState/stateSliceEditSources"

export function EditEventSources() {
  const editState = useSelector((state) => state.editEventReducer)
  const editSources = useSelector((state) => state.editSources)

  const reduxDispatch = useDispatch()

  const [sources, setSources] = useState([])
  const [error, setError] = useState(null)

  // Validation function
  const isComplete = (editSourcesObj) => {
    let editIds = Object.keys(editSourcesObj).filter(editId => editId != "sources")
    if (!editIds || editIds.length === 0) {
      setError("Must have at least one source")
      return false
    }
    setError(null)
    return true
  }

  // Determine border color based on validation state
  const getBorderClass = () => {
    if (error) {
      return "border-red-500 border-opacity-80 border-2"
    } else {
      return "border-green-600 border-opacity-80 border-2"
    }
  }

  // On load: populate the editSources slice from the event's sources array. Always, including
  // an empty array: nothing else resets this slice, so skipping the load for an event with no
  // sources (every new event) left the previously edited event's sources in place.
  useEffect(() => {
    console.log({ "EditEventSources.useEffect[editState.sources]": editState.sources })
    reduxDispatch(editSourcesStateActions.loadSources(editState.sources ?? []))
  }, [editState.sources, reduxDispatch])


  // // On sources changed
  // useEffect(() => {
  //   console.log({ "EditEventSources.useEffect[editSources.sources]": editSources.sources, "sources": sources })

  //   const deleteCallback = (editId) => {
  //     // Remove from the state machine
  //     // Note: This will trigger a change in editState.sources, which will trigger a re-render in
  //     // all EditSource objects. That re-rendering happens before this useEffect(...) is 
  //     // triggered, so need to handle possible null there.
  //     reduxDispatch(editSourcesStateActions.deleteSource(editId))
  //   }

  //   let editIds = Object.keys(editSources.sources)
  //   let reactElements = editIds.map((editId) => (
  //     <div key={editId} className="flex flex-col">
  //       <EditSource editId={editId} deleteCallback={deleteCallback} />
  //     </div>
  //   ))
  //   setSources(reactElements)
  //   console.log({ path: "create", sources: reactElements })
  // }, [editSources.sources])

  // On sources changed
  useEffect(() => {
    console.log({ "EditEventSources.useEffect[editSources]": editSources })

    const deleteCallback = (editId) => {
      // Remove from the state machine
      // Note: This will trigger a change in editState.sources, which will trigger a re-render in
      // all EditSource objects. That re-rendering happens before this useEffect(...) is 
      // triggered, so need to handle possible null there.
      reduxDispatch(editSourcesStateActions.deleteSource(editId))
    }

    let editIds = Object.keys(editSources).filter(editId => editId != "sources")
    let reactElements = editIds.map((editId) => (
      <div key={editId} className="flex flex-col">
        <EditSource editId={editId} deleteCallback={deleteCallback} />
      </div>
    ))
    setSources(reactElements)
    console.log({ path: "create", sources: reactElements })
    isComplete(editSources)
  }, [editSources, reduxDispatch])





  const onAddSourceClicked = (e) => {
    console.log({ "EditEventSources.onAddSourceClicked": e })
    // setSingleSourceEdit(
    //   (
    //     <details open>
    //       <summary>Things and such</summary>
    //       <EditSource
    //         startingId={null}
    //         startingTitle={"starting title"}
    //         startingIsbn={"74837hsdfkh2"}
    //         startingDetailedLocation={"chatper 7, paragraph 3"}
    //         submitCallback={callback} />
    //     </details>
    //   )
    // )

    let newId = uuid()
    reduxDispatch(editSourcesStateActions.newSource({
      id: newId,
      // title: `title for '${newId}'`
    }))

    // addSource(newId)
  }

  return (
    <div className={`flex flex-col m-1 rounded-md overflow-auto ${getBorderClass()}`}>
      {/* Header row. "Add source" lives here, not under the last source, so it can't be
          read as "add something to that source". */}
      <div className="flex flex-row items-center justify-between">
        <label className="text-xl m-1">Sources</label>
        <button
          data-testid="add-source-button"
          className="bg-gray-500 hover:bg-gray-700 text-white font-bold m-1 py-1 px-3 rounded"
          onClick={(e) => onAddSourceClicked(e)}
        >
          + Add source
        </button>
      </div>

      {sources}

      {/* Error display */}
      <label className="text-red-500 text-sm m-1 block text-left">{error}</label>
    </div>
  )
}
