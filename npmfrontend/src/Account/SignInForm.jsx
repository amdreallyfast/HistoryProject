import { useState } from "react"
import { useSelector } from "react-redux"
import { AccountError, login } from "../api/accountApi"
import { CodeField, FormButtons, FormError, RecoveryCodeField, SecretField, TextField } from "./formParts"
import { useFinishSignIn } from "./useFinishSignIn"
import { useSubmit } from "./useSubmit"

// Email and password first; the code is asked for only once those are right.
export function SignInForm() {
  const { loginEnded, neededToEdit } = useSelector((state) => state.accountReducer)
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [step, setStep] = useState("password") // "password", "code" or "recovery"
  const [code, setCode] = useState("")
  const { busy, error, setError, submit } = useSubmit()
  const finishSignIn = useFinishSignIn()

  const onSubmit = (e) => {
    e.preventDefault()
    submit(async () => {
      try {
        await login({
          email,
          password,
          twoFactorCode: step === "code" ? code : undefined,
          recoveryCode: step === "recovery" ? code : undefined,
        })
      } catch (err) {
        if (step === "code" && !(err instanceof AccountError)) {
          // The code will have run out by the time the server is back.
          setCode("")
          throw new AccountError("NoAnswer", "The server didn't answer. It may be starting up, which can take another minute or two. Then try again with the code your app shows.")
        }
        if (err.code !== "RequiresTwoFactor") throw err
        setStep("code")
        return
      }
      await finishSignIn()
    })
  }

  const switchTo = (nextStep) => {
    setStep(nextStep)
    setCode("")
    setError(null)
  }

  return (
    <form className="flex flex-col gap-3" onSubmit={onSubmit}>
      {loginEnded && (
        <p data-testid="login-ended" className="m-0 text-sm text-ink-muted">
          Your login has ended. Sign in again to go on; nothing you entered is lost.
        </p>
      )}

      {neededToEdit && step === "password" && (
        <p className="m-0 text-sm text-ink-muted">Sign in to create and edit events.</p>
      )}

      {/* Only hidden while the code is asked for: password managers read the login from here when
          the sign-in succeeds. */}
      <div className={step === "password" ? "contents" : "hidden"}>
        <TextField label="Email" type="email" name="username" autoComplete="username" autoFocus
          value={email} onChange={(e) => setEmail(e.target.value)} />
        <SecretField label="Password" name="password" autoComplete="current-password"
          value={password} onChange={(e) => setPassword(e.target.value)} />
      </div>
      {step === "code" && <CodeField autoFocus value={code} onChange={(e) => setCode(e.target.value)} />}
      {step === "recovery" && (
        <RecoveryCodeField autoFocus value={code} onChange={(e) => setCode(e.target.value)} />
      )}
      {step !== "password" && (
        <button type="button" className="self-start text-xs text-accent hover:underline"
          onClick={() => switchTo(step === "code" ? "recovery" : "code")}>
          {step === "code" ? "Use a recovery code instead" : "Use the authenticator app instead"}
        </button>
      )}

      <FormError>{error}</FormError>
      <FormButtons busy={busy} submitLabel="Sign in" />
    </form>
  )
}
