import { useDispatch, useSelector } from "react-redux"
import { accountStateActions } from "../AppState/stateSliceAccount"

// "Sign in", or the signed-in name, which opens the account window.
export function AccountButton() {
  const account = useSelector((state) => state.accountReducer.account)
  const reduxDispatch = useDispatch()

  return (
    <button type="button" data-testid="account-button"
      className="btn-secondary min-h-7 max-w-[130px] px-2.5 text-xs"
      title={account ? `Signed in as ${account.displayName}` : undefined}
      onClick={() => reduxDispatch(accountStateActions.openDialog(account ? "account" : "signIn"))}>
      <span className="truncate">{account ? account.displayName : "Sign in"}</span>
    </button>
  )
}
