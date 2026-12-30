import { useState } from "react"
import { useDispatch } from "react-redux"
import { createRecoveryCodes, getAccount } from "../api/accountApi"
import { accountStateActions } from "../AppState/stateSliceAccount"
import { FormError } from "./formParts"
import { useSubmit } from "./useSubmit"

// Making new codes cancels the old ones, so it waits for a click.
export function RecoveryCodes() {
  const [codes, setCodes] = useState(null)
  const [copied, setCopied] = useState(false)
  const { busy, error, submit } = useSubmit()
  const reduxDispatch = useDispatch()

  const onCreate = () => submit(async () => {
    setCodes(await createRecoveryCodes())
    reduxDispatch(accountStateActions.setAccount(await getAccount()))
  })
  const onCopy = async () => {
    await navigator.clipboard.writeText(codes.join("\n"))
    setCopied(true)
  }

  return (
    <div className="flex flex-col gap-3">
      <p className="m-0 text-sm text-ink-muted">
        {codes
          ? "Save these somewhere safe, away from your phone. They won't be shown again."
          : "If you lose your phone, a recovery code signs you in instead. Each works once. Creating new codes cancels any older ones."}
      </p>
      {codes && (
        <ul data-testid="recovery-codes" className="card m-0 grid list-none grid-cols-2 gap-x-4 gap-y-1 font-mono text-sm">
          {codes.map((code) => <li key={code}>{code}</li>)}
        </ul>
      )}
      <FormError>{error}</FormError>
      <div className="mt-1 flex justify-end gap-2">
        {codes
          ? <button type="button" className="btn-secondary" onClick={onCopy}>{copied ? "Copied" : "Copy"}</button>
          : <button type="button" className="btn-secondary" onClick={() => reduxDispatch(accountStateActions.closeDialog())}>Not now</button>}
        {codes
          ? <button type="button" className="btn-primary" onClick={() => reduxDispatch(accountStateActions.closeDialog())}>I&apos;ve saved them</button>
          : <button type="button" className="btn-primary" disabled={busy} onClick={onCreate}>{busy ? "Please wait…" : "Create codes"}</button>}
      </div>
    </div>
  )
}
