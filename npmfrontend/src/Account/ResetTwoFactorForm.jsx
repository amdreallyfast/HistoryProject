import { useDispatch } from "react-redux"
import { getAccount, resetTwoFactor } from "../api/accountApi"
import { accountStateActions } from "../AppState/stateSliceAccount"
import { FormButtons, FormError } from "./formParts"
import { useLoginProof } from "./useLoginProof"
import { useSubmit } from "./useSubmit"

// For a new phone: turns 2FA off and goes straight on to setting it up again.
export function ResetTwoFactorForm() {
  const { fields, proof } = useLoginProof()
  const { busy, error, submit } = useSubmit()
  const reduxDispatch = useDispatch()

  const onSubmit = (e) => {
    e.preventDefault()
    submit(async () => {
      await resetTwoFactor(proof)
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
      {fields}
      <FormError>{error}</FormError>
      <FormButtons busy={busy} submitLabel="Continue" />
    </form>
  )
}
