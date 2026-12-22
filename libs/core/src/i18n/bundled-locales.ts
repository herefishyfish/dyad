// Clean MIT-authored Dyad locale bundles
import de from './locales/de.json';
import en from './locales/en.json';
import es from './locales/es.json';
import fr from './locales/fr.json';
import ja from './locales/ja.json';
import zhCN from './locales/zh-CN.json';

export const BUNDLED_TRANSLATIONS: Record<string, Record<string, string>> = {
  de,
  en,
  es,
  fr,
  ja,
  'zh-CN': zhCN,
};
