import type { KeyValueStore } from "@parakh/core";

/** localStorage-backed KeyValueStore for apps/web. A future mobile app supplies its own implementation of the same interface. */
export class LocalStorageKeyValueStore implements KeyValueStore {
  async get<T>(key: string): Promise<T | undefined> {
    const raw = window.localStorage.getItem(key);
    if (raw === null) return undefined;
    try {
      return JSON.parse(raw) as T;
    } catch {
      return undefined;
    }
  }

  async set<T>(key: string, value: T): Promise<void> {
    window.localStorage.setItem(key, JSON.stringify(value));
  }

  async delete(key: string): Promise<void> {
    window.localStorage.removeItem(key);
  }

  async keys(prefix?: string): Promise<string[]> {
    const keys: string[] = [];
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const key = window.localStorage.key(i);
      if (key && (!prefix || key.startsWith(prefix))) keys.push(key);
    }
    return keys;
  }
}
