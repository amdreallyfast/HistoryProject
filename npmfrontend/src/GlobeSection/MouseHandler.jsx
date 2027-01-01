import * as THREE from "three"
import { useEffect, useRef } from "react"
import { useFrame, useThree } from "@react-three/fiber"
import { useSelector, useDispatch } from "react-redux"
import { mouseStateActions } from "../AppState/stateSliceMouseInfo"
import { editEventStateActions } from "../AppState/stateSliceEditEvent"
import { eventStateActions } from "../AppState/stateSliceEvent"
import { selectedEventStateActions } from "../AppState/stateSliceSelectedEvent"
import { linkStateActions } from "../AppState/stateSliceLinks"
import { globeInfo, meshNames } from "./constValues"
import { createSpherePointFromXYZ } from "./createSpherePoint"
import { sharedDragRotor } from "./sharedDragRotor"

export const MouseHandler = () => {
  const mouseState = useSelector((state) => state.mouseInfoReducer)
  const editState = useSelector((state) => state.editEventReducer)
  const selectedEventId = useSelector((state) => state.selectedEventReducer.eventId)
  const reduxDispatch = useDispatch()
  const maxClickTimeMs = 200
  const maxClickCursorMovementPx = 5 // a hand rarely holds perfectly still while clicking
  const canvasSize = useThree((state) => state.size)

  // const createNewRegion = (posOnGlobe, globeInfo) => {
  //   let x = posOnGlobe.x
  //   let y = posOnGlobe.y
  //   let z = posOnGlobe.z
  //   let spherePoint = createSpherePointFromXYZ(x, y, z, globeInfo.radius)
  //   reduxDispatch(editStateActions.setPrimaryLoc(spherePoint))
  // }

  const createNewRegion = (globeInfo) => {
    let globeIntersection = mouseState.cursorRaycasting.intersections[0]
    let relativeToGlobe = {
      x: globeIntersection.absolute.x - globeInfo.pos.x,
      y: globeIntersection.absolute.y - globeInfo.pos.y,
      z: globeIntersection.absolute.z - globeInfo.pos.z,
    }
    let spherePoint = createSpherePointFromXYZ(relativeToGlobe.x, relativeToGlobe.y, relativeToGlobe.z, globeInfo.radius)
    reduxDispatch(editEventStateActions.setPrimaryLoc(spherePoint))
  }

  const updateClickAndDrag = () => {
    // TODO: only "calculate mouse down relative to globe normalized" only once
    //  ??maybe? is the overhead of designing this worth the benefit of avoiding a single normalization every frame?
    let mouseDown = mouseState.leftMouseDown.intersection
    let mouseRelative = mouseDown.relativeToGlobe
    let mouseDownNormalized = new THREE.Vector3(mouseRelative.x, mouseRelative.y, mouseRelative.z).normalize()

    let globeIndex = mouseState.cursorRaycasting.globeIndex
    let cursorGlobe = mouseState.cursorRaycasting.intersections[globeIndex].relativeToGlobe
    let cursorGlobeNormalized = new THREE.Vector3(cursorGlobe.x, cursorGlobe.y, cursorGlobe.z).normalize()

    // Rotation on the globe from where the left mouse was pressed to where it is now.
    let qRotor = (new THREE.Quaternion()).setFromUnitVectors(mouseDownNormalized, cursorGlobeNormalized)
    let qOffsetJson = editState.clickAndDrag.initialOffsetQuaternion
    let qOffset = new THREE.Quaternion(qOffsetJson.x, qOffsetJson.y, qOffsetJson.z, qOffsetJson.w)

    // Bypass Redux for the per-frame rotor (Step 2 of the perf plan / Step 4 in
    // claudePlans/4): consumers read this in their own useFrame within the same
    // RAF — no useSelector closure lag, no dispatch + re-render roundtrip.
    sharedDragRotor.quaternion.multiplyQuaternions(qRotor, qOffset)
  }

  const enableClickAndDrag = () => {
    let mouseDown = mouseState.leftMouseDown.intersection

    // Drag-identity invariant. `locationId` (stamped in EditPinMesh's bounding-box
    // useEffect, = spherePoint.id = regionBoundaries[].id) is the single key that both
    // EditPinMesh (which pin moves) and EditRegionMesh (which boundary vertex reshapes
    // the live polygon) match on. If a pin is ever created without one, both guards
    // no-op and the drag does nothing at all — which is confusing but silent without
    // this. Log rather than throw: a production user should never lose the globe over it.
    if (mouseDown.mesh.name == meshNames.PinBoundingBox && !mouseDown.mesh.userData?.locationId) {
      console.error({
        "MouseHandler.enableClickAndDrag": "pin bounding box has no userData.locationId; this pin cannot be dragged and its region polygon will not track. Whatever created this pin must supply a spherePoint with an id.",
        mesh: { name: mouseDown.mesh.name, uuid: mouseDown.mesh.uuid, userData: mouseDown.mesh.userData },
      })
    }
    let mouseRelative = mouseDown.relativeToGlobe
    let mouseDownNormalized = new THREE.Vector3(mouseRelative.x, mouseRelative.y, mouseRelative.z).normalize()

    let globeIndex = mouseState.cursorRaycasting.globeIndex
    let cursorGlobe = mouseState.cursorRaycasting.intersections[globeIndex].relativeToGlobe
    let cursorGlobeNormalized = new THREE.Vector3(cursorGlobe.x, cursorGlobe.y, cursorGlobe.z).normalize()

    // Rotation on the globe from where the left mouse was pressed to where it is now.
    let qRotor = (new THREE.Quaternion()).setFromUnitVectors(mouseDownNormalized, cursorGlobeNormalized)

    // Offset rotation to account for starting click-and-drag on the pin bounding box.
    // Note: There is some distance between the raycaster's intersection of the pin bounding box 
    // mesh (on the surface of the globe) and the globe itself. To avoid snapping the origin of 
    // the mesh to the cursor's position, account for the offset between the two points.
    // Also Note: If the mesh under the cursor at the time of enabling is the globe (possible if 
    // the cursor is moved quickly after clicking the pin), then the offset will be 0.
    let meshIntersection = mouseState.cursorRaycasting.intersections[0]
    let relative = meshIntersection.relativeToGlobe
    let meshIntersectionNormalized = new THREE.Vector3(relative.x, relative.y, relative.z).normalize()

    let qOffset = (new THREE.Quaternion).setFromUnitVectors(cursorGlobeNormalized, meshIntersectionNormalized)
    let qFullRotor = (new THREE.Quaternion()).multiplyQuaternions(qRotor, qOffset)

    // Seed the shared rotor so the first consumer useFrame after enable picks up
    // a valid value. After this, updateClickAndDrag overwrites it each RAF.
    sharedDragRotor.quaternion.copy(qFullRotor)

    let clickAndDragData = {
      mesh: mouseDown.mesh,
      initialOffsetQuaternion: {
        w: qOffset.w,
        x: qOffset.x,
        y: qOffset.y,
        z: qOffset.z,
      },
      rotorQuaternion: {
        w: qFullRotor.w,
        x: qFullRotor.x,
        y: qFullRotor.y,
        z: qFullRotor.z,
      }
    }
    reduxDispatch(editEventStateActions.enableClickAndDrag(clickAndDragData))
  }



  // Fast local flags to avoid race conditions.
  // Problem: A race condition was encountered (8/9/2024) in which the "mouse up" and "mouse move"
  // handlers were called on the same frame, and the former tries to turn click-and-drag off, but
  // the latter tries to update it or turn it on. State values are not updated until the next
  // frame.
  // Solution: Use a local reference. It can be updated immediately and can be used int he scope 
  // of both handlers.
  const clickAndDragEnabledRef = useRef(false)
  const leftMouseDownRef = useRef(false)

  // Left mouse down
  useEffect(() => {
    console.log({ "MouseHandler.useEffect[mouseState.leftMouseDown]": mouseState.leftMouseDown })

    if (!mouseState.leftMouseDown) {
      return
    }

    // On pin click, select that location. 
    // Note: Deselection handled on mouse up because that just feels better as an end user.
    // Note: If region mesh selected and no pin, then the click-and-drag will trigger moveAllPins 
    // in EditPinMesh.
    let clickedPin = mouseState.leftMouseDown.intersection?.mesh.name == meshNames.PinBoundingBox
    if (clickedPin) {
      // console.log("clicked pin")
      let locId = mouseState.leftMouseDown.intersection.mesh.userData.locationId
      reduxDispatch(mouseStateActions.setSelectedLocId(locId))
    }


    leftMouseDownRef.current = true
  }, [mouseState.leftMouseDown, reduxDispatch])

  // Mouse up
  useEffect(() => {
    // console.log({ "MouseHandler.useEffect[mouseState.leftMouseUp]": mouseState.leftMouseUp })

    if (!mouseState.leftMouseUp || !mouseState.leftMouseDown) {
      // Watch for mouse up without a mouse down.
      // Corner case: If you start the program and immediately try to load an image by 
      // double-clicking in the "browse" dialog, the selection will register on the second mouse 
      // down (not up), and then the mouse up is caught by the program, triggering this 
      // useEffect(...) without a corresponding mouse down.
      return
    }

    // Determine if "mouse up" is short enough to be considered a "click" (and what to do if it is).
    let leftMouseUp = mouseState.leftMouseUp
    let leftMouseDown = mouseState.leftMouseDown
    let timeDiffMs = leftMouseUp.timeMs - leftMouseDown.timeMs
    // Positions run from -1 to 1 across the canvas.
    let xDiffPx = Math.abs(leftMouseUp.pos.x - leftMouseDown.pos.x) * canvasSize.width / 2
    let yDiffPx = Math.abs(leftMouseUp.pos.y - leftMouseDown.pos.y) * canvasSize.height / 2
    let clicked = timeDiffMs < maxClickTimeMs && xDiffPx <= maxClickCursorMovementPx && yDiffPx <= maxClickCursorMovementPx
    if (clicked) {
      let clickedGlobe = (mouseState.cursorRaycasting.globeIndex == 0)

      // Awaiting-placement globe click: transition into edit mode for a new event.
      // Atomic dispatch sets editModeOn, primaryLoc, eventId (uuid), and clears the
      // awaiting flag in a single render — avoids an intermediate state where edit
      // mode is on but primaryLoc isn't set.
      if (editState.newEventAwaitingPlacement && clickedGlobe) {
        let globeIntersection = mouseState.cursorRaycasting.intersections[0]
        let relativeToGlobe = {
          x: globeIntersection.absolute.x - globeInfo.pos.x,
          y: globeIntersection.absolute.y - globeInfo.pos.y,
          z: globeIntersection.absolute.z - globeInfo.pos.z,
        }
        let spherePoint = createSpherePointFromXYZ(relativeToGlobe.x, relativeToGlobe.y, relativeToGlobe.z, globeInfo.radius)
        reduxDispatch(editEventStateActions.startNewEvent(spherePoint))
        reduxDispatch(mouseStateActions.resetLeftMouse())
        leftMouseDownRef.current = false
        return
      }

      // On globe click, (potentially) create new region
      let noRegionCreated = !editState.primaryLoc
      if (editState.editModeOn && clickedGlobe && noRegionCreated) {
        createNewRegion(globeInfo)
      }

      // Display mesh click: hand off to SearchSectionMain via pendingGlobeEventSelection.
      // MouseHandler only knows the eventId; SearchSectionMain owns event-selection logic
      // (lat/long → sphere point conversion, selectedEventStateActions.load, etc.).
      let clickedMeshName = leftMouseDown.intersection?.mesh.name
      let clickedDisplayMesh =
        clickedMeshName == meshNames.DisplayRegion ||
        clickedMeshName == meshNames.DisplayPin
      if (!editState.editModeOn && !editState.newEventAwaitingPlacement && clickedDisplayMesh) {
        let eid = leftMouseDown.intersection.mesh.userData.eventId
        if (eid) {
          reduxDispatch(mouseStateActions.setPendingGlobeEventSelection({ eventId: eid }))
          reduxDispatch(mouseStateActions.resetLeftMouse())
          leftMouseDownRef.current = false
          return
        }
      }

      // Click on open space (no display mesh hit above, not in edit mode, not
      // awaiting placement) deselects the current event. Covers both globe
      // clicks that missed a display mesh and canvas-corner clicks that missed
      // the globe entirely — the `clicked` guard already excludes drags and
      // long-clicks.
      if (!editState.editModeOn && !editState.newEventAwaitingPlacement) {
        reduxDispatch(linkStateActions.clearHighlight())
        if (selectedEventId) {
          reduxDispatch(eventStateActions.setSelectedEvent(null))
          reduxDispatch(selectedEventStateActions.clear())
        }
      }

      // If you didn't click a location pin, de-select.
      let clickedPin = leftMouseDown.intersection?.mesh.name == meshNames.PinBoundingBox
      if (!clickedPin) {
        reduxDispatch(mouseStateActions.setSelectedLocId(null))
      }
    }

    // Turn off click-and-drag
    if (editState.clickAndDrag) {
      reduxDispatch(editEventStateActions.disableClickAndDrag())
      clickAndDragEnabledRef.current = false
    }

    // Reset mouse click.
    reduxDispatch(mouseStateActions.resetLeftMouse())

    leftMouseDownRef.current = false
  // eslint-disable-next-line react-hooks/exhaustive-deps -- deps deliberately narrow; widening them could re-run Three.js scene/mesh setup or loop
  }, [mouseState.leftMouseUp])

  // Click-and-drag tick: throttle to ~60Hz via useFrame so multiple browser
  // mousemoves between frames coalesce into a single updateClickAndDrag
  // dispatch. The previous useEffect[currPos] ran once per setMousePos
  // (~120Hz) and drove the dispatch cascade that overwhelmed React + WebGL.
  useFrame(() => {
    if (!editState.editModeOn) {
      // Do not allow click-and-drag.
      return
    }
    else if (!mouseState.leftMouseDown?.intersection) {
      // Nothing selected
      return
    }
    else if (!leftMouseDownRef.current) {
      // Race condition. See variable description for details.
      return
    }
    else if (mouseState.cursorRaycasting.globeIndex < 0) {
      // Cursor is not over the globe, so we can't click-and-drag the mesh to a new location.
      return
    }

    let clickTimeMs = (new Date()).getTime() - mouseState.leftMouseDown.timeMs
    if (clickTimeMs < maxClickTimeMs) {
      // Too soon.
      return
    }

    if (clickAndDragEnabledRef.current) {
      updateClickAndDrag()
      return
    }
    else {
      let pinSelected = mouseState.leftMouseDown.intersection.mesh.name == meshNames.PinBoundingBox
      let regionSelected = mouseState.leftMouseDown.intersection.mesh.name == meshNames.Region
      if (pinSelected || regionSelected) {
        enableClickAndDrag()
        clickAndDragEnabledRef.current = true
      }
    }
  })

  // Need to return some HTML simply so that this can be a component.
  return (
    <>
    </>
  )
}
