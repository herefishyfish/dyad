import { ApplicationSettings } from '@nativescript/core';
import { ISettingsStore } from '@dyad/core';

const SETTINGS_STORAGE_KEY = 'dyad.mobile.settings.v1';

export class MobileSettingsStoreAdapter implements ISettingsStore {
  private cache: Record<string, unknown> = {};
  private initialized = false;

  async initializeAsync(): Promise<void> {
    if (this.initialized) return;
    this.initialized = true;
    try {
      const raw = ApplicationSettings.getString(SETTINGS_STORAGE_KEY, '');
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
    try {
      ApplicationSettings.setString(SETTINGS_STORAGE_KEY, JSON.stringify(this.cache));
    } catch {
      // Ignore storage failures in non-native environments
    }
  }
}
