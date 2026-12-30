import { useState } from "react"
import { CodeField, RecoveryCodeField, SecretField } from "./formParts"

// The password and a code again, for changes that a stolen login must not be enough for.
// Returns the fields to show, and what to send.
export function useLoginProof() {
  const [password, setPassword] = useState("")
  const [code, setCode] = useState("")
  const [useRecoveryCode, setUseRecoveryCode] = useState(false)
  const codeProps = { value: code, onChange: (e) => setCode(e.target.value) }

  const fields = (
    <>
      <SecretField label="Password" name="password" autoComplete="current-password" autoFocus
        value={password} onChange={(e) => setPassword(e.target.value)} />
      {useRecoveryCode ? <RecoveryCodeField {...codeProps} /> : <CodeField {...codeProps} />}
      <button type="button" className="self-start text-xs text-accent hover:underline"
        onClick={() => { setUseRecoveryCode(!useRecoveryCode); setCode("") }}>
        {useRecoveryCode ? "Use the authenticator app instead" : "Use a recovery code instead"}
      </button>
    </>
  )
  return { fields, proof: { password, [useRecoveryCode ? "recoveryCode" : "twoFactorCode"]: code } }
}
