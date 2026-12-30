import { useState } from "react"
import { useDispatch } from "react-redux"
import { AccountError, createOwnerAccount, login } from "../api/accountApi"
import { accountStateActions } from "../AppState/stateSliceAccount"
import { FormButtons, FormError, SecretField, TextField } from "./formParts"
import { useFinishSignIn } from "./useFinishSignIn"
import { useSubmit } from "./useSubmit"

// Creates the one owner account (page address with ?setup). The server refuses unless
// Account__SetupCode is set on it and there is no account yet.
export function CreateAccountForm() {
  const [form, setForm] = useState({ setupCode: "", email: "", displayName: "", password: "", repeat: "" })
  const { busy, error, submit } = useSubmit()
  const [alreadyExists, setAlreadyExists] = useState(false)
  const finishSignIn = useFinishSignIn()
  const reduxDispatch = useDispatch()
  // Updates from the previous state: a password manager fills several fields at once.
  const field = (name) => ({
    value: form[name],
    onChange: (e) => {
      const { value } = e.target
      setForm((previous) => ({ ...previous, [name]: value }))
    },
  })

  const repeatDiffers = form.repeat !== "" && form.repeat !== form.password

  const onSubmit = (e) => {
    e.preventDefault()
    if (repeatDiffers) return // the field says why
    submit(async () => {
      // An earlier try can have made the account without the answer arriving here. So if there is
      // one already, sign in to it with what was typed instead of stopping.
      let existed = false
      try {
        await createOwnerAccount(form)
      } catch (err) {
        if (err.code !== "AlreadySetUp") throw err
        existed = true
        setAlreadyExists(true)
      }
      // Reloading the page shouldn't offer this again.
      window.history.replaceState(null, "", window.location.pathname)
      try {
        await login(form)
      } catch (err) {
        if (existed && err.code === "WrongLogin") {
          throw new AccountError(err.code, "An account already exists, with a different email or password than these.")
        }
        if (existed && err.code === "RequiresTwoFactor") {
          throw new AccountError(err.code, "This account already exists and has two-factor sign-in. Sign in with a code instead.")
        }
        throw err
      }
      await finishSignIn()
    })
  }

  // Email directly above the password: that is where browsers look for the username.
  return (
    <form className="flex flex-col gap-3" onSubmit={onSubmit}>
      <SecretField label="Setup code" name="setup-code" notALogin autoComplete="off" autoFocus
        hint="The Account__SetupCode setting of the App Service." {...field("setupCode")} />
      <TextField label="Public name" name="nickname" maxLength={100} autoComplete="nickname"
        hint="Shown as the author of your revisions." {...field("displayName")} />
      <TextField label="Email" type="email" name="username" autoComplete="username" {...field("email")} />
      <SecretField label="Password" name="new-password" minLength={12} autoComplete="new-password"
        hint="At least 12 characters." {...field("password")} />
      <SecretField label="Password again" name="new-password-again" autoComplete="new-password"
        problem={repeatDiffers && "Not the same as the password above."} {...field("repeat")} />
      <FormError>{error}</FormError>
      {alreadyExists && error && (
        <button type="button" className="self-start text-xs text-accent hover:underline"
          onClick={() => reduxDispatch(accountStateActions.openDialog("signIn"))}>
          Go to sign in
        </button>
      )}
      <FormButtons busy={busy} submitLabel="Create account" />
    </form>
  )
}
