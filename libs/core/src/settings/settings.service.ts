import { Inject, Injectable, Optional, signal } from '@angular/core';
import { Observable, Subject } from 'rxjs';
import { DYAD_SETTINGS_STORE, ISettingsStore } from '../adapters/platform-adapters';
import { InMemorySettingsStore } from '../adapters/in-memory-adapters';
import { DEFAULT_SETTINGS, DyadSettingKey, DyadSettingsMap } from './default-settings';

export interface SettingChangeEvent<K extends DyadSettingKey = DyadSettingKey> {
  key: K;
  value: DyadSettingsMap[K];
}

const LEGACY_KEYS_TO_DELETE = [
  'ignoreArtistSortPrefixes',
  'ignoreAlbumSortPrefixes',
  'ignoreGenreSortPrefixes',
] as const;

@Injectable({ providedIn: 'root' })
export class SettingsService {
  private readonly store: ISettingsStore;
  private readonly state = signal<DyadSettingsMap>({ ...DEFAULT_SETTINGS } as DyadSettingsMap);
  private readonly changedSubject = new Subject<SettingChangeEvent>();

  readonly settings = this.state.asReadonly();
  readonly changed$: Observable<SettingChangeEvent> = this.changedSubject.asObservable();

  constructor(@Optional() @Inject(DYAD_SETTINGS_STORE) store?: ISettingsStore) {
    this.store = store ?? new InMemorySettingsStore();
    this.loadAndMigrateSync();
  }

  async initializeAsync(): Promise<void> {
    await this.store.initializeAsync();
    this.loadAndMigrateSync();
  }

  private loadAndMigrateSync(): void {
    const raw: Record<string, unknown> = { ...this.store.getAll() };

    // Upstream legacy migrations (mirroring main/common/settings/settings-store.ts)
    if (!('downloadArtistImages' in raw) && typeof raw['showArtistImages'] === 'boolean') {
      raw['downloadArtistImages'] = raw['showArtistImages'];
      this.store.set('downloadArtistImages', raw['downloadArtistImages']);
    }

    if ('artistSortPrefixes' in raw) {
      if (!('sortPrefixes' in raw)) {
        raw['sortPrefixes'] = raw['artistSortPrefixes'];
        this.store.set('sortPrefixes', raw['sortPrefixes']);
      }
      delete raw['artistSortPrefixes'];
      this.store.delete?.('artistSortPrefixes');
    }

    if (!('showAlbumOnNowPlayingPage' in raw) && typeof raw['showAlbum'] === 'boolean') {
      raw['showAlbumOnNowPlayingPage'] = raw['showAlbum'];
      this.store.set('showAlbumOnNowPlayingPage', raw['showAlbum']);
    }

    for (const legacyKey of LEGACY_KEYS_TO_DELETE) {
      if (legacyKey in raw) {
        delete raw[legacyKey];
        this.store.delete?.(legacyKey);
      }
    }

    // Normalize playbackControlsShuffle if stored as 0/1 from older builds
    if (typeof raw['playbackControlsShuffle'] === 'number') {
      raw['playbackControlsShuffle'] = raw['playbackControlsShuffle'] === 1;
      this.store.set('playbackControlsShuffle', raw['playbackControlsShuffle']);
    }

    const merged: Record<string, unknown> = {};
    for (const [key, defaultValue] of Object.entries(DEFAULT_SETTINGS)) {
      if (key in raw && raw[key] !== undefined) {
        merged[key] = raw[key];
      } else {
        merged[key] = defaultValue;
        this.store.set(key, defaultValue);
      }
    }

    this.state.set(merged as DyadSettingsMap);
  }

  get<K extends DyadSettingKey>(key: K): DyadSettingsMap[K] {
    return this.state()[key];
  }

  set<K extends DyadSettingKey>(key: K, value: DyadSettingsMap[K]): void {
    const current = this.state();
    if (current[key] === value) {
      return;
    }
    this.store.set(key, value);
    this.state.set({ ...current, [key]: value });
    this.changedSubject.next({ key, value });
  }

  getAll(): DyadSettingsMap {
    return { ...this.state() };
  }

  resetToDefaults(): void {
    const defaults = { ...DEFAULT_SETTINGS } as DyadSettingsMap;
    for (const [key, val] of Object.entries(defaults)) {
      this.store.set(key, val);
    }
    this.state.set(defaults);
  }

  /**
   * Returns '' (AlbumKey), '2' (AlbumKey2 - title only), or '3' (AlbumKey3 - folder).
   */
  get albumKeyIndex(): '' | '2' | '3' {
    if (this.get('albumsDefinedByFolders')) return '3';
    if (this.get('albumsDefinedByTitle')) return '2';
    return '';
  }

  get defaultLanguage(): string {
    return 'en';
  }
}
