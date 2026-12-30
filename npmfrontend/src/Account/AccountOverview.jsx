import { useDispatch, useSelector } from "react-redux"
import { logout } from "../api/accountApi"
import { accountStateActions } from "../AppState/stateSliceAccount"

export function AccountOverview() {
  const account = useSelector((state) => state.accountReducer.account)
  const reduxDispatch = useDispatch()
  if (!account) return null // signed out in another tab

  const onSignOut = () => {
    logout()
    reduxDispatch(accountStateActions.setAccount(null))
    reduxDispatch(accountStateActions.closeDialog())
  }

  return (
    <div className="flex flex-col gap-3 text-sm">
      <div className="card">
        <span className="font-semibold">{account.displayName}</span>
        <span className="text-xs text-ink-muted">{account.email}</span>
      </div>
      <div className="flex items-center justify-between gap-2">
        <span>
          Two-factor sign-in is {account.twoFactorEnabled ? "on" : "off"}
          {account.twoFactorEnabled && (
            <span className="block text-xs text-ink-faint">{account.recoveryCodesLeft} recovery codes left</span>
          )}
        </span>
        <button type="button" className="btn-quiet min-h-8 px-3 text-xs"
          onClick={() => reduxDispatch(accountStateActions.openDialog(account.twoFactorEnabled ? "recoveryCodes" : "twoFactor"))}>
          {account.twoFactorEnabled ? "New recovery codes" : "Set up"}
        </button>
      </div>
      <div className="mt-1 flex justify-end gap-2">
        <button type="button" className="btn-danger" onClick={onSignOut}>Sign out</button>
        <button type="button" className="btn-secondary" autoFocus onClick={() => reduxDispatch(accountStateActions.closeDialog())}>Close</button>
      </div>
    </div>
  )
}
