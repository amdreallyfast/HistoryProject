import { useEffect, useRef } from "react"
import * as THREE from "three"
import { useFrame, useThree } from "@react-three/fiber"
import { useDispatch, useSelector } from "react-redux"
import { createSpherePointFromXYZ } from "./createSpherePoint"
import { meshNames, pinMeshInfo, pinZoomScaleInfo } from "./constValues"
import { editEventStateActions } from "../AppState/stateSliceEditEvent"
import { sharedDragRotor } from "./sharedDragRotor"
import { computePinZoomScale } from "./pinZoomScale"

export function EditPinMesh({ pinType, eventId, spherePoint, globeInfo, colorHex, length = 3, scale = 0.1, lookAt = new THREE.Vector3(0, 0, 1) }) {
  if (!pinType) {
    throw new Error(`'${Object.keys({ pinType })}' must be defined`)
  }
  if (!eventId) {
    throw new Error(`'${Object.keys({ eventId })}' must be defined`)
  }
  if (!(spherePoint?.id)) {
    throw new Error(`'${Object.keys({ spherePoint })}.id' must be defined`)
  }

  const editState = useSelector((state) => state.editEventReducer)
  const mouseState = useSelector((state) => state.mouseInfoReducer)
  const reduxDispatch = useDispatch()
  const meshRef = useRef()
  const boxMeshRef = useRef()
  const camera = useThree((state) => state.camera)

  // For use during click-and-drag. Update once click-and-drag ends.
  const originalPosRef = useRef()

  // Last zoom scale written to the meshes, so a stationary camera doesn't rewrite the
  // transform every frame. See applyZoomScale.
  const lastZoomScaleRef = useRef(null)

  const colors = {
    normal: 0xffffff,
    highlight: 0x00f0f0,
  }

  // Render position for this pin: the spherePoint lifted clear of the edit region fill.
  //
  // spherePoint sits ON the globe surface (radius globeInfo.radius), but the edit region
  // mesh floats above that, so a surface-based pin only pokes through by the difference —
  // and zoom scaling shrinks that standoff along with the pin, sinking it under the fill.
  // Basing the pin above the fill makes the clearance independent of scale.
  //
  // Only the RENDER position moves. The stored data is untouched: rotation during a drag
  // preserves radius, and the mouse-up commit runs createSpherePointFromXYZ(..., globeInfo.radius),
  // which rescales back to the surface, so lat/long round-trips exactly.
  //
  // Assumes the globe is centered at the origin (globeInfo.pos is (0,0,0)), which the drag
  // math already relies on when it rotates positions about the origin.
  const liftFactor = (globeInfo.radius + pinMeshInfo.radiusOffset) / globeInfo.radius
  const renderPos = {
    x: spherePoint.x * liftFactor,
    y: spherePoint.y * liftFactor,
    z: spherePoint.z * liftFactor,
  }

  function makePin() {
    const sqrt3Over2 = Math.sqrt(3.0) / 2.0
    const oneHalf = 0.5

    // Make an equilateral triangle pyramid with the point facing the center of the globe.
    // Note: Values from the unit circle, 120deg apart.
    // Also Note: ThreeJs's "lookat(...)" function considers the object's local Z axis to be the 
    // "pointing" axis.
    let baseVertex1 = new THREE.Vector3(0, 1, 0)
    let baseVertex2 = new THREE.Vector3(-sqrt3Over2, -oneHalf, 0)
    let baseVertex3 = new THREE.Vector3(+sqrt3Over2, -oneHalf, 0)
    let topVertex = new THREE.Vector3(0, 0, length)
    let vertices = [...baseVertex1, ...baseVertex2, ...baseVertex3, ...topVertex]
    let indices = []
    indices.push(0, 1, 2) // base (top)
    indices.push(0, 3, 1) // face 1
    indices.push(1, 3, 2) // face 2
    indices.push(2, 3, 0) // face 3

    // vertices
    let valuesPerVertex = 3
    let posAttribute = new THREE.Float32BufferAttribute(vertices, valuesPerVertex)
    meshRef.current.geometry.setAttribute("position", posAttribute)

    // indices
    let valuesPerIndex = 1
    let indicesAttribute = new THREE.Uint32BufferAttribute(indices, valuesPerIndex)
    meshRef.current.geometry.setIndex(indicesAttribute)

    // scale
    meshRef.current.geometry.scale(scale, scale, scale)

    // Move into position.
    // Note: The pyramid base's local Z is 0. Once moved into position, rotate the object's local 
    // Z axis so that +Z points at the globe center. At that point, the object's base will be at 
    // the globe's surface and the top will be inside the globe, so we need to back off the 
    // length of the pin.
    meshRef.current.position.x = renderPos.x
    meshRef.current.position.y = renderPos.y
    meshRef.current.position.z = renderPos.z
    meshRef.current.lookAt(lookAt)

    // Mesh origin was the top of the pin. Shift the whole thing so that the end of the pin (
    // after rotating via lookat(...)) is barely touching the surface of the globe.
    meshRef.current.geometry.applyMatrix4(new THREE.Matrix4().makeTranslation(0, 0, -(length * scale)))

    // color
    meshRef.current.material.color = new THREE.Color(colorHex)

    meshRef.current.geometry.attributes.position.needsUpdate = true
  }

  function makeBoundingBox() {
    const sqrt3Over2 = Math.sqrt(3.0) / 2.0
    let pinMaxWidth = sqrt3Over2 * 2
    let boundingBoxWidth = pinMaxWidth * 2
    let boundingBoxHeight = length * 1.1
    let boxGeometry = new THREE.BoxGeometry(boundingBoxWidth, boundingBoxHeight, boundingBoxWidth)

    // vertices
    let valuesPerVertex = 3
    let posAttribute = new THREE.Float32BufferAttribute(boxGeometry.attributes.position.array, valuesPerVertex)
    boxMeshRef.current.geometry.setAttribute("position", posAttribute)

    // indices
    let valuesPerIndex = 1
    let indicesAttribute = new THREE.Uint32BufferAttribute(boxGeometry.index.array, valuesPerIndex)
    boxMeshRef.current.geometry.setIndex(indicesAttribute)

    boxMeshRef.current.position.x = renderPos.x
    boxMeshRef.current.position.y = renderPos.y
    boxMeshRef.current.position.z = renderPos.z
    boxMeshRef.current.geometry.scale(scale, scale, scale)
    boxMeshRef.current.lookAt(lookAt)

    // Box geometry origin is the center of the mass. Shift it out of the globe surface so that 
    // one end is barely touching.
    boxMeshRef.current.geometry.applyMatrix4(new THREE.Matrix4().makeTranslation(0, 0, -(0.5 * length * scale)))

    // boxMeshRef.current.material.color = new THREE.Color(0x00f0f0)

    boxMeshRef.current.geometry.attributes.position.needsUpdate = true
  }

  // Scale the pin with camera distance so it holds a roughly constant APPARENT size.
  //
  // Applied as an OBJECT scale, not by rebuilding geometry: makePin/makeBoundingBox bake
  // the size into the geometry (geometry.scale + an applyMatrix4 translation so the pin
  // tip rests on the surface), and re-baking that per frame would be wasteful. The mesh
  // origin already sits at the surface point, so a uniform object scale shrinks the pin
  // and its standoff together, toward that point. It multiplies on top of the baked
  // scale, so a factor of 1.0 (the default view) renders exactly as it did before.
  //
  // Three.js raycasting honours matrixWorld, so the bounding box's HIT TARGET shrinks
  // with it — which is the actual point. Fixed-size boxes are what makes a subdivided
  // boundary unpickable: ~0.17 wide boxes against ~0.14 spacing at 32 pins.
  const applyZoomScale = () => {
    if (!meshRef.current || !boxMeshRef.current) {
      return
    }

    let cameraDistance = camera.position.distanceTo(globeInfo.pos)
    let scaleFactor = computePinZoomScale(cameraDistance, pinZoomScaleInfo)

    // Skip sub-perceptual changes so a stationary camera costs one distanceTo and no
    // matrix rewrite. Same shape as the rotor-unchanged skip in EditRegionMesh.
    let last = lastZoomScaleRef.current
    if (last != null && Math.abs(last - scaleFactor) < pinZoomScaleInfo.epsilon) {
      return
    }
    lastZoomScaleRef.current = scaleFactor

    meshRef.current.scale.setScalar(scaleFactor)
    boxMeshRef.current.scale.setScalar(scaleFactor)
  }

  // Create pin mesh when mesh reference is available.
  useEffect(() => {
    // console.log({ "EditPinMesh.useEffect[meshRef.current]": meshRef.current })
    if (!meshRef.current) {
      return
    }

    makePin()
    originalPosRef.current = meshRef.current.position.clone()
  // eslint-disable-next-line react-hooks/exhaustive-deps -- deps deliberately narrow; widening them could re-run Three.js scene/mesh setup or loop
  }, [meshRef.current])

  // Create box mesh when mesh reference is available.
  useEffect(() => {
    // console.log({ "EditPinMesh.useEffect[boxMeshRef.current]": meshRef.current })
    if (!boxMeshRef.current) {
      return
    }

    makeBoundingBox()

    // Seed the zoom scale at creation so a pin added while the camera is already zoomed
    // in doesn't render one frame at full size before useFrame catches it.
    applyZoomScale()

    // Assign metadata so that cursor interactions can figure out what event corresponds to this.
    boxMeshRef.current.userData.eventId = eventId
    // SINGLE SOURCE OF DRAG IDENTITY. `locationId` is the one key that identifies
    // "which pin is this" across the whole interaction system:
    //   - EditPinMesh.useFrame     -> moveThisPin (below)
    //   - EditRegionMesh.useFrame  -> which boundary vertex to rotate live
    //   - MouseHandler             -> pin selection + the drag-start invariant check
    //   - Scene.buildIntersection  -> hover / raycast snapshot
    // It equals `spherePoint.id`, which is also `regionBoundaries[].id` in
    // stateSliceEditEvent. Any new code that creates boundary pins (e.g. Subdivide)
    // MUST carry a spherePoint with an `id`, or every one of the above silently
    // stops working for that pin. MouseHandler.enableClickAndDrag console.errors if
    // a drag starts on a bounding box without it.
    boxMeshRef.current.userData.locationId = spherePoint.id
  // eslint-disable-next-line react-hooks/exhaustive-deps -- deps deliberately narrow; widening them could re-run Three.js scene/mesh setup or loop
  }, [meshRef.current, boxMeshRef.current])


  // Per-frame pin movement during click-and-drag. Reads the rotor from the
  // shared module (written by MouseHandler.useFrame earlier in the same RAF via
  // tree/mount order), bypassing Redux. The previous implementation used
  // useEffect[clickAndDrag.rotorQuaternion], which fired only after React
  // committed the dispatch — after R3F had already painted this RAF — leaving
  // the pin one render behind. With useFrame + sharedDragRotor the mutation
  // happens in the same RAF the rotor was written, so the pin moves with the
  // cursor instead of trailing it.
  useFrame(() => {
    // Zoom scaling runs on EVERY frame, before the drag guards below — the pin has to
    // track the camera whether or not a drag is in progress.
    applyZoomScale()

    // Don't move the pin unless we're in edit mode and dragging.
    if (!editState.editModeOn || !editState.clickAndDrag) {
      return
    }
    if (!meshRef.current || !boxMeshRef.current || !originalPosRef.current) {
      return
    }

    // Note: Pin selection triggered in MouseHandler.useEffect[mouseState.leftMouseDown].
    // Matched by `locationId`, NOT by mesh uuid. Previously this used uuid while
    // EditRegionMesh's live-polygon lookup used locationId — two identity schemes for
    // the same drag. A pin missing locationId would then still move here (uuid matches)
    // while the polygon fill silently froze at its drag-start shape. Sharing one key
    // means a missing id fails the same way everywhere: the pin doesn't move either,
    // and MouseHandler logs why.
    let draggedLocId = editState.clickAndDrag?.mesh.userData?.locationId
    let moveThisPin = (draggedLocId != null && draggedLocId == spherePoint.id)
    let moveAllPins = (editState.clickAndDrag?.mesh.name == meshNames.Region)
    if (!moveThisPin && !moveAllPins) {
      // No change
      return
    }

    // Calculate
    let newPos = originalPosRef.current.clone().applyQuaternion(sharedDragRotor.quaternion)

    // Move pin
    meshRef.current.position.x = newPos.x
    meshRef.current.position.y = newPos.y
    meshRef.current.position.z = newPos.z
    meshRef.current.lookAt(globeInfo.pos)
    meshRef.current.geometry.attributes.position.needsUpdate = true

    // Move bounding box
    boxMeshRef.current.position.x = newPos.x
    boxMeshRef.current.position.y = newPos.y
    boxMeshRef.current.position.z = newPos.z
    boxMeshRef.current.lookAt(globeInfo.pos)
    boxMeshRef.current.geometry.attributes.position.needsUpdate = true

    // Boundary state (primaryLoc / regionBoundaries) is intentionally NOT
    // dispatched here. The mesh is mutated in place each frame; Redux is only
    // updated on mouseUp (see the leftMouseUp useEffect below). This avoids
    // the dispatch cascade that drove EditRegionMesh to re-run ear-clipping
    // and reallocate GPU buffers every frame, exhausting WebGL on low-power
    // hardware. Trade-off: the polygon mesh between the pins stays at its
    // drag-start shape until release. Step 3 of the plan restores live
    // polygon tracking via useFrame if the snap feels bad.
  })

  // Update following click-and-drag
  useEffect(() => {
    if (!mouseState.leftMouseUp) {
      return
    }

    if (!originalPosRef.current.equals(meshRef.current.position)) {
      // Drag ended. The mesh and bounding box have been mutated in place each
      // frame; now commit the final position to Redux as a single dispatch so
      // EditRegionMesh regenerates the polygon once (instead of per frame).
      let pos = meshRef.current.position
      let loc = createSpherePointFromXYZ(pos.x, pos.y, pos.z, globeInfo.radius)
      loc.id = spherePoint.id

      if (pinType == meshNames.PrimaryPin) {
        reduxDispatch(editEventStateActions.setPrimaryLoc(loc))
      }
      else if (pinType == meshNames.RegionBoundaryPin) {
        reduxDispatch(editEventStateActions.updateRegionBoundary(loc))
      }
      else {
        throw new Error(`Unrecognized pin type '${pinType}'`)
      }

      // Update reference for the next click-and-drag.
      originalPosRef.current = meshRef.current.position.clone()
    }

  // eslint-disable-next-line react-hooks/exhaustive-deps -- deps deliberately narrow; widening them could re-run Three.js scene/mesh setup or loop
  }, [mouseState.leftMouseUp])

  // Typed coordinates (LatLongEditor): the stored location changed without a drag, so move the
  // meshes to it. Read from the edit state because EditableRegion creates this element once per
  // pin, so the spherePoint prop keeps the location it was created with. After a drag this
  // writes back the position the meshes already have.
  const storedLoc = pinType == meshNames.PrimaryPin
    ? editState.primaryLoc
    : editState.regionBoundaries.find((b) => b.id == spherePoint.id)
  useEffect(() => {
    if (storedLoc?.id != spherePoint.id) {
      // This pin is about to be removed.
      return
    }

    for (const mesh of [meshRef.current, boxMeshRef.current]) {
      mesh.position.set(storedLoc.x, storedLoc.y, storedLoc.z).multiplyScalar(liftFactor)
      mesh.lookAt(globeInfo.pos)
    }

    // Where the next click-and-drag starts from.
    originalPosRef.current = meshRef.current.position.clone()
  // eslint-disable-next-line react-hooks/exhaustive-deps -- deps deliberately narrow; only a changed location should move the meshes
  }, [storedLoc?.x, storedLoc?.y, storedLoc?.z])

  // Hover: Update color (unless it is selected).
  useEffect(() => {
    let cursorHovering = mouseState.hoverLocId == spherePoint.id
    let isSelected = mouseState.hoverLocId == mouseState.selectedLocId
    if (cursorHovering && !isSelected) {
      // console.log({"highlight hover": mouseState.hoverLocId})
      boxMeshRef.current.material.color = new THREE.Color(colors.highlight)
      boxMeshRef.current.material.opacity = 0.5
    }

    let prevCursorHovering = mouseState.prevHoverLocId == spherePoint.id
    let isStillSelected = mouseState.prevHoverLocId == mouseState.selectedLocId
    if (prevCursorHovering && !isStillSelected) {
      // console.log({"depose hover": mouseState.hoverLocId})
      boxMeshRef.current.material.color = new THREE.Color(colors.normal)
      boxMeshRef.current.material.opacity = 0.2
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps -- deps deliberately narrow; widening them could re-run Three.js scene/mesh setup or loop
  }, [mouseState.hoverLocId])

  // Selected: Update color (but differently than hover).
  useEffect(() => {
    if (mouseState.selectedLocId == spherePoint.id) {
      boxMeshRef.current.material.color = new THREE.Color(colors.highlight)
      boxMeshRef.current.material.opacity = 0.7
    }

    if (mouseState.prevSelectedLocId == spherePoint.id) {
      boxMeshRef.current.material.color = new THREE.Color(colors.normal)
      boxMeshRef.current.material.opacity = 0.2
    }

  // eslint-disable-next-line react-hooks/exhaustive-deps -- deps deliberately narrow; widening them could re-run Three.js scene/mesh setup or loop
  }, [mouseState.selectedLocId])

  return (
    <>
      <mesh ref={meshRef} name={pinType}>
        <meshBasicMaterial side={THREE.DoubleSide} opacity={0.8} transparent={false} wireframe={false} />
      </mesh>
      <mesh ref={boxMeshRef} name={meshNames.PinBoundingBox}>
        <meshBasicMaterial opacity={0.2} transparent={true} />
      </mesh>
    </>
  )
}

