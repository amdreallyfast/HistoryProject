import { useState } from "react"
import { useDispatch, useSelector } from "react-redux"
import { cameraStateActions } from "../../AppState/stateSliceCamera"
import { mouseStateActions } from "../../AppState/stateSliceMouseInfo"
import { editEventStateActions } from "../../AppState/stateSliceEditEvent"
import { createSpherePointFromLatLong } from "../../GlobeSection/createSpherePoint"
import { globeInfo } from "../../GlobeSection/constValues"
import { roundFloat } from "../RoundFloat"
import { LatLongEditor } from "./LatLongEditor"

// One pin in the "Where" list. Clicking the row selects the pin (or deselects it); clicking its
// coordinates selects it and opens them for typing.
export function EditLocationRow({ location, isPrimary }) {
  const isSelected = useSelector((state) => state.mouseInfoReducer.selectedLocId === location.id)
  const reduxDispatch = useDispatch()
  const [isEditing, setIsEditing] = useState(false)

  const latText = String(roundFloat(location.lat, 4))
  const longText = String(roundFloat(location.long, 4))

  const onRowClicked = () => {
    reduxDispatch(mouseStateActions.setSelectedLocId(isSelected ? null : location.id))
  }

  const onCoordinatesClicked = (e) => {
    e.stopPropagation()
    if (!isSelected) reduxDispatch(mouseStateActions.setSelectedLocId(location.id))
    setIsEditing(true)
  }

  // A value left as it was keeps its full precision instead of the rounded text.
  const onApply = ({ lat, long, latChanged, longChanged }) => {
    setIsEditing(false)
    if (!latChanged && !longChanged) return
    const moved = {
      ...createSpherePointFromLatLong(
        latChanged ? lat : location.lat, longChanged ? long : location.long, globeInfo.radius),
      id: location.id,
    }
    if (isPrimary) {
      reduxDispatch(editEventStateActions.setPrimaryLoc(moved))
      // It may be on the far side of the globe now.
      reduxDispatch(cameraStateActions.centerOn(moved))
    }
    else {
      reduxDispatch(editEventStateActions.updateRegionBoundary(moved))
    }
  }

  return (
    <div
      id={location.id}
      data-testid="region-location-row"
      className={`row-item flex cursor-pointer items-center gap-2.5 px-2 py-1 ${isSelected ? "row-item-selected" : ""}`}
      onClick={onRowClicked}
    >
      {/* Dot color matches the pin on the globe. */}
      <span aria-hidden="true" className={`size-2 shrink-0 rounded-full ${isPrimary ? "bg-pin-primary" : "bg-pin-boundary"}`} />
      {isEditing
        ? <LatLongEditor latText={latText} longText={longText} onApply={onApply} onClose={() => setIsEditing(false)} />
        : (
          <button
            type="button"
            data-testid="lat-long-text"
            title="Click to type new coordinates"
            className="h-5 cursor-text rounded leading-5 hover:underline hover:decoration-dotted hover:underline-offset-4"
            onClick={onCoordinatesClicked}
          >
            {`${latText}, ${longText}`}
          </button>
        )}
      <span className="ml-auto text-[11px] font-normal text-ink-faint">{isPrimary ? "pin" : "region"}</span>
    </div>
  )
}
