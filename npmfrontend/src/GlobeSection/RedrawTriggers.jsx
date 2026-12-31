import { useEffect } from "react"
import { useSelector } from "react-redux"
import { useThree } from "@react-three/fiber"

// The Canvas renders on demand (frameloop="demand", claudePlans/13): an idle globe draws
// nothing, which matters most on software rendering and under the glass panels' blur.
// R3F already redraws when React changes a three.js object's props and when OrbitControls
// moves the camera (including its damping). This component adds the rest:
//  - pointer and wheel input over the canvas: hover highlighting and pin/region drags are
//    computed in useFrame (Scene, MouseHandler, EditPinMesh, EditRegionMesh), so they only
//    run when a frame is drawn;
//  - app state that a useFrame reads (selection, edit state, sources), and the hover and
//    pin-selection fields, whose effects recolor materials directly (no prop change).
// Deliberately NOT every Redux change: Scene's useFrame writes the hover raycast to the
// mouse slice on every frame while the cursor is over the globe, so redrawing on any store
// change would loop forever.
//
// Note: _Must_ be a child of react-three/fiber "Canvas".
export function RedrawTriggers() {
  const invalidate = useThree((state) => state.invalidate)
  const domElement = useThree((state) => state.gl.domElement)

  const eventState = useSelector((state) => state.eventReducer)
  const editState = useSelector((state) => state.editEventReducer)
  const editSources = useSelector((state) => state.editSources)
  const selectedEvent = useSelector((state) => state.selectedEventReducer)
  const hoverLocId = useSelector((state) => state.mouseInfoReducer.hoverLocId)
  const hoverEventId = useSelector((state) => state.mouseInfoReducer.hoverEventId)
  const selectedLocId = useSelector((state) => state.mouseInfoReducer.selectedLocId)

  useEffect(() => {
    const redraw = () => invalidate()
    const names = ["pointermove", "pointerdown", "pointerup", "pointerleave", "wheel"]
    names.forEach((n) => domElement.addEventListener(n, redraw, { passive: true }))
    return () => names.forEach((n) => domElement.removeEventListener(n, redraw))
  }, [domElement, invalidate])

  // Runs after the effects that recolor materials in the same commit, so the redraw shows them.
  useEffect(() => {
    invalidate()
  }, [eventState, editState, editSources, selectedEvent, hoverLocId, hoverEventId, selectedLocId, invalidate])

  return null
}
