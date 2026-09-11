/**
 * Storage seam for anything the exam runner needs to persist locally
 * (answers, session state). apps/web supplies a localStorage-backed
 * implementation; a future mobile app supplies one backed by its own
 * on-device storage. Core never touches a browser global directly.
 */
export interface KeyValueStore {
  get<T>(key: string): Promise<T | undefined>;
  set<T>(key: string, value: T): Promise<void>;
  delete(key: string): Promise<void>;
  keys(prefix?: string): Promise<string[]>;
}
