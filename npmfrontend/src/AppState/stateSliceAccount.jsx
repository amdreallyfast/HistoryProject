import { createSlice } from "@reduxjs/toolkit"

const initialState = {
  // { email, displayName, twoFactorEnabled, recoveryCodesLeft }, or null when signed out.
  account: null,

  // Which account window is open: "signIn", "createAccount", "account", "twoFactor",
  // "recoveryCodes", or null.
  dialog: null,

  // The login ran out during something that needed it; the sign-in window says so.
  loginEnded: false,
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
