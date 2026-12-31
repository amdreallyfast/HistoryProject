import { useEffect, useState } from "react"
import { useDispatch, useSelector } from "react-redux"
import { QRCodeSVG } from "qrcode.react"
import { enableTwoFactor, getAccount, getTwoFactorSetup } from "../api/accountApi"
import { accountStateActions } from "../AppState/stateSliceAccount"
import { CodeField, FormButtons, FormError } from "./formParts"
import { useSubmit } from "./useSubmit"

export function TwoFactorForm() {
  const [setup, setSetup] = useState(null)
  const [code, setCode] = useState("")
  const { busy, error, submit } = useSubmit()
  const reduxDispatch = useDispatch()
  const canEdit = useSelector((state) => state.accountReducer.account?.canEdit)

  const loadSetup = () => submit(async () => setSetup(await getTwoFactorSetup()))
  // eslint-disable-next-line react-hooks/exhaustive-deps -- once, on mount
  useEffect(() => { loadSetup() }, [])

  const onSubmit = (e) => {
    e.preventDefault()
    if (!setup) {
      loadSetup()
      return
    }
    submit(async () => {
      await enableTwoFactor(code)
      reduxDispatch(accountStateActions.setAccount(await getAccount()))
      reduxDispatch(accountStateActions.openDialog("recoveryCodes"))
    })
  }

  return (
    <form className="flex flex-col gap-3" onSubmit={onSubmit}>
      <p className="m-0 text-sm text-ink-muted">
        Scan this with Google Authenticator or another authenticator app, then enter the code it shows.
        {!canEdit && " You need this to create and edit events."}
      </p>
      {setup && (
        <>
          {/* White around the code: scanners need the light border. */}
          <div data-testid="two-factor-qr" className="self-center rounded-lg bg-white p-3">
            <QRCodeSVG value={setup.authenticatorUri} size={176} title="QR code for your authenticator app" />
          </div>
          <p className="m-0 text-xs text-ink-faint">
            Can&apos;t scan it? Enter this key in the app:{" "}
            <code data-testid="two-factor-key" className="break-all text-ink-soft">{setup.sharedKey.match(/.{1,4}/g).join(" ")}</code>
          </p>
          <CodeField autoFocus value={code} onChange={(e) => setCode(e.target.value)} />
        </>
      )}
      <FormError>{error}</FormError>
      <FormButtons busy={busy} submitLabel={setup ? "Turn on" : "Try again"} cancelLabel="Not now" />
    </form>
  )
}
