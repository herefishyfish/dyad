/**
 * Unified Dyad Design System Tokens (Desktop WinUI+MasonKit, Mobile Android/iOS, Web Angular).
 *
 * All numeric dimensions are expressed in DIPs (identical to CSS px at 1x).
 * Use `buildDyadDimensionCssTokens('dip')` for NativeScript/MasonKit and
 * `buildDyadDimensionCssTokens('px')` for Web browser stylesheets.
 */

export type DyadCssUnit = 'dip' | 'px';

/** 4px base spacing rhythm (with 2px micro step and 6px/10px compact steps). */
export const DYAD_SPACE = {
  0: 0,
  0.5: 2,
  1: 4,
  1.5: 6,
  2: 8,
  2.5: 10,
  3: 12,
  4: 16,
  5: 20,
  6: 24,
  8: 32,
  10: 40,
} as const;

export type DyadSpaceKey = keyof typeof DYAD_SPACE;

/** Consistent corner radii across controls, artwork, cards, modals, and sheets. */
export const DYAD_RADIUS = {
  none: 0,
  xs: 4,
  sm: 6,
  md: 8,
  lg: 12,
  xl: 16,
  '2xl': 20,
  pill: 999,
} as const;

export type DyadRadiusKey = keyof typeof DYAD_RADIUS;

export interface DyadTypeStyle {
  readonly size: number;
  readonly lineHeight: number;
  readonly weight: 400 | 500 | 600 | 700;
  readonly letterSpacing: number;
}

/** Shared typographic hierarchy across desktop, mobile, and web. */
export const DYAD_TYPOGRAPHY = {
  fontFamily: "'Open Sans', system-ui, -apple-system, sans-serif",
  monoFontFamily: "'JetBrains Mono', 'Cascadia Mono', 'Consolas', monospace",
  weights: {
    regular: 400,
    medium: 500,
    semibold: 600,
    bold: 700,
  },
  scale: {
    overline: { size: 10, lineHeight: 1.3, weight: 700, letterSpacing: 0.08 },
    caption: { size: 11, lineHeight: 1.35, weight: 500, letterSpacing: 0.02 },
    bodySm: { size: 12, lineHeight: 1.4, weight: 400, letterSpacing: 0 },
    body: { size: 13, lineHeight: 1.45, weight: 400, letterSpacing: 0 },
    bodyMd: { size: 14, lineHeight: 1.45, weight: 500, letterSpacing: 0 },
    titleSm: { size: 16, lineHeight: 1.3, weight: 600, letterSpacing: -0.01 },
    titleMd: { size: 18, lineHeight: 1.25, weight: 700, letterSpacing: -0.015 },
    titleLg: { size: 22, lineHeight: 1.2, weight: 700, letterSpacing: -0.02 },
    display: { size: 28, lineHeight: 1.15, weight: 700, letterSpacing: -0.025 },
  } as const satisfies Record<string, DyadTypeStyle>,
} as const;

/** Shared structural geometry & elevation z-index layers. */
export const DYAD_LAYOUT = {
  titleBarHeight: 46,
  playbackBarHeight: 84,
  totalsBarHeight: 26,
  mobileTopBarHeight: 56,
  mobileBottomNavHeight: 60,
  mobileTouchTargetMin: 44,
  drawerWidth: 340,
  hairlineWidth: 1,
  zIndex: {
    base: 0,
    sticky: 100,
    dropdown: 1000,
    semanticZoom: 1500,
    drawer: 1800,
    modal: 2000,
    contextMenu: 2500,
    toast: 3000,
  },
} as const;

/** Semantic feedback colors shared across dark and light modes. */
export const DYAD_STATUS_COLORS = {
  danger: '#e5484d',
  warning: '#e59322',
  success: '#22a568',
  info: '#6366f1',
} as const;

export interface DyadSurfaceTokenInput {
  readonly mainBackground: string;
  readonly sidePaneBackground: string;
  readonly headerBackground: string;
  readonly albumCoverBackground: string;
  readonly dialogBackground: string;
  readonly primaryText: string;
  readonly secondaryText: string;
  readonly hoveredItemBackground: string;
  readonly selectedItemBackground: string;
  readonly accentRgbCsv: string;
  readonly baseRgbCsv: string;
  readonly accentHoverHex: string;
  readonly accentPressedHex: string;
  readonly isLight: boolean;
}

/**
 * Derives the 24 flat `--dp-*` semantic surface, hairline border, text,
 * interactive fill, and status CSS custom properties from any active Dyad theme.
 * Zero forward references — safe for MasonKit Windows, Mobile, and Web.
 */
export function buildDyadSurfaceTokens(input: DyadSurfaceTokenInput): Record<string, string> {
  const { isLight, accentRgbCsv, baseRgbCsv } = input;
  return {
    '--dp-surface-0': input.mainBackground,
    '--dp-surface-1': input.sidePaneBackground,
    '--dp-surface-2': input.headerBackground,
    '--dp-surface-3': input.albumCoverBackground,
    '--dp-surface-overlay': input.dialogBackground,
    '--dp-scrim': isLight ? 'rgba(16, 18, 24, 0.40)' : 'rgba(8, 10, 15, 0.62)',
    '--dp-scrim-strong': isLight ? 'rgba(16, 18, 24, 0.56)' : 'rgba(8, 10, 15, 0.78)',
    '--dp-border-subtle': isLight ? 'rgba(16, 18, 24, 0.07)' : 'rgba(255, 255, 255, 0.06)',
    '--dp-border-default': isLight ? 'rgba(16, 18, 24, 0.12)' : 'rgba(255, 255, 255, 0.10)',
    '--dp-border-strong': isLight ? 'rgba(16, 18, 24, 0.20)' : 'rgba(255, 255, 255, 0.16)',
    '--dp-border-accent': `rgba(${accentRgbCsv}, 0.45)`,
    '--dp-text-primary': input.primaryText,
    '--dp-text-secondary': input.secondaryText,
    '--dp-text-muted': isLight ? `rgba(${baseRgbCsv}, 0.50)` : `rgba(${baseRgbCsv}, 0.52)`,
    '--dp-hover-bg': input.hoveredItemBackground,
    '--dp-active-bg': input.selectedItemBackground,
    '--dp-pressed-bg': isLight ? 'rgba(16, 18, 24, 0.12)' : 'rgba(255, 255, 255, 0.14)',
    '--dp-accent-soft': `rgba(${accentRgbCsv}, 0.16)`,
    '--dp-accent-subtle': `rgba(${accentRgbCsv}, 0.10)`,
    '--dp-accent-hover': input.accentHoverHex,
    '--dp-accent-pressed': input.accentPressedHex,
    '--dp-danger': DYAD_STATUS_COLORS.danger,
    '--dp-warning': DYAD_STATUS_COLORS.warning,
    '--dp-success': DYAD_STATUS_COLORS.success,
  };
}

function fmtDim(value: number, unit: DyadCssUnit): string {
  if (value === 0) return '0';
  return unit === 'px' ? `${value}px` : String(value);
}

/**
 * Emits flat spacing, radius, typography size, and border-width CSS variables.
 * Use `'dip'` for NativeScript/MasonKit views and `'px'` for Web DOM.
 */
export function buildDyadDimensionCssTokens(unit: DyadCssUnit = 'dip'): Record<string, string> {
  return {
    '--dp-space-0-5': fmtDim(DYAD_SPACE[0.5], unit),
    '--dp-space-1': fmtDim(DYAD_SPACE[1], unit),
    '--dp-space-1-5': fmtDim(DYAD_SPACE[1.5], unit),
    '--dp-space-2': fmtDim(DYAD_SPACE[2], unit),
    '--dp-space-2-5': fmtDim(DYAD_SPACE[2.5], unit),
    '--dp-space-3': fmtDim(DYAD_SPACE[3], unit),
    '--dp-space-4': fmtDim(DYAD_SPACE[4], unit),
    '--dp-space-5': fmtDim(DYAD_SPACE[5], unit),
    '--dp-space-6': fmtDim(DYAD_SPACE[6], unit),
    '--dp-space-8': fmtDim(DYAD_SPACE[8], unit),
    '--dp-radius-xs': fmtDim(DYAD_RADIUS.xs, unit),
    '--dp-radius-sm': fmtDim(DYAD_RADIUS.sm, unit),
    '--dp-radius-md': fmtDim(DYAD_RADIUS.md, unit),
    '--dp-radius-lg': fmtDim(DYAD_RADIUS.lg, unit),
    '--dp-radius-xl': fmtDim(DYAD_RADIUS.xl, unit),
    '--dp-radius-pill': fmtDim(DYAD_RADIUS.pill, unit),
    '--dp-text-overline': fmtDim(DYAD_TYPOGRAPHY.scale.overline.size, unit),
    '--dp-text-caption': fmtDim(DYAD_TYPOGRAPHY.scale.caption.size, unit),
    '--dp-text-body-sm': fmtDim(DYAD_TYPOGRAPHY.scale.bodySm.size, unit),
    '--dp-text-body': fmtDim(DYAD_TYPOGRAPHY.scale.body.size, unit),
    '--dp-text-body-md': fmtDim(DYAD_TYPOGRAPHY.scale.bodyMd.size, unit),
    '--dp-text-title-sm': fmtDim(DYAD_TYPOGRAPHY.scale.titleSm.size, unit),
    '--dp-text-title-md': fmtDim(DYAD_TYPOGRAPHY.scale.titleMd.size, unit),
    '--dp-text-title-lg': fmtDim(DYAD_TYPOGRAPHY.scale.titleLg.size, unit),
    '--dp-text-display': fmtDim(DYAD_TYPOGRAPHY.scale.display.size, unit),
    '--dp-border-width': fmtDim(DYAD_LAYOUT.hairlineWidth, unit),
  };
}
