import { useReducer } from "react";
import {
  hostSessionReducer,
  initialHostSessionState,
  liveSessionReducer,
  initialLiveSessionState,
  paperSessionReducer,
  initialPaperSessionState,
  type HostSessionEvent,
  type HostSessionState,
  type LiveSessionEvent,
  type LiveSessionState,
  type PaperSessionEvent,
  type PaperSessionState,
} from "@parakh/core";

export function useLiveSessionMachine(): [LiveSessionState, (event: LiveSessionEvent) => void] {
  return useReducer(liveSessionReducer, initialLiveSessionState);
}

export function usePaperSessionMachine(): [PaperSessionState, (event: PaperSessionEvent) => void] {
  return useReducer(paperSessionReducer, initialPaperSessionState);
}

export function useHostSessionMachine(): [HostSessionState, (event: HostSessionEvent) => void] {
  return useReducer(hostSessionReducer, initialHostSessionState);
}
