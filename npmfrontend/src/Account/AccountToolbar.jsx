import { useState } from "react"
import { useDispatch, useSelector } from "react-redux"
import { logout } from "../api/accountApi"
import { accountStateActions } from "../AppState/stateSliceAccount"

// The bar in the upper right corner: "Sign in", or the signed-in name with the account menu.
// Faint until the cursor is on it (see .account-toolbar in index.css), then solid with the menu.
// The menu is part of the same box and hangs over the details panel, so the bar never pushes the
// panel down. Keyboard and touch open it by pressing the button.
export function AccountToolbar() {
  const account = useSelector((state) => state.accountReducer.account)
  const [menuOpen, setMenuOpen] = useState(false)
  const reduxDispatch = useDispatch()
  const showMenu = menuOpen && account !== null

  const openDialog = (dialog) => {
    // The window blocks the page behind it, so the bar wouldn't notice the cursor leaving.
    setMenuOpen(false)
    reduxDispatch(accountStateActions.openDialog(dialog))
  }

  const onSignOut = () => {
    setMenuOpen(false)
    logout()
    reduxDispatch(accountStateActions.setAccount(null))
  }

  return (
    <section aria-label="Account" className="pointer-events-auto relative z-10 h-11 shrink-0 text-left">
      {/* Only the mouse hovers: a finger "leaves" as soon as it lifts, before its click arrives. */}
      <div data-testid="account-toolbar" data-open={showMenu} className="account-toolbar absolute inset-x-0 top-0 rounded-2xl"
        onPointerEnter={(e) => { if (e.pointerType === "mouse") setMenuOpen(true) }}
        onPointerLeave={(e) => { if (e.pointerType === "mouse") setMenuOpen(false) }}
        onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setMenuOpen(false) }}
        onKeyDown={(e) => { if (e.key === "Escape") setMenuOpen(false) }}>
        <div className="flex h-[42px] items-center justify-end px-2">
          <button type="button" data-testid="account-button"
            className="btn min-h-8 max-w-full px-3 text-sm text-ink hover:bg-white/10"
            aria-expanded={account ? showMenu : undefined}
            onClick={() => account ? setMenuOpen(true) : openDialog("signIn")}>
            <span className="truncate">{account ? account.displayName : "Sign in"}</span>
          </button>
        </div>

        {showMenu && (
          <div data-testid="account-menu" className="flex flex-col gap-1 border-t border-white/10 p-2 text-sm">
            <p className="m-0 truncate px-3 py-1 text-xs text-ink-muted" title={account.email}>{account.email}</p>
            {account.warning && <p data-testid="account-warning" className="field-error px-3 py-1">{account.warning}</p>}
            {account.twoFactorEnabled ? (
              <>
                <MenuItem onClick={() => openDialog("recoveryCodes")} note={`${account.recoveryCodesLeft ?? 0} left`}>New recovery codes</MenuItem>
                <MenuItem onClick={() => openDialog("resetTwoFactor")}>Move two-factor sign-in to a new phone</MenuItem>
              </>
            ) : (
              <MenuItem onClick={() => openDialog("twoFactor")} note="Needed to edit events">Set up two-factor sign-in</MenuItem>
            )}
            <MenuItem onClick={() => openDialog("changePassword")}>Change password</MenuItem>
            <MenuItem onClick={() => openDialog("signOutOthers")}>Sign out other devices</MenuItem>
            <button type="button" className="row-item px-3 py-2 text-danger-soft" onClick={onSignOut}>Sign out</button>
          </div>
        )}
      </div>
    </section>
  )
}

function MenuItem({ note, children, onClick }) {
  return (
    <button type="button" className="row-item px-3 py-2" onClick={onClick}>
      {children}
      {note && <span className="block text-xs text-ink-faint">{note}</span>}
    </button>
  )
}
