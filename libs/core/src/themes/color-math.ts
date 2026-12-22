export interface RgbColor {
  r: number;
  g: number;
  b: number;
}

const NAMED_COLORS: Record<string, string> = {
  white: '#ffffff',
  black: '#000000',
  transparent: '#000000',
};

function clampByte(n: number): number {
  return Math.max(0, Math.min(255, Math.round(n)));
}

function clamp01(n: number): number {
  return Math.max(0, Math.min(1, n));
}

export function parseColorToRgb(input: string): RgbColor {
  const raw = (input ?? '').trim().toLowerCase();
  if (!raw) return { r: 0, g: 0, b: 0 };
  if (raw in NAMED_COLORS) {
    return parseColorToRgb(NAMED_COLORS[raw]);
  }

  const rgbMatch = raw.match(/^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/);
  if (rgbMatch) {
    return {
      r: clampByte(Number(rgbMatch[1])),
      g: clampByte(Number(rgbMatch[2])),
      b: clampByte(Number(rgbMatch[3])),
    };
  }

  const hex = raw.replace(/^#/, '');
  if (hex.length === 3) {
    return {
      r: parseInt(hex[0] + hex[0], 16),
      g: parseInt(hex[1] + hex[1], 16),
      b: parseInt(hex[2] + hex[2], 16),
    };
  }
  if (hex.length >= 6) {
    const r = parseInt(hex.slice(0, 2), 16);
    const g = parseInt(hex.slice(2, 4), 16);
    const b = parseInt(hex.slice(4, 6), 16);
    if (!Number.isNaN(r) && !Number.isNaN(g) && !Number.isNaN(b)) {
      return { r, g, b };
    }
  }
  return { r: 0, g: 0, b: 0 };
}

export function rgbToHex({ r, g, b }: RgbColor): string {
  const hex = (n: number) => clampByte(n).toString(16).padStart(2, '0');
  return `#${hex(r)}${hex(g)}${hex(b)}`;
}

export function rgbToCsv({ r, g, b }: RgbColor): string {
  return `${clampByte(r)}, ${clampByte(g)}, ${clampByte(b)}`;
}

function rgbToHsl({ r, g, b }: RgbColor): { h: number; s: number; l: number } {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  let h = 0;
  let s = 0;

  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case rn:
        h = (gn - bn) / d + (gn < bn ? 6 : 0);
        break;
      case gn:
        h = (bn - rn) / d + 2;
        break;
      default:
        h = (rn - gn) / d + 4;
        break;
    }
    h /= 6;
  }
  return { h, s, l };
}

function hslToRgb(h: number, s: number, l: number): RgbColor {
  if (s === 0) {
    const v = clampByte(l * 255);
    return { r: v, g: v, b: v };
  }
  const hue2rgb = (p: number, q: number, tInput: number): number => {
    let t = tInput;
    if (t < 0) t += 1;
    if (t > 1) t -= 1;
    if (t < 1 / 6) return p + (q - p) * 6 * t;
    if (t < 1 / 2) return q;
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
    return p;
  };
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  return {
    r: clampByte(hue2rgb(p, q, h + 1 / 3) * 255),
    g: clampByte(hue2rgb(p, q, h) * 255),
    b: clampByte(hue2rgb(p, q, h - 1 / 3) * 255),
  };
}

export function adjustColor(hexColor: string, lightenPct: number, saturatePct = 0): string {
  const hsl = rgbToHsl(parseColorToRgb(hexColor));
  const l = clamp01(hsl.l + lightenPct / 100);
  const s = clamp01(hsl.s + saturatePct / 100);
  return rgbToHex(hslToRgb(hsl.h, s, l));
}

export interface AccentPaletteShades {
  color50: string;
  color100: string;
  color200: string;
  color300: string;
  color400: string;
  color500: string;
  color600: string;
  color700: string;
  color800: string;
  color900: string;
  colorA100: string;
  colorA200: string;
  colorA400: string;
  colorA700: string;
}

/**
 * Pure TypeScript Material accent shade generator matching upstream Palette (tinycolor2).
 */
export function generateAccentPalette(baseHexColor: string): AccentPaletteShades {
  const base = rgbToHex(parseColorToRgb(baseHexColor));
  return {
    color50: adjustColor(base, 52),
    color100: adjustColor(base, 37),
    color200: adjustColor(base, 26),
    color300: adjustColor(base, 12),
    color400: adjustColor(base, 6),
    color500: base,
    color600: adjustColor(base, -6),
    color700: adjustColor(base, -12),
    color800: adjustColor(base, -18),
    color900: adjustColor(base, -24),
    colorA100: adjustColor(base, 50, 30),
    colorA200: adjustColor(base, 30, 30),
    colorA400: adjustColor(base, 10, 15),
    colorA700: adjustColor(base, 5, 5),
  };
}
