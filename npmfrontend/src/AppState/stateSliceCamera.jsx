import { createSlice } from "@reduxjs/toolkit"

const initialState = {
  // The place on the globe the camera was last asked to look at, or null: { lat, long }. Not where
  // the camera is: only three.js knows that. CameraCentering moves it there. Each request is a new
  // object, so asking for the same place again works.
  requestedLocation: null,
}

export const stateSliceCamera = createSlice({
  name: "cameraState",
  initialState,
  reducers: {
    // Payload: anything with { lat, long }.
    centerOn: (state, action) => ({
      ...state,
      requestedLocation: { lat: action.payload.lat, long: action.payload.long },
    }),
  }
})

export const cameraStateActions = stateSliceCamera.actions
