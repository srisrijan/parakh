import { useSyncExternalStore } from "react";
import type { AnswerSyncQueue, AnswerQueueState } from "@parakh/core";

/** Subscribes a component to an AnswerSyncQueue's reactive state. No DOM access — safe for any React host. */
export function useAnswerSyncQueue(queue: AnswerSyncQueue): AnswerQueueState {
  return useSyncExternalStore(
    (onStoreChange) => queue.subscribe(onStoreChange),
    () => queue.state,
    () => queue.state
  );
}
