import { useEffect, useRef } from "react"
import { useFrame, useThree } from "@react-three/fiber"
import { useSelector } from "react-redux"
import * as THREE from "three"
import { globeInfo } from "./constValues"
import { ConvertLatLongToVec3, ConvertXYZToLatLong } from "./convertLatLongXYZ"

const MOVE_MS = 900
// Straight above a pole, "north is up" has no meaning.
const MAX_LAT = 89.9
// Keeps the pin, which stands off the surface, in front of the camera.
const MIN_DISTANCE = globeInfo.radius + 1

// Swings the camera around the globe until it looks straight at the location asked for with
// cameraStateActions.centerOn, at the same distance from the globe. Any panning is undone, or the location
// wouldn't end up in the center. Pressing or scrolling on the globe stops the move.
//
// Note: _Must_ be a child of react-three/fiber "Canvas", and the camera controls must be
// registered with `makeDefault`.
export function CameraCentering() {
  const requestedLocation = useSelector((state) => state.cameraReducer.requestedLocation)
  const { camera, controls, invalidate } = useThree()
  const moveRef = useRef(null)

  useEffect(() => {
    if (!requestedLocation || !controls) return

    // Drop what is left of the user's last spin, or it would carry the view past the location.
    // An update without damping uses it up.
    const damping = controls.enableDamping
    controls.enableDamping = false
    controls.update()
    controls.enableDamping = damping

    // Where the camera is now: the lat/long it is above.
    const offset = camera.position.clone().sub(globeInfo.pos)
    const distance = offset.length()
    const [cameraLat, cameraLong] = ConvertXYZToLatLong(offset.x, offset.y, offset.z, distance)

    // How far to turn, going the short way around: from 170 to -170 is 20 degrees east across the
    // date line, not 340 west. The modulo gives 0 to 360, so shift by 180 to get -180 to 180.
    const difference = requestedLocation.long - cameraLong
    const turn = THREE.MathUtils.euclideanModulo(difference + 180, 360) - 180

    moveRef.current = {
      startMs: null, // set on the first frame, which may come late
      durationMs: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : MOVE_MS,
      from: { lat: cameraLat, long: cameraLong, distance, target: controls.target.clone() },
      to: {
        lat: THREE.MathUtils.clamp(requestedLocation.lat, -MAX_LAT, MAX_LAT),
        long: cameraLong + turn, // may pass 180, which is fine for placing the camera
        distance: Math.max(distance, MIN_DISTANCE),
      },
    }
    invalidate()

    const stop = () => { moveRef.current = null }
    const element = controls.domElement
    element?.addEventListener("pointerdown", stop)
    element?.addEventListener("wheel", stop, { passive: true })
    return () => {
      stop()
      element?.removeEventListener("pointerdown", stop)
      element?.removeEventListener("wheel", stop)
    }
  }, [requestedLocation, camera, controls, invalidate])

  useFrame(() => {
    const move = moveRef.current
    if (!move) return

    const now = performance.now()
    move.startMs ??= now
    const progress = move.durationMs ? Math.min(1, (now - move.startMs) / move.durationMs) : 1
    const t = THREE.MathUtils.smoothstep(progress, 0, 1)
    const { from, to } = move

    camera.position
      .copy(ConvertLatLongToVec3(
        THREE.MathUtils.lerp(from.lat, to.lat, t),
        THREE.MathUtils.lerp(from.long, to.long, t),
        THREE.MathUtils.lerp(from.distance, to.distance, t)))
      .add(globeInfo.pos)
    controls.target.lerpVectors(from.target, globeInfo.pos, t)
    controls.update()

    if (progress < 1) invalidate()
    else moveRef.current = null
  })

  return null
}
