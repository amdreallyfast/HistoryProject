import { useState } from "react"
import { useDispatch } from "react-redux"
import { getAccount, resetTwoFactor } from "../api/accountApi"
import { accountStateActions } from "../AppState/stateSliceAccount"
import { CodeField, FormButtons, FormError, RecoveryCodeField, SecretField } from "./formParts"
import { useSubmit } from "./useSubmit"

// For a new phone: turns 2FA off and goes straight on to setting it up again.
export function ResetTwoFactorForm() {
  const [password, setPassword] = useState("")
  const [code, setCode] = useState("")
  const [useRecoveryCode, setUseRecoveryCode] = useState(false)
  const { busy, error, setError, submit } = useSubmit()
  const reduxDispatch = useDispatch()
  const codeProps = { value: code, onChange: (e) => setCode(e.target.value) }

  const onSubmit = (e) => {
    e.preventDefault()
    submit(async () => {
      await resetTwoFactor({ password, [useRecoveryCode ? "recoveryCode" : "twoFactorCode"]: code })
      reduxDispatch(accountStateActions.setAccount(await getAccount()))
      reduxDispatch(accountStateActions.openDialog("twoFactor"))
    })
  }

  return (
    <form className="flex flex-col gap-3" onSubmit={onSubmit}>
      <p className="m-0 text-sm text-ink-muted">
        This cancels the entry in your current authenticator app and all recovery codes, then shows a new QR code.
        You can&apos;t edit events until you have set it up again.
      </p>
      <SecretField label="Password" name="password" autoComplete="current-password" autoFocus
        value={password} onChange={(e) => setPassword(e.target.value)} />
      {useRecoveryCode ? <RecoveryCodeField {...codeProps} /> : <CodeField {...codeProps} />}
      <button type="button" className="self-start text-xs text-accent hover:underline"
        onClick={() => { setUseRecoveryCode(!useRecoveryCode); setCode(""); setError(null) }}>
        {useRecoveryCode ? "Use the authenticator app instead" : "Use a recovery code instead"}
      </button>
      <FormError>{error}</FormError>
      <FormButtons busy={busy} submitLabel="Continue" />
    </form>
  )
}
