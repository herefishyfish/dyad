import { readFileSync } from 'fs';
import { resolve } from 'path';
import { describe, expect, it, vi } from 'vitest';
import {
  DYAD_LAYOUT,
  DYAD_RADIUS,
  DYAD_SPACE,
  DYAD_STATUS_COLORS,
  DYAD_TYPOGRAPHY,
  buildDyadDimensionCssTokens,
  buildDyadSurfaceTokens,
} from '../theme/dyad-design-tokens';
import {
  DYAD_MOTION_DURATION,
  DYAD_MOTION_EASING,
  DYAD_MOTION_GESTURE,
  DYAD_MOTION_PRESETS,
  animateDyadCrossfade,
  animateDyadEntrance,
  animateDyadExit,
  animateDyadPress,
  buildDyadMotionCssTokens,
  evaluateCubicBezier,
} from '../motion/dyad-motion';
import { buildDpThemeTokens, getDyadThemeByName } from '../theme/dyad-theme-tokens';

const WINUI_SAFE_CURVES = new Set(['easeOut', 'easeIn', 'easeInOut', 'spring']);

describe('Dyad design system tokens', () => {
  it('defines consistent 4px-based spacing, radii, typography, and layout geometry', () => {
    expect(DYAD_SPACE[1]).toBe(4);
    expect(DYAD_SPACE[2]).toBe(8);
    expect(DYAD_SPACE[3]).toBe(12);
    expect(DYAD_SPACE[4]).toBe(16);
    expect(DYAD_SPACE[6]).toBe(24);

    expect(DYAD_RADIUS.xs).toBe(4);
    expect(DYAD_RADIUS.sm).toBe(6);
    expect(DYAD_RADIUS.md).toBe(8);
    expect(DYAD_RADIUS.lg).toBe(12);
    expect(DYAD_RADIUS.xl).toBe(16);
    expect(DYAD_RADIUS.pill).toBe(999);

    expect(DYAD_TYPOGRAPHY.scale.caption.size).toBe(11);
    expect(DYAD_TYPOGRAPHY.scale.body.size).toBe(13);
    expect(DYAD_TYPOGRAPHY.scale.display.size).toBe(28);
    expect(DYAD_LAYOUT.titleBarHeight).toBe(46);
    expect(DYAD_LAYOUT.mobileTouchTargetMin).toBe(44);
    expect(DYAD_STATUS_COLORS.danger).toMatch(/^#/);
  });

  it('emits flat dimension CSS variables in DIPs for NativeScript and px for Web', () => {
    const dip = buildDyadDimensionCssTokens('dip');
    const px = buildDyadDimensionCssTokens('px');

    expect(dip['--dp-space-4']).toBe('16');
    expect(dip['--dp-radius-lg']).toBe('12');
    expect(dip['--dp-text-body']).toBe('13');

    expect(px['--dp-space-4']).toBe('16px');
    expect(px['--dp-radius-lg']).toBe('12px');
    expect(px['--dp-text-body']).toBe('13px');

    for (const val of Object.values(dip)) {
      expect(val).not.toContain('var(');
    }
    for (const val of Object.values(px)) {
      expect(val).not.toContain('var(');
    }
  });

  it('derives all 24 semantic --dp-* surface/border/state tokens from every built-in theme', () => {
    const dyad = getDyadThemeByName('Dyad');
    const dark = buildDpThemeTokens(dyad, false);
    const light = buildDpThemeTokens(dyad, true);

    expect(dark['--dp-surface-0']).toBe('#101218');
    expect(dark['--dp-surface-1']).toBe('#141720');
    expect(dark['--dp-surface-2']).toBe('#161822');
    expect(dark['--dp-surface-3']).toBe('#1c202c');
    expect(dark['--dp-border-subtle']).toBe('rgba(255, 255, 255, 0.06)');
    expect(dark['--dp-accent-soft']).toBe('rgba(99, 102, 241, 0.16)');

    expect(light['--dp-surface-0']).toBe('#f6f7fb');
    expect(light['--dp-surface-2']).toBe('#ffffff');
    expect(light['--dp-border-subtle']).toBe('rgba(16, 18, 24, 0.07)');

    const surfaceTokens = buildDyadSurfaceTokens({
      mainBackground: '#101218',
      sidePaneBackground: '#141720',
      headerBackground: '#161822',
      albumCoverBackground: '#1c202c',
      dialogBackground: '#161822',
      primaryText: '#f4f6fb',
      secondaryText: '#8c95aa',
      hoveredItemBackground: 'rgba(124, 58, 237, 0.12)',
      selectedItemBackground: 'rgba(6, 182, 212, 0.16)',
      accentRgbCsv: '99, 102, 241',
      baseRgbCsv: '244, 246, 251',
      accentHoverHex: '#7a7df4',
      accentPressedHex: '#595bd9',
      isLight: false,
    });
    expect(Object.keys(surfaceTokens)).toHaveLength(24);
  });
});

describe('Dyad unified motion system', () => {
  it('keeps all durations snappy (<= 320ms) and pairs every curve with a WinUI-safe nsCurve', () => {
    for (const ms of Object.values(DYAD_MOTION_DURATION)) {
      expect(ms).toBeGreaterThanOrEqual(60);
      expect(ms).toBeLessThanOrEqual(320);
    }

    for (const easing of Object.values(DYAD_MOTION_EASING)) {
      expect(easing.cubicBezier).toHaveLength(4);
      expect(easing.css).toMatch(/^cubic-bezier\(/);
      expect(WINUI_SAFE_CURVES.has(easing.nsCurve)).toBe(true);
    }

    for (const preset of Object.values(DYAD_MOTION_PRESETS)) {
      expect(preset.duration).toBeLessThanOrEqual(DYAD_MOTION_DURATION.max);
      expect(WINUI_SAFE_CURVES.has(preset.easing.nsCurve)).toBe(true);
    }

    const cssVars = buildDyadMotionCssTokens();
    expect(cssVars['--dp-duration-micro']).toBe('120ms');
    expect(cssVars['--dp-duration-screen']).toBe('260ms');
    expect(cssVars['--dp-ease-standard']).toBe('cubic-bezier(0.2, 0, 0, 1)');
    expect(DYAD_MOTION_GESTURE.pressScale).toBeCloseTo(0.96, 2);
  });

  it('animates NativeScript views with GPU-only props and WinUI-safe curves, cancelling prior animations', async () => {
    const cancelSpy = vi.fn();
    const animateSpy = vi.fn().mockImplementation(() => {
      const p = Promise.resolve() as Promise<void> & { cancel?: () => void };
      p.cancel = cancelSpy;
      return p;
    });
    const mockNsView = {
      opacity: 1,
      translateX: 0,
      translateY: 0,
      scaleX: 1,
      scaleY: 1,
      animate: animateSpy,
    };

    const h1 = animateDyadEntrance({ nativeElement: mockNsView }, 'drawer-right');
    expect(animateSpy).toHaveBeenCalledTimes(1);
    const firstArg = animateSpy.mock.calls[0][0];
    expect(firstArg.opacity).toBe(1);
    expect(firstArg.translate).toEqual({ x: 0, y: 0 });
    expect(firstArg.curve).toBe('easeOut');
    expect(firstArg.duration).toBe(DYAD_MOTION_DURATION.screen);
    expect('width' in firstArg).toBe(false);
    expect('height' in firstArg).toBe(false);
    expect('backgroundColor' in firstArg).toBe(false);

    // Starting a second animation on the same target cancels the previous one
    const h2 = animateDyadPress(mockNsView);
    expect(cancelSpy).toHaveBeenCalledTimes(1);
    const pressArg = animateSpy.mock.calls[1][0];
    expect(pressArg.curve).toBe('spring');
    expect(pressArg.scale).toEqual({ x: 1, y: 1 });

    await Promise.all([h1.finished, h2.finished]);
    expect(mockNsView.opacity).toBe(1);
    expect(mockNsView.scaleX).toBe(1);
  });

  it('supports deferFrame on NativeScript views and cancels cleanly before start', async () => {
    const animateSpy = vi.fn().mockReturnValue(Promise.resolve());
    const mockNsView = { opacity: 1, translateY: 0, animate: animateSpy };

    const handle = animateDyadEntrance(mockNsView, 'screen', { deferFrame: true });
    expect(mockNsView.opacity).toBe(0);
    expect(animateSpy).not.toHaveBeenCalled();

    handle.cancel();
    await handle.finished;
    expect(animateSpy).not.toHaveBeenCalled();
  });

  it('drives Web Animations API cleanly on DOM elements for crossfade and exit', async () => {
    const cancelSpy = vi.fn();
    const onComplete = vi.fn();
    const domAnimate = vi.fn().mockReturnValue({
      cancel: cancelSpy,
      finished: Promise.resolve(),
    });
    const mockDomEl = { nodeType: 1, style: {}, animate: domAnimate };

    const enter = animateDyadCrossfade(mockDomEl);
    await enter.finished;
    expect(domAnimate).toHaveBeenCalledTimes(1);
    expect(domAnimate.mock.calls[0][1].easing).toBe(DYAD_MOTION_EASING.snappy.css);
    expect(domAnimate.mock.calls[0][1].fill).toBe('backwards');

    const exit = animateDyadExit(mockDomEl, 'modal', { onComplete });
    await exit.finished;
    expect(domAnimate).toHaveBeenCalledTimes(2);
    expect(domAnimate.mock.calls[1][1].easing).toBe(DYAD_MOTION_EASING.accelerate.css);
    expect(onComplete).toHaveBeenCalledOnce();
  });

  it('evaluates cubic-bezier curves monotonically for standard ease-out', () => {
    expect(evaluateCubicBezier(0, 0.2, 0, 0, 1)).toBe(0);
    expect(evaluateCubicBezier(1, 0.2, 0, 0, 1)).toBe(1);
    const mid = evaluateCubicBezier(0.5, 0.2, 0, 0, 1);
    expect(mid).toBeGreaterThan(0.7);
    expect(mid).toBeLessThan(1);
  });
});

describe('Shared stylesheets hygiene (dyad-theme.css & dyad-web.css)', () => {
  it('keeps dyad-theme.css 100% MasonKit-safe with flat --dp-* tokens and zero forward references', () => {
    const css = readFileSync(resolve(__dirname, '../../styles/dyad-theme.css'), 'utf-8');
    const uncommented = css.replace(/\/\*[\s\S]*?\*\//g, '');

    expect(uncommented).not.toMatch(/:root\b/);
    expect(uncommented).not.toMatch(/::before\b/);
    expect(uncommented).not.toMatch(/::after\b/);
    expect(uncommented).not.toMatch(/:nth-child\s*\(/);
    expect(uncommented).not.toMatch(/\btransition(-[a-z]+)?\s*:/);

    // Ensure custom property declarations never forward-reference another var(--...)
    const customPropDecls = uncommented.match(/--[a-z0-9-]+\s*:[^;]+;/gi) ?? [];
    expect(customPropDecls.length).toBeGreaterThan(60);
    for (const decl of customPropDecls) {
      expect(decl, `Forward CSS var reference found: ${decl}`).not.toContain('var(');
    }

    expect(uncommented).toContain('--dp-surface-0:');
    expect(uncommented).toContain('--dp-border-subtle:');
    expect(uncommented).toContain('.dp-surface-2');
    expect(uncommented).toContain('.dp-timer');
  });

  it('provides px-unit vars, tabular-nums, focus-visible, and reduced-motion in dyad-web.css', () => {
    const css = readFileSync(resolve(__dirname, '../../styles/dyad-web.css'), 'utf-8');
    expect(css).toContain('--dp-space-4: 16px;');
    expect(css).toContain('--dp-radius-lg: 12px;');
    expect(css).toContain('--dp-duration-micro: 120ms;');
    expect(css).toContain('--dp-ease-standard: cubic-bezier(0.2, 0, 0, 1);');
    expect(css).toContain('font-variant-numeric: tabular-nums;');
    expect(css).toContain(':focus-visible');
    expect(css).toContain('@media (prefers-reduced-motion: reduce)');
    expect(css).toContain('backwards;');
    expect(css).not.toMatch(/animation:[^;]*\bboth\b/);
  });
});
