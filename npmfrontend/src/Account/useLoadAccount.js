import { useEffect } from "react"
import { useDispatch } from "react-redux"
import { getAccount } from "../api/accountApi"
import { LoginEndedError, readTokens, STORAGE_KEY } from "../api/loginTokens"
import { accountStateActions } from "../AppState/stateSliceAccount"

// Shows who is signed in, on startup and whenever the page is looked at again. Asking the server
// also renews an old login, so any visit counts as activity, not only editing.
export function useLoadAccount() {
  const reduxDispatch = useDispatch()

  useEffect(() => {
    const load = async () => {
      if (!readTokens()) {
        reduxDispatch(accountStateActions.setAccount(null))
        return
      }
      try {
        const account = await getAccount()
        // Signed out while waiting for the answer.
        if (readTokens()) reduxDispatch(accountStateActions.setAccount(account))
      } catch (err) {
        // Ended by inactivity: just signed out, no window. Reading needs no login.
        if (err instanceof LoginEndedError) reduxDispatch(accountStateActions.setAccount(null))
        // Otherwise the server is unreachable or waking up. Keep what we have; the next look retries.
        else console.error({ "useLoadAccount": err.message })
      }
    }

    const onVisible = () => { if (document.visibilityState === "visible") load() }
    // Another tab signed in or out.
    const onStorage = (e) => { if (e.key === STORAGE_KEY || e.key === null) load() }

    load()
    document.addEventListener("visibilitychange", onVisible)
    window.addEventListener("storage", onStorage)
    return () => {
      document.removeEventListener("visibilitychange", onVisible)
      window.removeEventListener("storage", onStorage)
    }
  }, [reduxDispatch])
}
