import { useEffect, useRef, useState } from "react"
import { useDispatch, useSelector } from "react-redux"
import { logout } from "../api/accountApi"
import { accountStateActions } from "../AppState/stateSliceAccount"

// How long a menu that was only hovered stays after the cursor leaves, so an overshoot can come back.
const HOVER_CLOSE_DELAY_MS = 500

// The bar in the upper right corner: "Sign in", or the signed-in name with the account menu.
// Faint until the cursor is on it (see .account-toolbar in index.css), then solid with the menu.
// The menu is part of the same box and hangs over the details panel, so the bar never pushes the
// panel down.
// Hovering opens the menu for as long as the cursor is on it. A click (or Enter, or a tap) on the
// bar keeps it open until the next click on the bar, a click elsewhere, or Esc. While open, an
// invisible margin around the box (index.css) still counts as being on it.
export function AccountToolbar() {
  const account = useSelector((state) => state.accountReducer.account)
  const [openedBy, setOpenedBy] = useState(null) // null (closed), "hover" or "click"
  const [cursorOnBar, setCursorOnBar] = useState(false)
  const barRef = useRef(null)
  const reduxDispatch = useDispatch()
  const isOpen = openedBy !== null
  const showMenu = isOpen && account !== null
  const closeMenu = () => setOpenedBy(null)

  useEffect(() => {
    if (openedBy !== "hover" || cursorOnBar) return
    const timer = setTimeout(() => setOpenedBy(null), HOVER_CLOSE_DELAY_MS)
    return () => clearTimeout(timer)
  }, [openedBy, cursorOnBar])

  // On the document, because the focus may be anywhere while the menu is open.
  useEffect(() => {
    if (!isOpen) return
    const onPointerDown = (e) => { if (!barRef.current?.contains(e.target)) setOpenedBy(null) }
    const onKeyDown = (e) => { if (e.key === "Escape") setOpenedBy(null) }
    document.addEventListener("pointerdown", onPointerDown, true)
    document.addEventListener("keydown", onKeyDown, true)
    return () => {
      document.removeEventListener("pointerdown", onPointerDown, true)
      document.removeEventListener("keydown", onKeyDown, true)
    }
  }, [isOpen])

  const onBarClick = () => {
    if (account) setOpenedBy(openedBy === "click" ? null : "click")
  }

  const openDialog = (dialog) => {
    // The window blocks the page behind it, so the bar wouldn't notice the cursor leaving.
    closeMenu()
    reduxDispatch(accountStateActions.openDialog(dialog))
  }

  const onSignOut = () => {
    closeMenu()
    logout()
    reduxDispatch(accountStateActions.setAccount(null))
  }

  return (
    <section aria-label="Account" className="pointer-events-auto relative z-10 h-11 shrink-0 text-left">
      {/* Only the mouse hovers: a finger "leaves" as soon as it lifts, before its click arrives. */}
      <div ref={barRef} data-testid="account-toolbar" data-open={showMenu} className="account-toolbar absolute inset-x-0 top-0 rounded-2xl"
        onPointerEnter={(e) => {
          if (e.pointerType !== "mouse") return
          setCursorOnBar(true)
          setOpenedBy((by) => by ?? "hover")
        }}
        onPointerLeave={(e) => { if (e.pointerType === "mouse") setCursorOnBar(false) }}
        // Tabbing away closes it. Without a relatedTarget, it was a click on the menu's own text or margin.
        onBlur={(e) => { if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) closeMenu() }}>
        {/* The whole row takes the click; the button's own clicks, also from the keyboard, end up here. */}
        <div className="flex h-[42px] items-center justify-end px-2" onClick={onBarClick}>
          <button type="button" data-testid="account-button"
            className="btn min-h-8 max-w-full px-3 text-sm text-ink hover:bg-white/10"
            aria-expanded={account ? showMenu : undefined}
            onClick={account ? undefined : () => openDialog("signIn")}>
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
