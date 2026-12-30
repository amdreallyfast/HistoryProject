import { useEffect, useRef } from "react"
import { useDispatch, useSelector } from "react-redux"
import { accountStateActions } from "../AppState/stateSliceAccount"
import { SignInForm } from "./SignInForm"
import { CreateAccountForm } from "./CreateAccountForm"
import { TwoFactorForm } from "./TwoFactorForm"
import { RecoveryCodes } from "./RecoveryCodes"
import { ChangePasswordForm } from "./ChangePasswordForm"
import { ResetTwoFactorForm } from "./ResetTwoFactorForm"
import { SignOutOthers } from "./SignOutOthers"
import { useLoadAccount } from "./useLoadAccount"

const VIEWS = {
  signIn: { title: "Sign in", View: SignInForm },
  createAccount: { title: "Create your account", View: CreateAccountForm },
  twoFactor: { title: "Set up two-factor sign-in", View: TwoFactorForm },
  recoveryCodes: { title: "Recovery codes", View: RecoveryCodes },
  changePassword: { title: "Change password", View: ChangePasswordForm },
  resetTwoFactor: { title: "Move two-factor sign-in to a new phone", View: ResetTwoFactorForm },
  signOutOthers: { title: "Sign out other devices", View: SignOutOthers },
}

// The window for signing in and setting up the account (claudePlans/15), in the upper right corner
// like the AccountToolbar that opens it. A native modal <dialog>:
// the browser keeps the focus inside, blocks the page behind, and closes it on Escape.
export function AccountDialog() {
  const dialog = useSelector((state) => state.accountReducer.dialog)
  const reduxDispatch = useDispatch()
  const dialogRef = useRef(null)
  const open = dialog !== null

  useLoadAccount()

  // Creating the owner's account is done once, so it has an address instead of a button.
  useEffect(() => {
    if (new URLSearchParams(window.location.search).has("setup")) {
      reduxDispatch(accountStateActions.openDialog("createAccount"))
    }
  }, [reduxDispatch])

  useEffect(() => {
    if (open && !dialogRef.current?.open) dialogRef.current?.showModal()
  }, [open])

  if (!open) return null
  const { title, View } = VIEWS[dialog]

  return (
    <dialog ref={dialogRef} data-testid="account-dialog" aria-labelledby="account-dialog-title"
      onClose={() => reduxDispatch(accountStateActions.closeDialog())}
      className="mb-auto ml-auto mr-4 mt-4 max-h-[calc(100vh-2rem)] w-[380px] max-w-[calc(100vw-2rem)] rounded-2xl border border-white/15 bg-[#0d1220] p-5 text-left text-ink backdrop:bg-[#03050b]/70">
      <h2 id="account-dialog-title" className="m-0 mb-3 font-display text-lg font-semibold">{title}</h2>
      {/* key: a fresh form for each view, so no typed password is carried over. */}
      <View key={dialog} />
    </dialog>
  )
}
