import { createSlice } from "@reduxjs/toolkit"
import { readAccount } from "../api/loginTokens"

const initialState = {
  // { email, displayName, canEdit, twoFactorEnabled, recoveryCodesLeft }, or null when signed
  // out. canEdit is false until 2FA is on.
  account: readAccount(),

  // Which account window is open: "signIn", "createAccount", "account", "twoFactor",
  // "recoveryCodes", or null.
  dialog: null,

  // The login ran out during something that needed it; the sign-in window says so.
  loginEnded: false,

  // The window was opened by a click on Edit or Create New Event; it says so.
  neededToEdit: false,
}

export const stateSliceAccount = createSlice({
  name: "accountState",
  initialState,
  reducers: {
    setAccount: (state, action) => {
      state.account = action.payload
      if (action.payload) state.loginEnded = false
    },
    openDialog: (state, action) => {
      state.dialog = action.payload
    },
    closeDialog: (state) => {
      state.dialog = null
      state.loginEnded = false
      state.neededToEdit = false
    },
    // Asked to edit without being able to: open the missing step, signing in or 2FA.
    prepareToEdit: (state) => {
      state.dialog = state.account ? "twoFactor" : "signIn"
      state.neededToEdit = true
    },
    // Opens over whatever is on screen, so an unfinished edit stays as it is.
    loginHasEnded: (state) => {
      state.account = null
      state.dialog = "signIn"
      state.loginEnded = true
    },
  }
})

export const accountStateActions = stateSliceAccount.actions
