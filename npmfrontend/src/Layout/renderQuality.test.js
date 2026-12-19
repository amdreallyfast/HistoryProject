import { describe, expect, it } from "vitest"
import { canvasDpr, shouldBlur } from "./renderQuality"

describe("shouldBlur", () => {
  it("blurs on a hardware renderer", () => {
    expect(shouldBlur("ANGLE (NVIDIA, NVIDIA GeForce RTX 3070 Direct3D11)", "")).toBe(true)
  })
  it("does not blur on software renderers", () => {
    expect(shouldBlur("ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero)), SwiftShader driver)", "")).toBe(false)
    expect(shouldBlur("llvmpipe (LLVM 15.0.7, 256 bits)", "")).toBe(false)
    expect(shouldBlur("Microsoft Basic Render Driver (Software)", "")).toBe(false)
  })
  it("lets the URL override either way", () => {
    expect(shouldBlur("SwiftShader", "?blur=on")).toBe(true)
    expect(shouldBlur("NVIDIA", "?x=1&blur=off")).toBe(false)
  })
  it("treats a missing renderer name as hardware", () => {
    expect(shouldBlur(undefined, "")).toBe(true)
  })
})

describe("canvasDpr", () => {
  it("keeps the device pixel ratio on a hardware renderer", () => {
    expect(canvasDpr("NVIDIA GeForce", "", 2)).toBe(2)
  })
  it("renders at 70% on a software renderer", () => {
    expect(canvasDpr("SwiftShader driver", "", 1)).toBe(0.7)
  })
  it("lets ?dpr= override it", () => {
    expect(canvasDpr("SwiftShader driver", "?dpr=1", 1)).toBe(1)
    expect(canvasDpr("NVIDIA", "?dpr=0.5", 2)).toBe(0.5)
  })
})
