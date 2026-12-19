import { useEffect } from "react"
import { useThree } from "@react-three/fiber"

// Centers the globe in the free area between the floating panels instead of the window center
// (claudePlans/13, D2). The canvas fills the window; this shifts the camera's view with
// setViewOffset so the projected center lands on the center of `freeAreaRef`'s element.
// Raycasting and project() go through the same camera matrices, so picking stays exact.
//
// Note: _Must_ be a child of react-three/fiber "Canvas".
export function ViewOffset({ freeAreaRef }) {
  const camera = useThree((state) => state.camera)
  const size = useThree((state) => state.size)
  const invalidate = useThree((state) => state.invalidate)

  useEffect(() => {
    const target = freeAreaRef?.current
    if (!target || !camera.setViewOffset) return

    const apply = () => {
      const area = target.getBoundingClientRect()
      const canvasRect = { left: size.left ?? 0, top: size.top ?? 0, width: size.width, height: size.height }
      const dx = (area.left + area.width / 2) - (canvasRect.left + canvasRect.width / 2)
      const dy = (area.top + area.height / 2) - (canvasRect.top + canvasRect.height / 2)
      // Rendering the sub-window that starts at (-dx, -dy) moves the scene by (+dx, +dy).
      camera.setViewOffset(size.width, size.height, -dx, -dy, size.width, size.height)
      camera.updateProjectionMatrix()
      invalidate()
    }

    apply()
    const observer = new ResizeObserver(apply)
    observer.observe(target)
    return () => {
      observer.disconnect()
      camera.clearViewOffset()
      camera.updateProjectionMatrix()
    }
  }, [freeAreaRef, camera, size, invalidate])

  return null
}
