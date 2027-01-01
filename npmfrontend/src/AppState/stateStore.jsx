import { configureStore } from "@reduxjs/toolkit";
import { stateSliceEvent } from "./stateSliceEvent";
import { stateSliceEditEvent } from "./stateSliceEditEvent";
import { stateSliceMouseInfo } from "./stateSliceMouseInfo";
import { stateSliceSelectedEvent } from "./stateSliceSelectedEvent";
import { stateSliceCamera } from "./stateSliceCamera";
import { stateSliceLinks } from "./stateSliceLinks";
import { stateSliceAccount } from "./stateSliceAccount";

export const stateStore = configureStore({
  reducer: {
    eventReducer: stateSliceEvent.reducer,
    editEventReducer: stateSliceEditEvent.reducer,
    mouseInfoReducer: stateSliceMouseInfo.reducer,
    selectedEventReducer: stateSliceSelectedEvent.reducer,
    accountReducer: stateSliceAccount.reducer,
    cameraReducer: stateSliceCamera.reducer,
    linkReducer: stateSliceLinks.reducer
  }
})
