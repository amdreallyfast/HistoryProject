import { useEffect, useRef, useState } from "react"
import { parseLatLong } from "./latLongInput"

const DISCARD_GLOW_MS = 600 // matches .lat-long-input-discarded in index.css

// Two text boxes over a pin's coordinates. Enter, or Tab out of the longitude, applies both
// values. Escape, or going anywhere else on the page, discards them; if anything was changed the boxes first glow red briefly.
export function LatLongEditor({ latText, longText, onApply, onClose }) {
  const [lat, setLat] = useState(latText)
  const [long, setLong] = useState(longText)
  const [showErrors, setShowErrors] = useState(false)
  const [isDiscarded, setIsDiscarded] = useState(false)
  const containerRef = useRef()
  const latRef = useRef()
  const longRef = useRef()

  const latChanged = lat !== latText
  const longChanged = long !== longText
  const parsed = parseLatLong(lat, long)
  // A value that wasn't touched isn't applied, so it can't be wrong.
  const latError = showErrors && latChanged ? parsed.latError : null
  const longError = showErrors && longChanged ? parsed.longError : null

  const discard = () => {
    if (latChanged || longChanged) setIsDiscarded(true)
    else onClose()
  }

  // Refs, so the effects below don't restart on every render.
  const discardRef = useRef(discard)
  const onCloseRef = useRef(onClose)
  useEffect(() => {
    discardRef.current = discard
    onCloseRef.current = onClose
  })

  useEffect(() => {
    latRef.current.focus()
    latRef.current.select()

    // Not the boxes' blur event: that also fires when the user switches to another window, which
    // is what they do to look up the coordinates.
    const onPointerDown = (e) => {
      if (!containerRef.current.contains(e.target)) discardRef.current()
    }
    document.addEventListener("pointerdown", onPointerDown, true)
    return () => document.removeEventListener("pointerdown", onPointerDown, true)
  }, [])

  useEffect(() => {
    if (!isDiscarded) return
    const timer = setTimeout(() => onCloseRef.current(), DISCARD_GLOW_MS)
    return () => clearTimeout(timer)
  }, [isDiscarded])

  // Shift+Tab out of the boxes. No relatedTarget = a click (handled above) or another window.
  const onBlur = (e) => {
    if (e.relatedTarget && !containerRef.current.contains(e.relatedTarget)) discard()
  }

  const onKeyDown = (e) => {
    if (isDiscarded) return
    if (e.key === "Escape") {
      discard()
    }
    else if (e.key === "Enter" || (e.key === "Tab" && !e.shiftKey && e.target === longRef.current)) {
      const latBad = latChanged && parsed.latError
      const longBad = longChanged && parsed.longError
      // With good values, Tab keeps its usual effect: the focus leaves the boxes.
      if (e.key === "Enter" || latBad || longBad) e.preventDefault()
      if (latBad || longBad) {
        setShowErrors(true)
        ;(latBad ? latRef : longRef).current.focus()
        return
      }
      onApply({ lat: parsed.lat, long: parsed.long, latChanged, longChanged })
    }
  }

  const onChange = (setValue) => (e) => {
    setValue(e.target.value)
    setShowErrors(false)
  }

  const inputClass = (error) =>
    `lat-long-input ${error ? "lat-long-input-invalid" : ""} ${isDiscarded ? "lat-long-input-discarded" : ""}`

  return (
    <span
      ref={containerRef}
      className="flex flex-col gap-1"
      onClick={(e) => e.stopPropagation()}  // the row's click would deselect the pin
      onBlur={onBlur}
      onKeyDown={onKeyDown}
    >
      <span className="flex gap-1.5">
        <input
          ref={latRef}
          data-testid="lat-input"
          type="text"
          aria-label="Latitude"
          aria-invalid={!!latError}
          className={inputClass(latError)}
          readOnly={isDiscarded}
          value={lat}
          onChange={onChange(setLat)}
        />
        <input
          ref={longRef}
          data-testid="long-input"
          type="text"
          aria-label="Longitude"
          aria-invalid={!!longError}
          className={inputClass(longError)}
          readOnly={isDiscarded}
          value={long}
          onChange={onChange(setLong)}
        />
      </span>
      {[latError, longError].filter(Boolean).map((m) => <span key={m} className="field-error font-normal">{m}</span>)}
    </span>
  )
}
