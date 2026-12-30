import { useDispatch } from "react-redux"
import { getAccount } from "../api/accountApi"
import { accountStateActions } from "../AppState/stateSliceAccount"

// After a sign-in: show the account, then go on to whatever part of 2FA isn't done yet.
export function useFinishSignIn() {
  const reduxDispatch = useDispatch()
  return async () => {
    const account = await getAccount()
    reduxDispatch(accountStateActions.setAccount(account))
    if (!account.twoFactorEnabled) reduxDispatch(accountStateActions.openDialog("twoFactor"))
    // None left also means setup was interrupted before they were shown.
    else if (account.recoveryCodesLeft === 0) reduxDispatch(accountStateActions.openDialog("recoveryCodes"))
    else reduxDispatch(accountStateActions.closeDialog())
  }
}
