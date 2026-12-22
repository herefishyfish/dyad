import { ISettingsStore } from '@dyad/core';

const SETTINGS_KEY = 'dyad.settings.v1';

export class WebSettingsStoreAdapter implements ISettingsStore {
  private cache: Record<string, unknown> = {};
  private initialized = false;

  async initializeAsync(): Promise<void> {
    if (this.initialized) return;
    this.initialized = true;
    if (typeof localStorage === 'undefined') return;
    try {
      const raw = localStorage.getItem(SETTINGS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          this.cache = { ...(parsed as Record<string, unknown>) };
        }
      }
    } catch {
      this.cache = {};
    }
  }

  get<T = unknown>(key: string): T | undefined {
    if (!this.initialized) {
      void this.initializeAsync();
    }
    return this.cache[key] as T | undefined;
  }

  set<T = unknown>(key: string, value: T): void {
    this.cache[key] = value;
    this.persist();
  }

  delete(key: string): void {
    delete this.cache[key];
    this.persist();
  }

  getAll(): Record<string, unknown> {
    return { ...this.cache };
  }

  private persist(): void {
    if (typeof localStorage === 'undefined') return;
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(this.cache));
    } catch {
      // Ignore storage quota errors
    }
  }
}
