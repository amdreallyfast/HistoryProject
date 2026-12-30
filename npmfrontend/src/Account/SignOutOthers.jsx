import { useState } from "react"
import { signOutOthers } from "../api/accountApi"
import { Done, FormButtons, FormError } from "./formParts"
import { useSubmit } from "./useSubmit"

export function SignOutOthers() {
  const [done, setDone] = useState(false)
  const { busy, error, submit } = useSubmit()

  const onSubmit = (e) => {
    e.preventDefault()
    submit(async () => {
      await signOutOthers()
      setDone(true)
    })
  }

  if (done) return <Done>Done. Other devices stop working within the hour, and then have to sign in again.</Done>
  return (
    <form className="flex flex-col gap-3" onSubmit={onSubmit}>
      <p className="m-0 text-sm text-ink-muted">
        Ends your login in every other browser and on every other device. This one stays signed in.
      </p>
      <FormError>{error}</FormError>
      <FormButtons busy={busy} submitLabel="Sign them out" />
    </form>
  )
}
