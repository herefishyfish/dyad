import { ISettingsStore } from '@dyad/core';
import { getDyadNative, NativeFileSystem } from './native-bridge.types';

export class WindowsSettingsStoreAdapter implements ISettingsStore {
  private cache: Record<string, unknown> = {};
  private configFilePath = '';
  private initialized = false;
  private readonly fsOverride?: NativeFileSystem;

  constructor(fs?: NativeFileSystem) {
    this.fsOverride = fs;
  }

  private get fs(): NativeFileSystem {
    const native = this.fsOverride ?? getDyadNative()?.DyadFileSystem;
    if (!native) {
      throw new Error('DyadFileSystem is not available in the current runtime.');
    }
    return native;
  }

  private resolveConfigPath(): string {
    if (!this.configFilePath) {
      const userData = this.fs.GetUserDataDir();
      this.fs.EnsureDir(userData);
      this.configFilePath = this.fs.CombinePath([userData, 'config.json']);
    }
    return this.configFilePath;
  }

  async initializeAsync(): Promise<void> {
    const path = this.resolveConfigPath();
    try {
      const exists = await this.fs.ExistsAsync(path);
      if (exists) {
        const raw = await this.fs.ReadTextAsync(path);
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          this.cache = parsed as Record<string, unknown>;
        }
      }
    } catch {
      // Corrupt or unreadable config.json starts clean rather than crashing boot
      this.cache = {};
    }
    this.initialized = true;
  }

  get<T = unknown>(key: string): T | undefined {
    if (!this.initialized) {
      this.loadSyncIfNeeded();
    }
    return this.cache[key] as T | undefined;
  }

  set<T = unknown>(key: string, value: T): void {
    if (!this.initialized) {
      this.loadSyncIfNeeded();
    }
    this.cache[key] = value;
    this.persist();
  }

  delete(key: string): void {
    if (!this.initialized) {
      this.loadSyncIfNeeded();
    }
    if (key in this.cache) {
      delete this.cache[key];
      this.persist();
    }
  }

  getAll(): Record<string, unknown> {
    if (!this.initialized) {
      this.loadSyncIfNeeded();
    }
    return { ...this.cache };
  }

  private loadSyncIfNeeded(): void {
    this.initialized = true;
    try {
      const path = this.resolveConfigPath();
      if (this.fs.Exists(path)) {
        const parsed = JSON.parse(this.fs.ReadText(path));
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          this.cache = parsed as Record<string, unknown>;
        }
      }
    } catch {
      // Keep empty cache
    }
  }

  private persist(): void {
    try {
      const path = this.resolveConfigPath();
      const serialized = JSON.stringify(this.cache, null, 2);
      this.fs.WriteTextAtomic(path, serialized);
    } catch {
      // Non-fatal write error; in-memory state remains valid
    }
  }
}
