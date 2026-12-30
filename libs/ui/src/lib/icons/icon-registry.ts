export type DpIconFontSet = 'las' | 'lar' | 'lab' | 'fas' | 'far' | 'fab' | 'symbol';

export interface DpIconDefinition {
  /** Direct Unicode glyph codepoint rendered inside a MasonKit <span> (NO ::before). */
  readonly glyph: string;
  /** Font set key matching bundled TTF files in apps/desktop/src/fonts/. */
  readonly fontSet: DpIconFontSet;
  /** Windows/DirectWrite + NativeScript CSS font-family name. */
  readonly fontFamily: string;
  /** CSS font-weight required by the font face. */
  readonly fontWeight: number;
  /** Plain Unicode fallback symbol for headless/test environments without icon fonts. */
  readonly fallback: string;
}

export const DP_ICON_FONT_FAMILIES: Readonly<Record<DpIconFontSet, { family: string; weight: number }>> = {
  las: { family: "'la-solid-900', 'Line Awesome Free'", weight: 900 },
  lar: { family: "'la-regular-400', 'Line Awesome Free'", weight: 400 },
  lab: { family: "'la-brands-400', 'Line Awesome Brands'", weight: 400 },
  fas: { family: "'fa-solid-900', 'Font Awesome 6 Free Solid', 'Font Awesome 6 Free'", weight: 900 },
  far: { family: "'fa-regular-400', 'Font Awesome 6 Free Regular', 'Font Awesome 6 Free'", weight: 400 },
  fab: { family: "'fa-brands-400', 'Font Awesome 6 Brands Regular', 'Font Awesome 6 Brands'", weight: 400 },
  symbol: { family: "'Open Sans', 'Segoe UI Symbol', sans-serif", weight: 400 },
};

function def(glyph: string, fontSet: DpIconFontSet, fallback: string): DpIconDefinition {
  const font = DP_ICON_FONT_FAMILIES[fontSet];
  return {
    glyph,
    fontSet,
    fontFamily: font.family,
    fontWeight: font.weight,
    fallback,
  };
}

/**
 * Complete Dyad icon registry mapping every Line Awesome / Font Awesome icon
 * used across upstream Dyad (plus window/player controls) to direct Unicode glyphs.
 * Never relies on CSS `::before` pseudo-elements (unsupported in MasonKit Windows).
 */
export const DP_ICON_REGISTRY: Readonly<Record<string, DpIconDefinition>> = {
  // Font Awesome Solid / Regular (Rating, Love & crisp horizontal Folders)
  'far fa-folder': def('\uf07b', 'far', '📁'),
  'fas fa-folder': def('\uf07b', 'fas', '📁'),
  'far fa-folder-open': def('\uf07c', 'far', '📂'),
  'fas fa-folder-open': def('\uf07c', 'fas', '📂'),
  'far fa-heart': def('\uf004', 'far', '♡'),
  'fas fa-heart': def('\uf004', 'fas', '♥'),
  'fas fa-heart-crack': def('\uf7a9', 'fas', '💔'),
  'far fa-star': def('\uf005', 'far', '☆'),
  'fas fa-star': def('\uf005', 'fas', '★'),
  'fas fa-star-half-alt': def('\uf5c0', 'fas', '⯪'),

  // Line Awesome Brands
  'lab la-github': def('\uf09b', 'lab', '⌂'),
  'lab la-mastodon': def('\uf4f6', 'lab', 'M'),

  // Line Awesome Regular (use FA Regular for horizontal folder outline; LA 1.3 folder is a vertical rectangle that resembles a tofu box at 14-16px)
  'lar la-folder': def('\uf07b', 'far', '📁'),
  'lar la-heart': def('\uf004', 'lar', '♡'),

  // Line Awesome Solid (every icon scanned from upstream Dyad templates)
  'las la-angle-down': def('\uf107', 'las', '▾'),
  'las la-angle-left': def('\uf104', 'las', '‹'),
  'las la-angle-right': def('\uf105', 'las', '›'),
  'las la-angle-up': def('\uf106', 'las', '▴'),
  'las la-arrow-left': def('\uf060', 'las', '←'),
  'las la-arrow-right': def('\uf061', 'las', '→'),
  'las la-bars': def('\uf0c9', 'las', '☰'),
  'las la-certificate': def('\uf0a3', 'las', '✳'),
  'las la-chart-pie': def('\uf200', 'las', '◔'),
  'las la-check': def('\uf00c', 'las', '✓'),
  'las la-clock': def('\uf017', 'las', '◷'),
  'las la-cloud': def('\uf0c2', 'las', '☁'),
  'las la-cog': def('\uf013', 'las', '⚙'),
  'las la-cogs': def('\uf085', 'las', '⚙'),
  'las la-columns': def('\uf0db', 'las', '▥'),
  'las la-compact-disc': def('\uf51f', 'las', '◉'),
  'las la-compress-arrows-alt': def('\uf78c', 'las', '⤡'),
  'las la-copy': def('\uf0c5', 'las', '⧉'),
  'las la-crosshairs': def('\uf05b', 'las', '⌖'),
  'las la-database': def('\uf1c0', 'las', '⛁'),
  'las la-download': def('\uf019', 'las', '⬇'),
  'las la-eraser': def('\uf12d', 'las', '⌫'),
  'las la-exclamation': def('\uf12a', 'las', '!'),
  'las la-exclamation-triangle': def('\uf071', 'las', '⚠'),
  'las la-expand-arrows-alt': def('\uf31e', 'las', '⤢'),
  'las la-file-alt': def('\uf15c', 'las', '📄'),
  'las la-folder': def('\uf07b', 'far', '📁'),
  'las la-folder-open': def('\uf07c', 'far', '📂'),
  'las la-frown': def('\uf119', 'las', '☹'),
  'las la-globe': def('\uf0ac', 'las', '🌐'),
  'las la-guitar': def('\uf7a6', 'las', '🎸'),
  'las la-headphones': def('\uf025', 'las', '🎧'),
  'las la-heart': def('\uf004', 'las', '♥'),
  'las la-history': def('\uf1da', 'las', '↺'),
  'las la-info': def('\uf129', 'las', 'i'),
  'las la-info-circle': def('\uf05a', 'las', 'ⓘ'),
  'las la-keyboard': def('\uf11c', 'las', '⌨'),
  'las la-list': def('\uf03a', 'las', '≡'),
  'las la-list-ul': def('\uf0ca', 'las', '≡'),
  'las la-microphone': def('\uf130', 'las', '🎤'),
  'las la-music': def('\uf001', 'las', '♫'),
  'las la-palette': def('\uf53f', 'las', '🎨'),
  'las la-pause': def('\uf04c', 'las', '❚❚'),
  'las la-pen': def('\uf304', 'las', '✎'),
  'las la-play': def('\uf04b', 'las', '▶'),
  'las la-plus': def('\uf067', 'las', '+'),
  'las la-puzzle-piece': def('\uf12e', 'las', '🧩'),
  'las la-question': def('\uf128', 'las', '?'),
  'las la-random': def('\uf074', 'las', '🔀'),
  'las la-redo-alt': def('\uf2f9', 'las', '↻'),
  'las la-save': def('\uf0c7', 'las', '💾'),
  'las la-search': def('\uf002', 'las', '🔍'),
  'las la-search-plus': def('\uf00e', 'las', '🔎'),
  'las la-sliders-h': def('\uf1de', 'las', '🎚'),
  'las la-sort': def('\uf0dc', 'las', '⇅'),
  'las la-step-backward': def('\uf048', 'las', '⏮'),
  'las la-step-forward': def('\uf051', 'las', '⏭'),
  'las la-stop': def('\uf04d', 'las', '■'),
  'las la-sync': def('\uf021', 'las', '↻'),
  'las la-sync-alt': def('\uf2f1', 'las', '↻'),
  'las la-tasks': def('\uf0ae', 'las', '☑'),
  'las la-times': def('\uf00d', 'las', '✕'),
  'las la-trash': def('\uf1f8', 'las', '🗑'),
  'las la-tv': def('\uf26c', 'las', '📺'),
  'las la-user': def('\uf007', 'las', '👤'),
  'las la-volume-down': def('\uf027', 'las', '🔉'),
  'las la-volume-mute': def('\uf6a9', 'las', '🔇'),
  'las la-volume-off': def('\uf026', 'las', '🔈'),
  'las la-volume-up': def('\uf028', 'las', '🔊'),
  'las la-window-minimize': def('\uf2d1', 'las', '—'),
  'las la-window-maximize': def('\uf2d0', 'las', '□'),
  'las la-window-restore': def('\uf2d2', 'las', '❐'),
  'las la-ellipsis-h': def('\uf141', 'las', '⋯'),
  'las la-ellipsis-v': def('\uf142', 'las', '⋮'),
  'las la-external-link-alt': def('\uf35d', 'las', '↗'),
  'las la-image': def('\uf03e', 'las', '🖼'),
  'las la-lock': def('\uf023', 'las', '🔒'),
  'las la-unlock': def('\uf09c', 'las', '🔓'),
  'las la-thumbtack': def('\uf08d', 'las', '📌'),

  // Window control symbols (crisp direct Unicode glyphs)
  'window-minimize': def('\u2500', 'symbol', '─'),
  'window-maximize': def('\u25a1', 'symbol', '□'),
  'window-restore': def('\u2750', 'symbol', '❐'),
  'window-close': def('\u2715', 'symbol', '✕'),
};

const SHORT_NAME_ALIASES: Readonly<Record<string, string>> = {
  // Rating & Love semantic aliases
  'star': 'fas fa-star',
  'star-full': 'fas fa-star',
  'star-half': 'fas fa-star-half-alt',
  'star-half-alt': 'fas fa-star-half-alt',
  'star-empty': 'far fa-star',
  'star-outline': 'far fa-star',
  'heart': 'fas fa-heart',
  'heart-full': 'fas fa-heart',
  'heart-empty': 'far fa-heart',
  'heart-outline': 'far fa-heart',
  'heart-crack': 'fas fa-heart-crack',

  // Brands
  'github': 'lab la-github',
  'mastodon': 'lab la-mastodon',

  // Folder outline
  'folder-outline': 'lar la-folder',

  // Common semantic aliases
  'shuffle': 'las la-random',
  'repeat': 'las la-redo-alt',
  'previous': 'las la-step-backward',
  'next': 'las la-step-forward',
  'close': 'las la-times',
  'menu': 'las la-bars',
  'settings': 'las la-cog',
  'equalizer': 'las la-sliders-h',
  'queue': 'las la-list',
  'album': 'las la-compact-disc',
  'artist': 'las la-user',
  'genre': 'las la-guitar',
  'track': 'las la-music',
  'playlist': 'las la-list-ul',
  'minimize': 'window-minimize',
  'maximize': 'window-maximize',
  'restore': 'window-restore',
  'edit': 'las la-pen',
  'delete': 'las la-trash',
  'add': 'las la-plus',
  'refresh': 'las la-sync-alt',
  'back': 'las la-arrow-left',
  'forward': 'las la-arrow-right',
  'chevron-down': 'las la-angle-down',
  'chevron-up': 'las la-angle-up',
  'chevron-left': 'las la-angle-left',
  'chevron-right': 'las la-angle-right',
  'cover-player': 'las la-compress-arrows-alt',
  'full-player': 'las la-expand-arrows-alt',
};

const UNKNOWN_ICON: DpIconDefinition = def('\u25a1', 'symbol', '□');

/**
 * Resolves either a short semantic name (e.g. `'play'`, `'heart-crack'`),
 * a Line Awesome / Font Awesome icon token (e.g. `'la-play'`, `'fa-star'`),
 * or a full upstream CSS class list (e.g. `'las la-play'`, `'fas fa-star-half-alt accent-color'`)
 * to its direct Unicode glyph + font-family definition.
 */
export function resolveDpIcon(name: string | null | undefined): DpIconDefinition {
  if (!name) {
    return UNKNOWN_ICON;
  }

  const trimmed = name.trim();
  if (!trimmed) {
    return UNKNOWN_ICON;
  }

  // 1. Exact registry match
  if (DP_ICON_REGISTRY[trimmed]) {
    return DP_ICON_REGISTRY[trimmed];
  }

  // 2. Short alias match
  const lower = trimmed.toLowerCase();
  if (SHORT_NAME_ALIASES[lower]) {
    return DP_ICON_REGISTRY[SHORT_NAME_ALIASES[lower]] ?? UNKNOWN_ICON;
  }

  // 3. Parse multi-class strings such as "las la-play secondary-text"
  const tokens = lower.split(/\s+/).filter(Boolean);
  const stylePrefix = tokens.find((t) =>
    t === 'las' || t === 'lar' || t === 'lab' || t === 'fas' || t === 'far' || t === 'fab',
  );
  const iconToken = tokens.find((t) => t.startsWith('la-') || t.startsWith('fa-'));

  if (stylePrefix && iconToken) {
    const combined = `${stylePrefix} ${iconToken}`;
    if (DP_ICON_REGISTRY[combined]) {
      return DP_ICON_REGISTRY[combined];
    }
  }

  if (iconToken) {
    const stripped = iconToken.replace(/^(la|fa)-/, '');
    const candidates = [
      `las la-${stripped}`,
      `lar la-${stripped}`,
      `lab la-${stripped}`,
      `fas fa-${stripped}`,
      `far fa-${stripped}`,
      SHORT_NAME_ALIASES[stripped],
    ];
    for (const candidate of candidates) {
      if (candidate && DP_ICON_REGISTRY[candidate]) {
        return DP_ICON_REGISTRY[candidate];
      }
    }
  }

  // 4. Bare Line Awesome solid name (e.g. "volume-up" -> "las la-volume-up")
  const bareLa = `las la-${lower}`;
  if (DP_ICON_REGISTRY[bareLa]) {
    return DP_ICON_REGISTRY[bareLa];
  }

  const bareFa = `fas fa-${lower}`;
  if (DP_ICON_REGISTRY[bareFa]) {
    return DP_ICON_REGISTRY[bareFa];
  }

  return UNKNOWN_ICON;
}

export function getRegisteredDpIconNames(): string[] {
  return Object.keys(DP_ICON_REGISTRY);
}
