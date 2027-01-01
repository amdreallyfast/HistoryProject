import { useEffect, useRef } from "react"

// A question over the editor. The safe choice has the focus, and Escape means the same wherever
// the focus is. `children` are the other buttons.
export function EditorPrompt({ testId, title, text, error, safeLabel, onSafe, disabled, children }) {
  const safeButtonRef = useRef(null)
  const onSafeRef = useRef(onSafe)
  useEffect(() => { onSafeRef.current = disabled ? () => {} : onSafe })

  useEffect(() => {
    safeButtonRef.current?.focus()
    const onKeyDown = (e) => {
      if (e.key === "Escape") onSafeRef.current()
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [])

  return (
    <div data-testid={testId} className="absolute inset-0 z-20 flex items-center justify-center rounded-2xl bg-[#03050b]/70 p-6">
      <div role="alertdialog" aria-modal="true" aria-labelledby={`${testId}-title`} aria-describedby={`${testId}-text`}
        className="flex w-full flex-col gap-3 rounded-2xl border border-white/15 bg-[#0d1220] p-5 text-left">
        <h2 id={`${testId}-title`} className="m-0 font-display text-lg font-semibold">{title}</h2>
        <p id={`${testId}-text`} className="m-0 text-sm text-ink-muted">{text}</p>
        {error && <p role="alert" className="field-error m-0">{error}</p>}
        <div className="flex flex-wrap justify-end gap-2">
          <button ref={safeButtonRef} className="btn-secondary" onClick={onSafe} disabled={disabled}>{safeLabel}</button>
          {children}
        </div>
      </div>
    </div>
  )
}
