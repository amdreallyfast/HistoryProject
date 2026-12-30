import { useState } from "react"
import { useDispatch } from "react-redux"
import { AccountError } from "../api/accountApi"
import { LoginEndedError } from "../api/loginTokens"
import { accountStateActions } from "../AppState/stateSliceAccount"

// Runs one request at a time for a form, and holds the message to show if it fails.
export function useSubmit() {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const reduxDispatch = useDispatch()

  const submit = async (action) => {
    setBusy(true)
    setError(null)
    try {
      await action()
    } catch (err) {
      if (err instanceof LoginEndedError) reduxDispatch(accountStateActions.loginHasEnded())
      // fetch() itself fails with a TypeError, whose text means nothing to a person.
      else setError(err instanceof AccountError ? err.message : "Could not reach the server. It may be waking up; try again in a moment.")
    } finally {
      setBusy(false)
    }
  }

  return { busy, error, setError, submit }
}
