import { useEffect, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import { mouseStateActions } from "../../AppState/stateSliceMouseInfo"
import { editEventStateActions } from "../../AppState/stateSliceEditEvent"
import { subdivideRegionBoundaries } from "../../GlobeSection/Region/regionSubdivide"
import { createDefaultRegionBoundaries } from "../../GlobeSection/Region/regionDefault"
import { globeInfo, regionInfo } from "../../GlobeSection/constValues"
import { roundFloat } from "../RoundFloat";

export function EditEventRegion() {
  const editState = useSelector((state) => state.editEventReducer)
  const mouseState = useSelector((state) => state.mouseInfoReducer)
  const reduxDispatch = useDispatch()

  const [error, setError] = useState(null)

  // Validation function
  const isComplete = (primaryLoc) => {
    if (!primaryLoc || primaryLoc.lat === undefined || primaryLoc.long === undefined) {
      setError("Missing required value: 'Primary location'")
      return false
    }
    if (primaryLoc.lat === null || primaryLoc.long === null) {
      setError("Primary location must have valid latitude and longitude")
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

  const htmlClass = {
    PrimaryLoc: "w-full text-red-400 text-left border-2 border-gray-400 rounded-md mb-1 pl-2",
    PrimaryLocHighlighted: "w-full text-red-500 text-left border-2 border-gray-400 rounded-md mb-1 font-bold pl-2",
    RegionBoundary: "w-full text-yellow-300 text-left border-2 border-gray-400 rounded-md mb-1 pl-2",
    RegionBoundaryHighlighted: "w-full text-yellow-300 text-left border-2 border-gray-400 rounded-md mb-1 font-bold pl-2"
  }

  useEffect(() => {
    isComplete(editState.primaryLoc)
  }, [editState.primaryLoc])

  // Scroll to selected location when selection changes
  useEffect(() => {
    if (mouseState.selectedLocId) {
      let htmlElement = document.getElementById(mouseState.selectedLocId)
      if (htmlElement) {
        htmlElement.scrollIntoView({ behavior: "smooth", block: "center" })
      }
    }
  }, [mouseState.selectedLocId])

  // Subdivide: double the boundary ring, inserting a point on the great-circle arc between
  // each adjacent pair. Purely additive — existing points keep their ids and coordinates,
  // so the authored boundary is unchanged.
  //
  // No dedicated reducer: EditableRegion already establishes the pattern of building the
  // full boundary array in the component and dispatching setRegionBoundaries. That also
  // keeps uuid() generation out of the reducer, where non-deterministic values don't
  // belong. Everything downstream reacts on its own — EditableRegion recreates the pins
  // (keyed on regionBoundaries.length), EditRegionMesh re-triangulates and republishes
  // regionValid, and EditEvent's hasChanges sees the new length so Submit enables.
  //
  // There is no undo (the Command-pattern TODO is unstarted), so this is one-way within an
  // edit session; backing out means cancelling the edit.
  const boundaryCount = editState.regionBoundaries.length
  const hasRegion = boundaryCount >= 3
  const nextBoundaryCount = boundaryCount * 2
  const subdivideDisabled = !hasRegion || nextBoundaryCount > regionInfo.maxBoundaryPoints

  const onSubdivideClicked = () => {
    if (subdivideDisabled) {
      return
    }
    reduxDispatch(editEventStateActions.setRegionBoundaries(
      subdivideRegionBoundaries(editState.regionBoundaries, globeInfo.radius)
    ))
  }

  // A region is optional (claudePlans/11): an event with no boundary is a precise point.
  // Add region builds the default ring around the primary location; Remove region clears it,
  // and the event is submitted with no region. Like Subdivide, both go through
  // setRegionBoundaries and everything downstream reacts on its own.
  const onAddRegionClicked = () => {
    if (!editState.primaryLoc || boundaryCount > 0) {
      return
    }
    reduxDispatch(editEventStateActions.setRegionBoundaries(
      createDefaultRegionBoundaries(editState.primaryLoc, globeInfo)
    ))
  }

  const onRemoveRegionClicked = () => {
    // Don't leave a selection pointing at a pin that no longer exists.
    if (editState.regionBoundaries.some(b => b.id === mouseState.selectedLocId)) {
      reduxDispatch(mouseStateActions.setSelectedLocId(null))
    }
    reduxDispatch(editEventStateActions.setRegionBoundaries([]))
  }

  const subdivideLabel = !hasRegion
    ? "Subdivide"
    : nextBoundaryCount > regionInfo.maxBoundaryPoints
      ? `Subdivide (max ${regionInfo.maxBoundaryPoints})`
      : `Subdivide (${boundaryCount} → ${nextBoundaryCount})`

  const onLocationTextClicked = (loc) => {
    // If already selected, de-select.
    if (mouseState.selectedLocId === loc.id) {
      reduxDispatch(mouseStateActions.setSelectedLocId(null))
    }
    else {
      reduxDispatch(mouseStateActions.setSelectedLocId(loc.id))
    }
  }

  const buildLocationRows = () => {
    if (!editState.primaryLoc) return null

    let locArr = [editState.primaryLoc, ...editState.regionBoundaries]

    return locArr.map((location) => {
      let roundedLat = roundFloat(location.lat, 4)
      let roundedLong = roundFloat(location.long, 4)
      let isPrimary = location.id === editState.primaryLoc.id
      let isSelected = mouseState.selectedLocId === location.id

      let className = isPrimary
        ? (isSelected ? htmlClass.PrimaryLocHighlighted : htmlClass.PrimaryLoc)
        : (isSelected ? htmlClass.RegionBoundaryHighlighted : htmlClass.RegionBoundary)

      return (
        <p
          id={location.id}
          key={location.id}
          data-testid="region-location-row"
          className={className}
          onClick={() => onLocationTextClicked(location)}
        >
          {`${roundedLat}, ${roundedLong}`}
        </p>
      )
    })
  }

  const locationRows = buildLocationRows()

  return (
    <div className={`flex flex-col m-1 rounded-md ${getBorderClass()}`}>
      {/* Header: title and note - always visible */}
      <div className="w-full">
        <h3 className="text-white font-medium w-full text-center">Where</h3>
        <span className="text-white text-sm text-left block mb-2 pl-1">Lat, long. Red == primary location. A region is optional: add one only when the place is uncertain or covers an area.</span>
      </div>

      {/* Region items - renders only if there are items */}
      {locationRows && locationRows.length > 0 && (
        <div className="w-full">
          {locationRows}
        </div>
      )}

      {/* No region yet: offer to add one */}
      {editState.primaryLoc && boundaryCount === 0 && (
        <div className="w-full flex justify-center my-2">
          <button
            data-testid="add-region-button"
            className="text-white text-sm font-bold py-1 px-3 rounded bg-gray-500 hover:bg-gray-700"
            onClick={onAddRegionClicked}
          >
            Add region
          </button>
        </div>
      )}

      {/* Subdivide - only meaningful once there's a boundary ring to double */}
      {hasRegion && (
        <div className="w-full flex justify-center gap-2 my-2">
          <button
            data-testid="subdivide-region-button"
            className={`text-white text-sm font-bold py-1 px-3 rounded ${subdivideDisabled ? "bg-gray-700 opacity-50 cursor-not-allowed" : "bg-gray-500 hover:bg-gray-700"}`}
            onClick={onSubdivideClicked}
            disabled={subdivideDisabled}
          >
            {subdivideLabel}
          </button>
          <button
            data-testid="remove-region-button"
            className="text-white text-sm font-bold py-1 px-3 rounded bg-gray-500 hover:bg-gray-700"
            onClick={onRemoveRegionClicked}
          >
            Remove region
          </button>
        </div>
      )}

      {/* Error display - renders only if there's an error */}
      {error && (
        <label className="text-red-500 text-sm m-1 block text-left">{error}</label>
      )}
    </div>
  )
}
