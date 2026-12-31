import { useState } from "react"
import { useDispatch, useSelector } from "react-redux"
import { createRecoveryCodes, getAccount } from "../api/accountApi"
import { accountStateActions } from "../AppState/stateSliceAccount"
import { FormButtons, FormError } from "./formParts"
import { useLoginProof } from "./useLoginProof"
import { useSubmit } from "./useSubmit"

// Making new codes cancels the old ones, so it waits for a click, and asks for the password and a
// code. Not for the first codes, right after turning on 2FA.
export function RecoveryCodes() {
  const isFirstTime = useSelector((state) => state.accountReducer.account?.recoveryCodesLeft === null)
  const [codes, setCodes] = useState(null)
  const { fields, proof } = useLoginProof()
  const { busy, error, submit } = useSubmit()
  const reduxDispatch = useDispatch()

  if (codes) return <NewCodes codes={codes} />

  const onSubmit = (e) => {
    e.preventDefault()
    submit(async () => {
      setCodes(await createRecoveryCodes(isFirstTime ? {} : proof))
      reduxDispatch(accountStateActions.setAccount(await getAccount()))
    })
  }

  return (
    <form className="flex flex-col gap-3" onSubmit={onSubmit}>
      <p className="m-0 text-sm text-ink-muted">
        If you lose your phone, a recovery code signs you in instead. Each works once.
        {!isFirstTime && " Creating new codes cancels the ones you have."}
      </p>
      {!isFirstTime && fields}
      <FormError>{error}</FormError>
      <FormButtons busy={busy} submitLabel="Create codes" cancelLabel="Not now" />
    </form>
  )
}

function NewCodes({ codes }) {
  const [copied, setCopied] = useState(false)
  const reduxDispatch = useDispatch()
  const onCopy = async () => {
    await navigator.clipboard.writeText(codes.join("\n"))
    setCopied(true)
  }

  return (
    <div className="flex flex-col gap-3">
      <p className="m-0 text-sm text-ink-muted">
        Save these somewhere safe, away from your phone. They won&apos;t be shown again.
      </p>
      <ul data-testid="recovery-codes" className="card m-0 grid list-none grid-cols-2 gap-x-4 gap-y-1 font-mono text-sm">
        {codes.map((code) => <li key={code}>{code}</li>)}
      </ul>
      <div className="mt-1 flex justify-end gap-2">
        <button type="button" className="btn-secondary" onClick={onCopy}>{copied ? "Copied" : "Copy"}</button>
        <button type="button" className="btn-primary" onClick={() => reduxDispatch(accountStateActions.closeDialog())}>I&apos;ve saved them</button>
      </div>
    </div>
  )
}
