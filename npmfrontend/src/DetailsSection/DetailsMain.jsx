// import { useQuery } from "@tanstack/react-query"
// import { useEffect, useState } from "react"
// import { useDispatch, useSelector } from "react-redux"
// import { editStateActions } from "../AppState/stateSliceEditPoi"
// import { reduce } from "lodash"

// async function fetchImage(url) {
//   let response = await fetch(url)
//   if (!response.ok) {
//     throw Error(`${response.status} (${response.statusText}): '${response.url}'`)
//   }
//   return response.blob()
// }

// export function DetailsDisplay({ }) {
//   const selectedPoi = useSelector((state) => state.poiReducer.selectedPoi)
//   const reduxDispatch = useDispatch()

//   let title = selectedPoi?.name.official
//   let description = selectedPoi?.flags.alt

//   // Note: Set the selectedPoi as a dependency so that the query does not run until the value is 
//   // not null.
//   const fetchImageQuery = useQuery({
//     queryKey: ["getFlagImg", selectedPoi],
//     queryFn: () => fetchImage(selectedPoi?.flags.svg),
//     enabled: !!selectedPoi
//   })
//   console.log({
//     status: fetchImageQuery.status,
//     fetching: fetchImageQuery.isFetching,
//     error: fetchImageQuery.error,
//     data: fetchImageQuery.data
//   })

//   let imageHtml = (<h1>No flag</h1>)
//   if (fetchImageQuery.isLoading && !fetchImageQuery.isFetching) {
//     // Idle query. It seems that "loading" is the default state, but only means that it is actually loading when combined with "isFetching" == true.
//     imageHtml = (<h1>Nothing selected</h1>)
//   }
//   else if (fetchImageQuery.isLoading) {
//     // console.log({ fetchImageQuery: "Loading" })
//     //??is this the default state? why does it say "loading" when there the query isn't running??
//     imageHtml = (<h1>Loading...</h1>)
//   }
//   else if (fetchImageQuery.isError) {
//     // console.log({ fetchImageQuery: "Error" })
//     imageHtml = (<pre>{JSON.stringify(fetchImageQuery.error)}</pre>)
//   }
//   else if (fetchImageQuery.isFetching) {
//     // console.log({ fetchImageQuery: "Refreshing" })
//     imageHtml = (<h1>Refreshing...</h1>)
//   }
//   else if (fetchImageQuery.isSuccess) {
//     // console.log({ fetchImageQuery: "Success. Setting image" })
//     // console.log({ "fetchImageQuery.data": fetchImageQuery.data })
//     let dataUrl = URL.createObjectURL(fetchImageQuery.data)
//     // console.log({ dataUrl: dataUrl })

//     // ??why will the Sweden flag not render unless I specify the width??
//     imageHtml = (<img src={dataUrl} />)
//   }
//   else {
//     console.log({ msg: "DetailsSection()", fetchImageQuery: "??something else going on??" })
//   }

//   return (
//     <div className='flex flex-col h-full border-2 border-green-500 overflow-auto items-start'>
//       <h1 className='m-1'>
//         {title}
//       </h1>
//       <div className='m-1'>
//         {imageHtml}
//       </div>
//       <p className='m-1 break-all text-left'>
//         {description}
//       </p>

//       <button
//         className="bg-gray-500 hover:bg-gray-700 text-white font-bold py-2 px-4 rounded"
//         onClick={() => reduxDispatch(editStateActions.startEditMode())}
//       >
//         Edit
//       </button>
//     </div>
//   )
// }

import { useSelector, useDispatch } from "react-redux"
import { EditEvent } from "./Edit/EditEvent";
import { DisplayEvent } from "./Display/DisplayEvent";
import { editEventStateActions } from "../AppState/stateSliceEditEvent";
import { DraftCard } from "./DraftCard"
import { ReturnToDraft } from "./ReturnToDraft"
import { useEditGuard } from "../Account/useEditGuard";

export function DetailsMain() {
  const guardEdit = useEditGuard()
  const editModeOn = useSelector((state) => state.editEventReducer.editModeOn)
  const newEventAwaitingPlacement = useSelector((state) => state.editEventReducer.newEventAwaitingPlacement)
  const newEventIsSource = useSelector((state) => state.editEventReducer.newEventIsSource)
  const sourceForDraft = useSelector((state) => state.editEventReducer.sourceForDraft)
  const selectedEventId = useSelector((state) => state.selectedEventReducer.eventId)
  const reduxDispatch = useDispatch()

  if (editModeOn) {
    return <EditEvent />
  }

  if (!selectedEventId || selectedEventId < 0) {
    if (newEventAwaitingPlacement) {
      return (
        <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center">
          <span className="text-sm text-ink-muted">
            {sourceForDraft
              ? `Your draft "${sourceForDraft.title || "Untitled"}" is saved. Click on the globe where the source was created.`
              : newEventIsSource ? "Click on the globe where the source was created." : "Click on the globe to place the new event."}
          </span>
          <button className="btn-quiet" onClick={() => reduxDispatch(editEventStateActions.endEditMode())}>
            Cancel
          </button>
        </div>
      )
    }

    return (
      <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center">
        <span className="text-sm text-ink-muted">No event selected</span>
        <DraftCard />
        <button className="btn-secondary" onClick={guardEdit(() => reduxDispatch(editEventStateActions.prepareNewEvent()))}>
          Create New Event
        </button>
        <button className="btn-secondary" onClick={guardEdit(() => reduxDispatch(editEventStateActions.prepareNewEvent({ isSource: true })))}>
          Create Source
        </button>
      </div>
    )
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <ReturnToDraft />
      <div className="min-h-0 flex-1"><DisplayEvent /></div>
    </div>
  )
}
