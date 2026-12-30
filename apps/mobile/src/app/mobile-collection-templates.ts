import {
  CollectionTemplateDefinition,
  Color,
  cvBadge,
  cvBox,
  cvCol,
  cvImage,
  cvRow,
  cvText,
  defineCollectionTemplate,
} from '@nativescript/core';

/**
 * Normalizes any CSS color (`transparent`, `rgba(...)`, `#RGB`, `#RRGGBB`, `#AARRGGBB`)
 * into a strict `#AARRGGBB` hex string accepted by both `parseWireColorToArgb` and
 * Android `android.graphics.Color.parseColor()`.
 */
export function toCollectionHexColor(value: string | null | undefined, fallback = '#00000000'): string {
  if (!value) return fallback;
  const trimmed = value.trim();
  if (!trimmed || trimmed.toLowerCase() === 'transparent') {
    return '#00000000';
  }
  if (/^#([0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/.test(trimmed)) {
    return trimmed;
  }
  try {
    const c = new Color(trimmed);
    const argb = (c.argb >>> 0).toString(16).padStart(8, '0');
    return `#${argb}`;
  } catch {
    return fallback;
  }
}

export interface MobileCollectionThemeColors {
  readonly surface2: string;
  readonly borderColor: string;
  readonly primaryText: string;
  readonly secondaryText: string;
  readonly mutedText: string;
  readonly accentColor: string;
  readonly accentSoft: string;
}

export interface AlbumGridCollectionItem extends Record<string, unknown> {
  readonly key: string;
  readonly title: string;
  readonly subtitle: string;
  readonly artworkSrc: string;
  readonly hasArtwork: boolean;
  readonly noArtwork: boolean;
  readonly fallbackColor: string;
}

export interface EntityRowCollectionItem extends Record<string, unknown> {
  readonly key: string;
  readonly title: string;
  readonly subtitle: string;
  readonly badgeText: string;
  readonly badgeColor: string;
  readonly artworkSrc?: string;
  readonly hasArtwork?: boolean;
  readonly noArtwork?: boolean;
}

export interface TrackRowCollectionItem extends Record<string, unknown> {
  readonly path: string;
  readonly title: string;
  readonly subtitle: string;
  readonly duration: string;
  readonly artworkSrc: string;
  readonly hasArtwork: boolean;
  readonly noArtwork: boolean;
  readonly fallbackColor: string;
  readonly rowBg: string;
  readonly titleColor: string;
  readonly isCurrent: boolean;
  readonly thumbGlyph: string;
}

export interface NumberedTrackRowCollectionItem extends Record<string, unknown> {
  readonly path: string;
  readonly title: string;
  readonly subtitle: string;
  readonly duration: string;
  readonly trackNum: string;
  readonly numColor: string;
  readonly rowBg: string;
  readonly titleColor: string;
  readonly isCurrent: boolean;
}

export interface SearchResultCollectionItem extends Record<string, unknown> {
  readonly _template: 'header' | 'artist' | 'album' | 'track';
  readonly kind: 'header' | 'artist' | 'album' | 'track';
  readonly indexInKind: number;
  readonly title: string;
  readonly subtitle?: string;
  readonly duration?: string;
  readonly badgeText?: string;
  readonly badgeColor?: string;
  readonly artworkSrc?: string;
  readonly hasArtwork?: boolean;
  readonly noArtwork?: boolean;
  readonly fallbackColor?: string;
  readonly rowBg?: string;
  readonly titleColor?: string;
  readonly isCurrent?: boolean;
  readonly thumbGlyph?: string;
}

/**
 * 2- or 3-column Album card template for native RecyclerView `NsCollectionView`.
 */
export function buildAlbumGridTemplates(
  colors: MobileCollectionThemeColors,
  artSizeDp: number,
  cardHeightDp: number
): readonly CollectionTemplateDefinition[] {
  return [
    defineCollectionTemplate(
      'default',
      cvCol(
        {
          width: 'match',
          height: cardHeightDp,
          padding: 8,
          gap: 6,
          bgColor: colors.surface2,
          cornerRadius: 14,
          borderWidth: 1,
          borderColor: colors.borderColor,
        },
        cvBox(
          {
            width: 'match',
            height: artSizeDp,
            cornerRadius: 10,
            bgBind: 'fallbackColor',
            borderWidth: 1,
            borderColor: colors.borderColor,
          },
          cvText({
            text: '♪',
            fontSize: 38,
            color: '#ffffff',
            align: 'center',
            alignSelf: 'center',
            visibleBind: 'noArtwork',
          }),
          cvImage({
            bind: 'artworkSrc',
            width: 'match',
            height: 'match',
            scaleType: 'centerCrop',
            cornerRadius: 10,
            visibleBind: 'hasArtwork',
          })
        ),
        cvText({
          bind: 'title',
          fontSize: 13,
          bold: true,
          color: colors.primaryText,
          maxLines: 1,
          ellipsize: 'end',
          align: 'center',
          width: 'match',
        }),
        cvText({
          bind: 'subtitle',
          fontSize: 11,
          color: colors.secondaryText,
          maxLines: 1,
          ellipsize: 'end',
          align: 'center',
          width: 'match',
        })
      ),
      { height: cardHeightDp }
    ),
  ];
}

/**
 * Entity list row template (Artists circular avatar, Genres / Playlists rounded square badge).
 */
export function buildEntityRowTemplates(
  colors: MobileCollectionThemeColors,
  options: {
    readonly rowHeight: number;
    readonly badgeSize: number;
    readonly badgeRadius: number;
    readonly badgeFontSize: number;
  }
): readonly CollectionTemplateDefinition[] {
  return [
    defineCollectionTemplate(
      'default',
      cvRow(
        {
          width: 'match',
          height: options.rowHeight,
          padding: [8, 16],
          gap: 12,
          alignItems: 'center',
        },
        cvBox(
          {
            width: options.badgeSize,
            height: options.badgeSize,
            cornerRadius: options.badgeRadius,
            bgBind: 'badgeColor',
            borderWidth: 1,
            borderColor: colors.borderColor,
          },
          cvText({
            bind: 'badgeText',
            fontSize: options.badgeFontSize,
            bold: true,
            color: '#ffffff',
            align: 'center',
            alignSelf: 'center',
          })
        ),
        cvCol(
          { weight: 1, gap: 2 },
          cvText({
            bind: 'title',
            fontSize: 14,
            bold: true,
            color: colors.primaryText,
            maxLines: 1,
            ellipsize: 'end',
          }),
          cvText({
            bind: 'subtitle',
            fontSize: 12,
            color: colors.secondaryText,
            maxLines: 1,
            ellipsize: 'end',
          })
        ),
        cvText({
          text: '›',
          fontSize: 22,
          color: colors.mutedText,
          width: 20,
          align: 'center',
        })
      ),
      { height: options.rowHeight }
    ),
  ];
}

/**
 * Track row template with artwork thumbnail (Glide off-UI-thread decoding), active highlight,
 * duration, and `⋮` overflow action (`tapAction: 'more'`).
 */
export function buildTrackRowTemplates(
  colors: MobileCollectionThemeColors,
  rowHeight = 62
): readonly CollectionTemplateDefinition[] {
  return [
    defineCollectionTemplate(
      'default',
      cvRow(
        {
          width: 'match',
          height: rowHeight,
          padding: [0, 4, 0, 16],
          gap: 12,
          alignItems: 'center',
          bgBind: 'rowBg',
        },
        cvBox(
          {
            width: 44,
            height: 44,
            cornerRadius: 8,
            bgBind: 'fallbackColor',
            borderWidth: 1,
            borderColor: colors.borderColor,
          },
          cvText({
            bind: 'thumbGlyph',
            fontSize: 16,
            bold: true,
            color: '#ffffff',
            align: 'center',
            alignSelf: 'center',
            visibleBind: 'noArtwork',
          }),
          cvImage({
            bind: 'artworkSrc',
            width: 'match',
            height: 'match',
            scaleType: 'centerCrop',
            cornerRadius: 8,
            visibleBind: 'hasArtwork',
          })
        ),
        cvCol(
          { weight: 1, gap: 2 },
          cvText({
            bind: 'title',
            fontSize: 14,
            bold: true,
            colorBind: 'titleColor',
            maxLines: 1,
            ellipsize: 'end',
          }),
          cvText({
            bind: 'subtitle',
            fontSize: 12,
            color: colors.secondaryText,
            maxLines: 1,
            ellipsize: 'end',
          })
        ),
        cvBadge({
          text: '▶',
          fontSize: 10,
          bold: true,
          color: colors.accentColor,
          bgColor: colors.accentSoft,
          cornerRadius: 6,
          padding: [2, 6],
          visibleBind: 'isCurrent',
        }),
        cvText({
          bind: 'duration',
          fontSize: 12,
          color: colors.secondaryText,
          align: 'right',
        }),
        cvBox(
          {
            width: 44,
            height: 44,
            cornerRadius: 22,
            tapAction: 'more',
          },
          cvText({
            text: '⋮',
            fontSize: 20,
            bold: true,
            color: colors.secondaryText,
            align: 'center',
            alignSelf: 'center',
          })
        )
      ),
      { height: rowHeight }
    ),
  ];
}

/**
 * Numbered track row template for Album / Artist / Genre drill-down lists.
 */
export function buildNumberedTrackRowTemplates(
  colors: MobileCollectionThemeColors,
  rowHeight = 62
): readonly CollectionTemplateDefinition[] {
  return [
    defineCollectionTemplate(
      'default',
      cvRow(
        {
          width: 'match',
          height: rowHeight,
          padding: [0, 4, 0, 12],
          gap: 10,
          alignItems: 'center',
          bgBind: 'rowBg',
        },
        cvText({
          bind: 'trackNum',
          width: 28,
          fontSize: 13,
          bold: true,
          colorBind: 'numColor',
          align: 'center',
        }),
        cvCol(
          { weight: 1, gap: 2 },
          cvText({
            bind: 'title',
            fontSize: 14,
            bold: true,
            colorBind: 'titleColor',
            maxLines: 1,
            ellipsize: 'end',
          }),
          cvText({
            bind: 'subtitle',
            fontSize: 12,
            color: colors.secondaryText,
            maxLines: 1,
            ellipsize: 'end',
          })
        ),
        cvText({
          bind: 'duration',
          fontSize: 12,
          color: colors.secondaryText,
          align: 'right',
        }),
        cvBox(
          {
            width: 44,
            height: 44,
            cornerRadius: 22,
            tapAction: 'more',
          },
          cvText({
            text: '⋮',
            fontSize: 20,
            bold: true,
            color: colors.secondaryText,
            align: 'center',
            alignSelf: 'center',
          })
        )
      ),
      { height: rowHeight }
    ),
  ];
}

/**
 * Multi-template Search results list (section headers + artists + albums + tracks)
 * rendered inside a single native RecyclerView with zero `@for` DOM churn while typing.
 */
export function buildSearchResultTemplates(
  colors: MobileCollectionThemeColors
): readonly CollectionTemplateDefinition[] {
  return [
    defineCollectionTemplate(
      'header',
      cvRow(
        {
          width: 'match',
          height: 36,
          padding: [12, 16, 4, 16],
          alignItems: 'center',
        },
        cvText({
          bind: 'title',
          fontSize: 11,
          bold: true,
          color: colors.mutedText,
          maxLines: 1,
        })
      ),
      { height: 36 }
    ),
    defineCollectionTemplate(
      'artist',
      cvRow(
        {
          width: 'match',
          height: 62,
          padding: [8, 16],
          gap: 12,
          alignItems: 'center',
        },
        cvBox(
          {
            width: 44,
            height: 44,
            cornerRadius: 22,
            bgBind: 'badgeColor',
            borderWidth: 1,
            borderColor: colors.borderColor,
          },
          cvText({
            bind: 'badgeText',
            fontSize: 17,
            bold: true,
            color: '#ffffff',
            align: 'center',
            alignSelf: 'center',
          })
        ),
        cvCol(
          { weight: 1, gap: 2 },
          cvText({
            bind: 'title',
            fontSize: 14,
            bold: true,
            color: colors.primaryText,
            maxLines: 1,
            ellipsize: 'end',
          }),
          cvText({
            bind: 'subtitle',
            fontSize: 12,
            color: colors.secondaryText,
            maxLines: 1,
            ellipsize: 'end',
          })
        ),
        cvText({
          text: '▶',
          fontSize: 14,
          color: colors.accentColor,
          width: 24,
          align: 'center',
        })
      ),
      { height: 62 }
    ),
    defineCollectionTemplate(
      'album',
      cvRow(
        {
          width: 'match',
          height: 62,
          padding: [8, 16],
          gap: 12,
          alignItems: 'center',
        },
        cvBox(
          {
            width: 44,
            height: 44,
            cornerRadius: 8,
            bgBind: 'fallbackColor',
            borderWidth: 1,
            borderColor: colors.borderColor,
          },
          cvText({
            text: '♪',
            fontSize: 18,
            color: '#ffffff',
            align: 'center',
            alignSelf: 'center',
            visibleBind: 'noArtwork',
          }),
          cvImage({
            bind: 'artworkSrc',
            width: 'match',
            height: 'match',
            scaleType: 'centerCrop',
            cornerRadius: 8,
            visibleBind: 'hasArtwork',
          })
        ),
        cvCol(
          { weight: 1, gap: 2 },
          cvText({
            bind: 'title',
            fontSize: 14,
            bold: true,
            color: colors.primaryText,
            maxLines: 1,
            ellipsize: 'end',
          }),
          cvText({
            bind: 'subtitle',
            fontSize: 12,
            color: colors.secondaryText,
            maxLines: 1,
            ellipsize: 'end',
          })
        ),
        cvText({
          text: '▶',
          fontSize: 14,
          color: colors.accentColor,
          width: 24,
          align: 'center',
        })
      ),
      { height: 62 }
    ),
    defineCollectionTemplate(
      'track',
      cvRow(
        {
          width: 'match',
          height: 62,
          padding: [0, 4, 0, 16],
          gap: 12,
          alignItems: 'center',
          bgBind: 'rowBg',
        },
        cvBox(
          {
            width: 44,
            height: 44,
            cornerRadius: 8,
            bgBind: 'fallbackColor',
            borderWidth: 1,
            borderColor: colors.borderColor,
          },
          cvText({
            bind: 'thumbGlyph',
            fontSize: 16,
            bold: true,
            color: '#ffffff',
            align: 'center',
            alignSelf: 'center',
            visibleBind: 'noArtwork',
          }),
          cvImage({
            bind: 'artworkSrc',
            width: 'match',
            height: 'match',
            scaleType: 'centerCrop',
            cornerRadius: 8,
            visibleBind: 'hasArtwork',
          })
        ),
        cvCol(
          { weight: 1, gap: 2 },
          cvText({
            bind: 'title',
            fontSize: 14,
            bold: true,
            colorBind: 'titleColor',
            maxLines: 1,
            ellipsize: 'end',
          }),
          cvText({
            bind: 'subtitle',
            fontSize: 12,
            color: colors.secondaryText,
            maxLines: 1,
            ellipsize: 'end',
          })
        ),
        cvBadge({
          text: '▶',
          fontSize: 10,
          bold: true,
          color: colors.accentColor,
          bgColor: colors.accentSoft,
          cornerRadius: 6,
          padding: [2, 6],
          visibleBind: 'isCurrent',
        }),
        cvText({
          bind: 'duration',
          fontSize: 12,
          color: colors.secondaryText,
          align: 'right',
        }),
        cvBox(
          {
            width: 44,
            height: 44,
            cornerRadius: 22,
            tapAction: 'more',
          },
          cvText({
            text: '⋮',
            fontSize: 20,
            bold: true,
            color: colors.secondaryText,
            align: 'center',
            alignSelf: 'center',
          })
        )
      ),
      { height: 62 }
    ),
  ];
}
