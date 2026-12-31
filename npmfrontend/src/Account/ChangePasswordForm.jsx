import { useState } from "react"
import { useSelector } from "react-redux"
import { changePassword } from "../api/accountApi"
import { Done, FormButtons, FormError, SecretField } from "./formParts"
import { useSubmit } from "./useSubmit"

export function ChangePasswordForm() {
  const email = useSelector((state) => state.accountReducer.account?.email)
  const [currentPassword, setCurrentPassword] = useState("")
  const [newPassword, setNewPassword] = useState("")
  const [repeat, setRepeat] = useState("")
  const [done, setDone] = useState(false)
  const { busy, error, submit } = useSubmit()
  const repeatDiffers = repeat !== "" && repeat !== newPassword

  const onSubmit = (e) => {
    e.preventDefault()
    if (repeatDiffers) return // the field says why
    submit(async () => {
      await changePassword({ currentPassword, newPassword })
      setDone(true)
    })
  }

  if (done) return <Done>Your password is changed. Other devices have to sign in again.</Done>
  return (
    <form className="flex flex-col gap-3" onSubmit={onSubmit}>
      {/* Tells password managers which login to update. */}
      <input type="email" name="username" autoComplete="username" className="hidden" readOnly value={email ?? ""} />
      <SecretField label="Current password" name="password" autoComplete="current-password" autoFocus
        value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} />
      <SecretField label="New password" name="new-password" minLength={12} autoComplete="new-password"
        hint="At least 12 characters." value={newPassword} onChange={(e) => setNewPassword(e.target.value)} />
      <SecretField label="New password again" name="new-password-again" autoComplete="new-password"
        problem={repeatDiffers && "Not the same as the password above."}
        value={repeat} onChange={(e) => setRepeat(e.target.value)} />
      <FormError>{error}</FormError>
      <FormButtons busy={busy} submitLabel="Change password" />
    </form>
  )
}
