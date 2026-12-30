import { useState } from "react"
import { createOwnerAccount, login } from "../api/accountApi"
import { FormButtons, FormError, SecretField, TextField } from "./formParts"
import { useFinishSignIn } from "./useFinishSignIn"
import { useSubmit } from "./useSubmit"

// Creates the one owner account (page address with ?setup). The server refuses unless
// Account__SetupCode is set on it and there is no account yet.
export function CreateAccountForm() {
  const [form, setForm] = useState({ setupCode: "", email: "", displayName: "", password: "", repeat: "" })
  const { busy, error, submit } = useSubmit()
  const finishSignIn = useFinishSignIn()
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
      await createOwnerAccount(form)
      // Reloading the page shouldn't offer this again.
      window.history.replaceState(null, "", window.location.pathname)
      await login(form)
      await finishSignIn()
    })
  }

  return (
    <form className="flex flex-col gap-3" onSubmit={onSubmit}>
      <SecretField label="Setup code" autoComplete="off" autoFocus
        hint="The Account__SetupCode setting of the App Service." {...field("setupCode")} />
      <TextField label="Email" type="email" autoComplete="username" {...field("email")} />
      <TextField label="Public name" maxLength={100} autoComplete="nickname"
        hint="Shown as the author of your revisions." {...field("displayName")} />
      <SecretField label="Password" minLength={12} autoComplete="new-password"
        hint="At least 12 characters." {...field("password")} />
      <SecretField label="Password again" autoComplete="new-password"
        problem={repeatDiffers && "Not the same as the password above."} {...field("repeat")} />
      <FormError>{error}</FormError>
      <FormButtons busy={busy} submitLabel="Create account" />
    </form>
  )
}
