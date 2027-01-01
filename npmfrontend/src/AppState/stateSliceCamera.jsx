import { createSlice } from "@reduxjs/toolkit"

const initialState = {
  // Where the camera was last asked to go (CameraCentering), or null: { lat, long }. Each request
  // is a new object, so asking for the same place again works.
  center: null,
}

export const stateSliceCamera = createSlice({
  name: "cameraState",
  initialState,
  reducers: {
    // Payload: anything with { lat, long }.
    centerOn: (state, action) => ({ ...state, center: { lat: action.payload.lat, long: action.payload.long } }),
  }
})

export const cameraStateActions = stateSliceCamera.actions
