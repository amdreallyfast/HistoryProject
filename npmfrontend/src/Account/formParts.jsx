import { useEffect, useId, useState } from "react"
import { useDispatch } from "react-redux"
import { accountStateActions } from "../AppState/stateSliceAccount"

// `problem` replaces the hint and turns the field red. `button` goes inside the field's right end.
export function TextField({ label, hint, problem, button, inputClassName = "", ...inputProps }) {
  const inputId = useId()
  const noteId = useId()
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={inputId} className="text-xs text-ink-muted">{label}</label>
      <div className="relative">
        <input id={inputId} required aria-invalid={problem ? true : undefined}
          aria-describedby={problem || hint ? noteId : undefined}
          className={`field w-full text-sm ${problem ? "field-invalid" : ""} ${button ? "pr-14" : ""} ${inputClassName}`}
          {...inputProps} />
        {button}
      </div>
      {(problem || hint) && <span id={noteId} className={problem ? "field-error" : "field-hint"}>{problem || hint}</span>}
    </div>
  )
}

// Hidden while typing, like any password, with a button to check what was typed.
// `notALogin`: for a secret that password managers must leave alone. Browsers take any password
// input for the login's password, and the text field before it for the username, so this one is a
// text input that only looks hidden.
export function SecretField({ notALogin, ...props }) {
  const [shown, setShown] = useState(false)
  return (
    <TextField {...props} type={shown || notALogin ? "text" : "password"} spellCheck={false} autoCapitalize="none"
      inputClassName={notALogin && !shown ? "[-webkit-text-security:disc]" : ""}
      button={
        <button type="button" aria-pressed={shown} aria-label={`Show ${props.label.toLowerCase()}`}
          className="absolute inset-y-0 right-0 px-3 text-xs text-ink-muted hover:text-ink"
          onClick={() => setShown(!shown)}>
          {shown ? "Hide" : "Show"}
        </button>
      } />
  )
}

// The authenticator app's code. The hints let phones and password managers offer it.
export function CodeField(props) {
  return (
    <TextField label="6-digit code from your authenticator app" inputMode="numeric"
      name="one-time-code" autoComplete="one-time-code" maxLength={7} data-testid="two-factor-code" {...props} />
  )
}

export function FormError({ children }) {
  return children ? <p role="alert" data-testid="account-error" className="field-error">{children}</p> : null
}

export function FormButtons({ busy, submitLabel, cancelLabel = "Cancel" }) {
  const reduxDispatch = useDispatch()
  return (
    <>
      {busy && <SlowNotice />}
      <div className="mt-1 flex justify-end gap-2">
        <button type="button" className="btn-secondary" onClick={() => reduxDispatch(accountStateActions.closeDialog())}>
          {cancelLabel}
        </button>
        <button type="submit" className="btn-primary" disabled={busy}>{busy ? "Please wait…" : submitLabel}</button>
      </div>
    </>
  )
}

// The server sleeps when idle and restarts on every deployment. Normally it answers within a second.
const SLOW_AFTER_MS = 4000

function SlowNotice() {
  const [slow, setSlow] = useState(false)
  useEffect(() => {
    const timer = setTimeout(() => setSlow(true), SLOW_AFTER_MS)
    return () => clearTimeout(timer)
  }, [])
  return (
    <p role="status" className="m-0 text-xs text-ink-muted empty:hidden">
      {slow && "The server is slow to answer. It may be starting up, which can take a minute or two."}
    </p>
  )
}

export function RecoveryCodeField(props) {
  return <TextField label="Recovery code" hint="Each code works once." autoComplete="off" {...props} />
}

// What a form turns into once it worked.
export function Done({ children }) {
  const reduxDispatch = useDispatch()
  return (
    <div className="flex flex-col gap-3">
      <p role="status" className="m-0 text-sm">{children}</p>
      <button type="button" className="btn-primary self-end" autoFocus
        onClick={() => reduxDispatch(accountStateActions.closeDialog())}>Close</button>
    </div>
  )
}
