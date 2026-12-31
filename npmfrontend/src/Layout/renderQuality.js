// Render-quality choices made once at startup (claudePlans/13, D8): glass blur and canvas
// resolution, both reduced on software rasterizers.
//
// Re-blurring the live WebGL canvas under each panel every frame costs ~40% of the frame rate
// on a software rasterizer (measured on SwiftShader), so it's off there; real GPUs get it.
// `?blur=on` / `?blur=off` in the page URL overrides the automatic choice.

const SOFTWARE_RENDERER = /swiftshader|llvmpipe|softpipe|software/i

export function isSoftwareRenderer(rendererName) {
  return SOFTWARE_RENDERER.test(rendererName ?? "")
}

// The full-window canvas draws ~2x the pixels of the old center column. On a software
// rasterizer that cost ~35% of the frame rate while rotating, so render it at 70% resolution
// there (about half the pixels, back to the old layout's count; the browser scales it up).
// Real GPUs keep the device pixel ratio. `?dpr=<number>` in the URL overrides it.
export function canvasDpr(rendererName, search, devicePixelRatio) {
  const override = parseFloat(new URLSearchParams(search ?? "").get("dpr"))
  if (override > 0) return override
  return isSoftwareRenderer(rendererName) ? 0.7 : devicePixelRatio
}

// Pure decision, unit-tested: override from the URL wins, else blur unless software rendering.
export function shouldBlur(rendererName, search) {
  const override = new URLSearchParams(search ?? "").get("blur")
  if (override === "on") return true
  if (override === "off") return false
  return !isSoftwareRenderer(rendererName)
}

let cachedRendererName = null
export function webglRendererName() {
  if (cachedRendererName) return cachedRendererName
  cachedRendererName = readRendererName()
  return cachedRendererName
}

function readRendererName() {
  try {
    const gl = document.createElement("canvas").getContext("webgl")
    if (!gl) return "none"
    const ext = gl.getExtension("WEBGL_debug_renderer_info")
    return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)
  } catch {
    return "unknown"
  }
}

// Called once at startup. Sets the CSS variable the .glass class reads, plus a data attribute
// (data-glass-blur="on|off") that tests and debugging can check.
export function applyGlassBlur() {
  const on = shouldBlur(webglRendererName(), window.location.search)
  document.documentElement.dataset.glassBlur = on ? "on" : "off"
  if (!on) {
    document.documentElement.style.setProperty("--glass-blur", "0px")
  }
}
