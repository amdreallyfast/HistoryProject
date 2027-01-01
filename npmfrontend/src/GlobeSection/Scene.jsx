import { useFrame, useThree } from "@react-three/fiber"
import { useEffect, useMemo, useState } from "react"
import { useSelector, useDispatch } from "react-redux"
import { Stars } from "./Stars"
import { Globe } from "./Globe"
import { globeInfo, meshNames, groupNames } from "./constValues"
import { mouseStateActions } from "../AppState/stateSliceMouseInfo"
import { MouseHandler } from "./MouseHandler"
import { EditableRegion } from "./Region/EditableRegion"
import { DisplayRegion } from "./Region/DisplayRegion"
import { createSpherePointFromLatLong } from "./createSpherePoint"
import { buildDisplayRegions } from "../AppState/buildDisplayRegions"
import { clientToNdc, cursorRaycast } from "./cursorRaycast"
import * as THREE from "three"

// Extract only what is needed for the state machine.
// Note: An object with functions cannot be stored as state. Need to extract the values 
// manually and construct a new JSON object with this info.
const parseIntersectionForState = (intersection, globePos) => {
  let relativeToGlobe = new THREE.Vector3().subVectors(intersection.point, globePos)

  return {
    absolute: {
      x: intersection.point.x,
      y: intersection.point.y,
      z: intersection.point.z,
    },
    relativeToGlobe: {
      x: relativeToGlobe.x,
      y: relativeToGlobe.y,
      z: relativeToGlobe.z,
    },
    mesh: {
      name: intersection.object.name,
      uuid: intersection.object.uuid,
      userData: {
        eventId: intersection.object.userData?.eventId,
        locationId: intersection.object.userData?.locationId,
      }
    }
  }
}

// True when two parsed raycasts hit the same meshes at (nearly) the same points. The per-frame
// hover raycast only writes to state when this is false: rewriting an identical result every
// frame re-rendered the scene every frame, which kept the on-demand Canvas drawing forever.
// The tolerance is far below a pixel (~0.02 world units at the default zoom); it is needed
// because OrbitControls' damping keeps nudging the camera by ever-smaller amounts that never
// reach exactly zero, so an exact comparison would never settle.
const HIT_TOLERANCE = 1e-3
const sameIntersections = (a, b) => {
  if (a.length !== b.length) return false
  for (let i = 0; i < a.length; i++) {
    const p = a[i].absolute, q = b[i].absolute
    if (a[i].mesh.uuid !== b[i].mesh.uuid) return false
    if (Math.abs(p.x - q.x) > HIT_TOLERANCE || Math.abs(p.y - q.y) > HIT_TOLERANCE || Math.abs(p.z - q.z) > HIT_TOLERANCE) return false
  }
  return true
}

// Note: _Must_ be a child element of react-three/fiber "Canvas".
export function Scene() {
  const mouseState = useSelector((state) => state.mouseInfoReducer)
  const eventState = useSelector((state) => state.eventReducer)
  const editState = useSelector((state) => state.editEventReducer)

  const reduxDispatch = useDispatch()

  // Not strictly HTML.
  const [poiReactElements, setPoiReactElements] = useState()
  const [regionReactElements, setRegionReactElements] = useState()

  // Every mesh the cursor can ever hit. See clickableMeshes for the ones it can hit right now.
  const [meshes, setMeshes] = useState()
  const getThreeJsState = useThree((state) => state.get)

  const earthGlobeInfo = globeInfo

  // Create display-only ThreeJs elements out of new search results.
  useEffect(() => {
    // console.log({ "Scene.useEffect[eventState.allEvents]": eventState.allEvents })

    // The selected event renders the revision currently being browsed (which may be older
    // than its latest); every other event renders its latest. See buildDisplayRegions.
    let displayElements = buildDisplayRegions(eventState.allEvents, eventState.selectedEvent).map((event) => {
      let primarySpherePoint = createSpherePointFromLatLong(
        event.primaryLoc.lat,
        event.primaryLoc.long,
        globeInfo.radius
      )
      let regionSpherePoints = event.regionBoundaries.map((b) =>
        createSpherePointFromLatLong(b.lat, b.long, globeInfo.radius)
      )
      return (
        <DisplayRegion
          key={event.eventId}
          eventId={event.eventId}
          primaryLoc={primarySpherePoint}
          regionBoundaries={regionSpherePoints}
          globeInfo={earthGlobeInfo}
          isSelected={event.isSelected}
        />
      )
    })

    setPoiReactElements(displayElements)
  // eslint-disable-next-line react-hooks/exhaustive-deps -- deps deliberately narrow; widening them could re-run Three.js scene/mesh setup or loop
  }, [eventState.allEvents, eventState.selectedEvent])

  // Edit mode determines whether we render EditableRegion.
  useEffect(() => {
    // console.log({ "Scene.useEffect[editState.editModeOn]": editState.editModeOn })

    if (editState.editModeOn) {
      setRegionReactElements((
        <EditableRegion globeInfo={earthGlobeInfo} />
      ))
      reduxDispatch(mouseStateActions.setHoverEventId(null))
    }
    else {
      setRegionReactElements(null)
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps -- deps deliberately narrow; widening them could re-run Three.js scene/mesh setup or loop
  }, [editState.editModeOn])

  // Extract meshes from specific groups so that it is easy to filter them.
  // Note: It is more efficient to find these only when the mesh collections change rather than 
  // doing it every frame just before the raycaster runs. Doing so incurs some annoying searching 
  // and notification, but it's better for performance in the long run (I think).
  useEffect(() => {
    // console.log("Scene.useEffect[meshes changed]")

    const meshesArr = []

    // Recursive
    const findMeshes = (components) => {
      components.forEach((component) => {
        if (component.type == "Group") {
          if (component.children.length > 0) {
            findMeshes(component.children)
          }
        }
        else if (component.type == "Mesh") {
          if (component.name != meshNames.Stars && component.name != meshNames.GlobeAtmosphere) {
            meshesArr.push(component)
          }
        }
      })
    }

    findMeshes(getThreeJsState().scene.children)
    setMeshes(meshesArr)

    // console.log({ meshesArr, count: meshesArr.length })
  // eslint-disable-next-line react-hooks/exhaustive-deps -- deps deliberately narrow; widening them could re-run Three.js scene/mesh setup or loop
  }, [poiReactElements, regionReactElements, editState.updatedPrimaryPinMeshInScene, editState.updatedRegionMeshesInScene])

  // Handle mouse hover and mouse click.

  // While a new event is being placed or an event is being edited, the other events' pins and
  // regions are only scenery: the cursor goes through them to the globe (or to the event being
  // edited). Otherwise an event could not be placed on top of an existing one.
  const displayMeshesClickable = !editState.editModeOn && !editState.newEventAwaitingPlacement
  const clickableMeshes = useMemo(() => {
    if (meshes == null || displayMeshesClickable) {
      return meshes
    }
    return meshes.filter((mesh) => mesh.name != meshNames.DisplayPin && mesh.name != meshNames.DisplayRegion)
  }, [meshes, displayMeshesClickable])

  // The one raycast used everywhere (see cursorRaycast.js): per-frame hover below, and
  // press-time raycasts in GlobeSectionMain and CameraDragLock.
  // Note: Intersections are organized by increasing distance, making item 0 the closest.
  const raycastAtNdc = (ndc, threeJsState) => {
    threeJsState.raycaster.setFromCamera(ndc, threeJsState.camera)
    return threeJsState.raycaster.intersectObjects(clickableMeshes).map((intersection) =>
      parseIntersectionForState(intersection, globeInfo.pos)
    )
  }

  useEffect(() => {
    if (clickableMeshes == null) {
      return
    }
    return cursorRaycast.register((clientX, clientY) => {
      const threeJsState = getThreeJsState()
      return raycastAtNdc(clientToNdc(clientX, clientY, threeJsState.gl.domElement), threeJsState)
    })
  // eslint-disable-next-line react-hooks/exhaustive-deps -- re-register only when the mesh list changes; raycastAtNdc reads `clickableMeshes` from this render
  }, [clickableMeshes])

  // Determine cursor intersections
  useFrame((state) => {
    // console.log("useFrame()")

    // Construction of the React elements and ThreeJs meshes may take a few frames. Wait.
    if (clickableMeshes == null) {
      return
    }

    const parsedIntersectionsForState = raycastAtNdc(mouseState.currPos, state)

    // If there are intersections, always update.
    // Else if the mouse state still has intersections, update so that there are none.
    // Else skip.
    if (parsedIntersectionsForState.length > 0) {
      if (!sameIntersections(parsedIntersectionsForState, mouseState.cursorRaycasting.intersections)) {
        reduxDispatch(mouseStateActions.setCursorRaycasting(parsedIntersectionsForState))
      }

      let first = parsedIntersectionsForState[0]
      if (first.mesh.name == meshNames.PinBoundingBox) {
        let locId = first.mesh.userData.locationId
        if (locId !== mouseState.hoverLocId) {
          reduxDispatch(mouseStateActions.setHoverLocId(locId))
        }
      }
      else if (mouseState.hoverLocId) {
        // Last hover no longer valid.
        reduxDispatch(mouseStateActions.setHoverLocId(null))
      }

      if (!editState.editModeOn) {
        if (
          first.mesh.name == meshNames.DisplayRegion ||
          first.mesh.name == meshNames.DisplayPin
        ) {
          let eid = first.mesh.userData.eventId
          // Guard: only dispatch when the hovered event actually changes (useFrame runs 60x/sec).
          if (eid !== mouseState.hoverEventId) {
            reduxDispatch(mouseStateActions.setHoverEventId(eid))
          }
        } else if (mouseState.hoverEventId) {
          reduxDispatch(mouseStateActions.setHoverEventId(null))
        }
      }
    }
    else if (mouseState.cursorRaycasting.intersections.length > 0) {
      // No intersections. Clear it out.
      reduxDispatch(mouseStateActions.setCursorRaycasting(null))
      reduxDispatch(mouseStateActions.setHoverLocId(null))
      reduxDispatch(mouseStateActions.setHoverEventId(null))
    }

  })

  return (
    <>
      <MouseHandler />
      <Stars />
      <Globe globeRadius={earthGlobeInfo.radius} />
      <group name={groupNames.PoiGroup}>
        {poiReactElements}
      </group>
      <group name={groupNames.EditRegionGroup}>
        {regionReactElements}
      </group>
    </>
  )
}
