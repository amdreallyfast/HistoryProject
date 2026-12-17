import { useEffect, useState } from "react"
import { useDispatch, useSelector } from "react-redux"
import { meshNames, pinMeshInfo } from "../constValues"
import { EditPinMesh } from "../EditPinMesh"
import { v4 as uuid } from "uuid"
import { editEventStateActions } from "../../AppState/stateSliceEditEvent"
import { EditRegionMesh } from "./EditRegionMesh"
import { ErrorBoundary } from "./ErrorBoundary"

export function EditableRegion({ globeInfo }) {
  // TODO: once I have an aray of searchable POIs, get rid of "lat, long" inputs, search the POIs for this ID, and extract the necessary data
  const editState = useSelector((state) => state.editEventReducer)

  const [primaryLocationPinReactElement, setPrimaryLocationPinReactElement] = useState()
  const [regionPinReactElements, setRegionPinReactElements] = useState()
  const [regionMeshReactElements, setRegionMeshReactElements] = useState()
  const reduxDispatch = useDispatch()

  // Create PrimaryPOI pin mesh + (maybe) region pins + region mesh
  useEffect(() => {
    console.log({ "EditableRegion useEffect: editState.primaryLoc": editState.primaryLoc })
    if (!editState.editModeOn) {
      return
    }

    if (editState.primaryLoc) {
      // No default region: an event with no boundary stays a point event (claudePlans/11).
      // The "Add region" button in EditEventRegion creates the default ring on request.
      // EditRegionMesh is mounted regardless and draws nothing while there are < 3 points.
      setPrimaryLocationPinReactElement(
        <EditPinMesh
          key={uuid()}
          pinType={meshNames.PrimaryPin}
          eventId={editState.eventId}
          spherePoint={editState.primaryLoc}
          globeInfo={globeInfo}
          colorHex={pinMeshInfo.primaryPinColor}
          length={pinMeshInfo.length}
          scale={pinMeshInfo.primaryPinScale}
          lookAt={globeInfo.pos} />
      )
      setRegionMeshReactElements(
        <EditRegionMesh key={uuid()} sphereRadius={globeInfo.radius} />
      )
    }
    else {
      setPrimaryLocationPinReactElement(null)
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps -- deps deliberately narrow; widening them could re-run Three.js scene/mesh setup or loop
  }, [editState.primaryLoc?.id])

  // Set flag to alert that the primary POI pin's meshes are present in ThreeJs' scene and need 
  // to be added to the list of things for the raycaster to check against.
  useEffect(() => {
    // console.log({ "EditableRegion.useEffect[primaryLocationPinReactElement]": primaryLocationPinReactElement })

    reduxDispatch(editEventStateActions.setUpdatedPrimaryPinMeshInScene())
  }, [primaryLocationPinReactElement, reduxDispatch])

  // Same for region meshes (there are several of them (pins, etc.)).
  useEffect(() => {
    // console.log({ "EditableRegion.useEffect[regionMeshesUpdated]": regionPinReactElements, mesh: regionMeshReactElements })

    reduxDispatch(editEventStateActions.setUpdatedRegionMeshesInScene())
  }, [regionPinReactElements, regionMeshReactElements, reduxDispatch])

  // Create region pins when the number of region boundary points change.
  useEffect(() => {
    // console.log({ "EditableRegion.useEffect[editState.regionBoundaries.length]": editState.regionBoundaries.length })

    let reactElements = editState.regionBoundaries.map((spherePoint) => {
      return (
        <EditPinMesh
          key={uuid()}
          pinType={meshNames.RegionBoundaryPin}
          eventId={editState.eventId}
          spherePoint={spherePoint}
          globeInfo={globeInfo}
          colorHex={pinMeshInfo.regionPinColor}
          length={pinMeshInfo.length}
          scale={pinMeshInfo.regionPinScale}
          lookAt={globeInfo.pos} />
      )
    })
    setRegionPinReactElements(reactElements)
  // eslint-disable-next-line react-hooks/exhaustive-deps -- deps deliberately narrow; widening them could re-run Three.js scene/mesh setup or loop
  }, [editState.regionBoundaries.length])

  return (
    <>
      {primaryLocationPinReactElement}
      {regionPinReactElements}
      {/* Guard the edit region mesh: a transient bad winding while editing makes
          EarClipping throw, which would otherwise blank the app. Resetting on
          regionBoundaries lets the mesh recover once the user fixes the shape. */}
      {regionMeshReactElements && (
        <ErrorBoundary
          resetKeys={[editState.regionBoundaries]}
          onError={(error) => console.error({ "EditableRegion: skipped malformed region mesh": { eventId: editState.eventId, error } })}
        >
          {regionMeshReactElements}
        </ErrorBoundary>
      )}
    </>
  )
}
