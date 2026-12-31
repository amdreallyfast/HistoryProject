import { useDispatch, useSelector } from "react-redux"
import { accountStateActions } from "../AppState/stateSliceAccount"

// Wraps a click that starts an edit: it goes ahead if the account may edit, and otherwise opens
// the step that is missing. The server checks again on submit; this only avoids typing an edit
// that can't be saved.
export function useEditGuard() {
  const canEdit = useSelector((state) => state.accountReducer.account?.canEdit ?? false)
  const reduxDispatch = useDispatch()
  return (startEdit) => () => {
    if (canEdit) startEdit()
    else reduxDispatch(accountStateActions.prepareToEdit())
  }
}
