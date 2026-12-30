import { useId } from "react"
import { useDispatch } from "react-redux"
import { accountStateActions } from "../AppState/stateSliceAccount"

export function TextField({ label, hint, ...inputProps }) {
  const hintId = useId()
  return (
    <div className="flex flex-col gap-1.5">
      <label className="flex flex-col gap-1.5 text-xs text-ink-muted">
        {label}
        <input className="field text-sm" required aria-describedby={hint ? hintId : undefined} {...inputProps} />
      </label>
      {hint && <span id={hintId} className="field-hint">{hint}</span>}
    </div>
  )
}

// The authenticator app's code. The hints let phones and password managers offer it.
export function CodeField(props) {
  return (
    <TextField label="6-digit code from your authenticator app" inputMode="numeric"
      autoComplete="one-time-code" maxLength={7} data-testid="two-factor-code" {...props} />
  )
}

export function FormError({ children }) {
  return children ? <p role="alert" data-testid="account-error" className="field-error">{children}</p> : null
}

export function FormButtons({ busy, submitLabel, cancelLabel = "Cancel" }) {
  const reduxDispatch = useDispatch()
  return (
    <div className="mt-1 flex justify-end gap-2">
      <button type="button" className="btn-secondary" onClick={() => reduxDispatch(accountStateActions.closeDialog())}>
        {cancelLabel}
      </button>
      <button type="submit" className="btn-primary" disabled={busy}>{busy ? "Please wait…" : submitLabel}</button>
    </div>
  )
}
