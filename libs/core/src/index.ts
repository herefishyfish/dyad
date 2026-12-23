// Backwards-compatible starter exports (used by apps/desktop, apps/mobile, libs/ui)
export * from './models/track.model';
export * from './theme/dyad-theme';

// Domain models & constants
export * from './models/domain.models';
export * from './models/constants';

// Platform adapters, Angular DI tokens, and in-memory test doubles
export * from './adapters/platform-adapters';
export * from './adapters/in-memory-adapters';

// Settings (124+ keys & reactive SettingsService)
export * from './settings/default-settings';
export * from './settings/settings.service';

// Data layer (14 SQLite migrations, DatabaseMigrator, 9 Repositories)
export * from './data/migrations';
export * from './data/database-migrator';
export * from './data/repositories';

// Themes (12 built-in themes, pure TS color math, ThemeTokenService / AppearanceService)
export * from './themes/color-math';
export * from './themes/built-in-themes';
export * from './themes/theme-token.service';

// Internationalization (6 clean MIT-authored locales + TranslatorService)
export * from './i18n/bundled-locales';
export * from './i18n/translator.service';

// Pure utilities
export * from './utils/artist-splitter';
export * from './utils/sort-helper';
export * from './utils/replay-gain';
export * from './utils/format-helper';
export * from './utils/search-helper';
export * from './utils/sha256';
export * from './utils/md5';

// Core domain services
export * from './services/playback.service';
export * from './services/equalizer.service';
export * from './services/collection-indexer.service';
export * from './services/playlist.service';
export * from './services/lyrics.service';
export * from './services/online.services';
export * from './services/app-support.services';
export * from './services/dopamine-importer.service';
export * from './services/remote-library.service';
