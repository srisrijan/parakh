import type { KeyValueStore } from "./KeyValueStore";

/** In-memory KeyValueStore. Used in tests and as a fallback when no persistent store is injected. */
export class MemoryStore implements KeyValueStore {
  private data = new Map<string, unknown>();

  async get<T>(key: string): Promise<T | undefined> {
    return this.data.get(key) as T | undefined;
  }

  async set<T>(key: string, value: T): Promise<void> {
    this.data.set(key, value);
  }

  async delete(key: string): Promise<void> {
    this.data.delete(key);
  }

  async keys(prefix?: string): Promise<string[]> {
    const all = Array.from(this.data.keys());
    return prefix ? all.filter((k) => k.startsWith(prefix)) : all;
  }
}
