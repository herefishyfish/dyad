import { Inject, Injectable, Optional, signal } from '@angular/core';
import { Observable, Subject } from 'rxjs';
import {
  DYAD_FILE_SYSTEM,
  DYAD_LOGGER,
  DYAD_SYSTEM_INTEGRATION,
  IFileSystem,
  ILogger,
  ISystemIntegration,
} from '../adapters/platform-adapters';
import { MemoryLogger } from '../adapters/in-memory-adapters';
import { BUNDLED_LANGUAGES } from '../models/constants';
import { LanguageInfo } from '../models/domain.models';
import { SettingsService } from '../settings/settings.service';
import { BUNDLED_TRANSLATIONS } from './bundled-locales';

@Injectable({ providedIn: 'root' })
export class TranslatorService {
  private readonly logger: ILogger;
  private readonly customOverrides = new Map<string, Record<string, string>>();
  private readonly languagesSignal = signal<LanguageInfo[]>([...BUNDLED_LANGUAGES]);
  private readonly currentLanguageSignal = signal<LanguageInfo>(
    BUNDLED_LANGUAGES.find((l) => l.code === 'en') ?? BUNDLED_LANGUAGES[0]
  );
  private readonly languageChangedSubject = new Subject<LanguageInfo>();

  readonly languages = this.languagesSignal.asReadonly();
  readonly currentLanguage = this.currentLanguageSignal.asReadonly();
  readonly languageChanged$: Observable<LanguageInfo> = this.languageChangedSubject.asObservable();

  constructor(
    private readonly settings: SettingsService,
    @Optional() @Inject(DYAD_FILE_SYSTEM) private readonly fs?: IFileSystem,
    @Optional() @Inject(DYAD_SYSTEM_INTEGRATION) private readonly system?: ISystemIntegration,
    @Optional() @Inject(DYAD_LOGGER) logger?: ILogger
  ) {
    this.logger = logger ?? new MemoryLogger();
    this.refreshLanguages();
    this.applyLanguage(this.settings.get('language'));
  }

  get customTranslationsDirectoryPath(): string {
    if (!this.fs || !this.system) return '';
    return this.fs.combinePath([this.system.getApplicationDataDirectory(), 'CustomTranslations']);
  }

  refreshLanguages(): void {
    this.customOverrides.clear();
    const list: LanguageInfo[] = [...BUNDLED_LANGUAGES];

    if (this.fs && this.system) {
      const dir = this.customTranslationsDirectoryPath;
      try {
        if (this.fs.exists(dir)) {
          const files = this.fs.getFilesInDirectory(dir);
          for (const file of files) {
            if (!file.toLowerCase().endsWith('.json')) continue;
            const code = this.fs.getFileNameWithoutExtension(file);
            try {
              const parsed = JSON.parse(this.fs.readText(file)) as Record<string, string>;
              this.customOverrides.set(code, parsed);
              if (!list.some((l) => l.code === code)) {
                list.push({
                  code,
                  englishName: parsed['language-name-english'] ?? code,
                  localizedName: parsed['language-name-localized'] ?? code,
                  showEnglishName: true,
                });
              }
            } catch (err) {
              this.logger.warn(`Failed parsing custom translation ${file}`, 'TranslatorService', 'refreshLanguages');
            }
          }
        }
      } catch (err) {
        this.logger.error(err, 'Failed loading custom translations', 'TranslatorService', 'refreshLanguages');
      }
    }

    this.languagesSignal.set(list);
  }

  applyLanguage(code?: string): void {
    const targetCode = code ?? this.settings.get('language') ?? 'en';
    const found =
      this.languagesSignal().find((l) => l.code === targetCode) ??
      this.languagesSignal().find((l) => l.code === 'en') ??
      this.languagesSignal()[0];
    this.currentLanguageSignal.set(found);
    if (this.settings.get('language') !== found.code) {
      this.settings.set('language', found.code);
    }
    this.languageChangedSubject.next(found);
  }

  get(key: string, params?: Record<string, string | number>): string {
    const code = this.currentLanguageSignal().code;
    const custom = this.customOverrides.get(code)?.[key];
    const bundled = BUNDLED_TRANSLATIONS[code]?.[key];
    const englishFallback = BUNDLED_TRANSLATIONS['en']?.[key];
    const template = custom ?? bundled ?? englishFallback ?? key;
    if (!params) return template;
    return template.replace(/\{\{\s*([^}\s]+)\s*\}\}/g, (_match, paramKey: string) => {
      const value = params[paramKey];
      return value !== undefined ? String(value) : `{{${paramKey}}}`;
    });
  }

  async getAsync(key: string, params?: Record<string, string | number>): Promise<string> {
    return this.get(key, params);
  }
}
