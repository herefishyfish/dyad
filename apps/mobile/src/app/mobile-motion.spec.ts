import { readFileSync } from 'fs';
import { resolve } from 'path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

let mockIsAndroid = true;
let mockIsIOS = false;

vi.mock('@nativescript/core', () => ({
  get isAndroid() {
    return mockIsAndroid;
  },
  get isIOS() {
    return mockIsIOS;
  },
  Screen: {
    mainScreen: { scale: 2.5, widthDIPs: 412, heightDIPs: 915 },
  },
}));

import {
  animateCrossfadeScaleIn,
  animatePillIndicatorIn,
  animateRowTap,
  animateScaleSpring,
  animateSharedHeroIn,
  animateSharedHeroOut,
  animateSlideFadeIn,
  animateSlideFadeOut,
  animateTapBounce,
  animateTrackSwipeTransition,
  computeDismissDragVisuals,
  computeRubberBandOffset,
  measureNativeRect,
  resolveTrackSwipeDirection,
  setNativeDragTransform,
  shouldDismissSheet,
} from './mobile-motion';

interface MockAnimatorCall {
  translationX?: number;
  translationY?: number;
  rotation?: number;
  scaleX?: number;
  scaleY?: number;
  alpha?: number;
  duration?: number;
  interpolator?: unknown;
  endAction?: { run: () => void };
  started: boolean;
  cancelled: boolean;
}

function createMockAndroidView(rect: { x: number; y: number; width: number; height: number }) {
  let tx = 0;
  let ty = 0;
  let rot = 0;
  let sx = 1;
  let sy = 1;
  let pivotX = rect.width / 2;
  let pivotY = rect.height / 2;
  let alpha = 1;
  const animatorCalls: MockAnimatorCall[] = [];
  const posted: Array<{ run: () => void }> = [];

  const makeAnimator = (): any => {
    const call: MockAnimatorCall = { started: false, cancelled: false };
    animatorCalls.push(call);
    const anim: any = {
      cancel: vi.fn(() => {
        call.cancelled = true;
        return anim;
      }),
      translationX: vi.fn((v: number) => {
        call.translationX = v;
        return anim;
      }),
      translationY: vi.fn((v: number) => {
        call.translationY = v;
        return anim;
      }),
      rotation: vi.fn((v: number) => {
        call.rotation = v;
        return anim;
      }),
      scaleX: vi.fn((v: number) => {
        call.scaleX = v;
        return anim;
      }),
      scaleY: vi.fn((v: number) => {
        call.scaleY = v;
        return anim;
      }),
      alpha: vi.fn((v: number) => {
        call.alpha = v;
        return anim;
      }),
      setDuration: vi.fn((d: number) => {
        call.duration = d;
        return anim;
      }),
      setInterpolator: vi.fn((i: unknown) => {
        call.interpolator = i;
        return anim;
      }),
      withEndAction: vi.fn((r: { run: () => void }) => {
        call.endAction = r;
        return anim;
      }),
      start: vi.fn(() => {
        call.started = true;
      }),
    };
    return anim;
  };

  const view = {
    getWidth: vi.fn(() => rect.width),
    getHeight: vi.fn(() => rect.height),
    getLocationOnScreen: vi.fn((loc: number[]) => {
      loc[0] = rect.x + tx;
      loc[1] = rect.y + ty;
    }),
    getScaleX: vi.fn(() => sx),
    getScaleY: vi.fn(() => sy),
    setTranslationX: vi.fn((v: number) => {
      tx = v;
    }),
    setTranslationY: vi.fn((v: number) => {
      ty = v;
    }),
    setRotation: vi.fn((v: number) => {
      rot = v;
    }),
    setScaleX: vi.fn((v: number) => {
      sx = v;
    }),
    setScaleY: vi.fn((v: number) => {
      sy = v;
    }),
    setPivotX: vi.fn((v: number) => {
      pivotX = v;
    }),
    setPivotY: vi.fn((v: number) => {
      pivotY = v;
    }),
    setAlpha: vi.fn((v: number) => {
      alpha = v;
    }),
    post: vi.fn((runnable: { run: () => void }) => {
      posted.push(runnable);
      return true;
    }),
    animate: vi.fn(() => makeAnimator()),
    _state: () => ({ tx, ty, rot, sx, sy, pivotX, pivotY, alpha }),
    _animatorCalls: animatorCalls,
    _posted: posted,
  };

  return view;
}

describe('mobile-motion', () => {
  const g = globalThis as any;
  let pathInterpArgs: number[][] = [];
  let overshootArgs: number[] = [];

  beforeEach(() => {
    mockIsAndroid = true;
    mockIsIOS = false;
    pathInterpArgs = [];
    overshootArgs = [];

    g.android = {
      view: {
        animation: {
          PathInterpolator: class {
            readonly kind = 'path';
            constructor(x1: number, y1: number, x2: number, y2: number) {
              pathInterpArgs.push([x1, y1, x2, y2]);
            }
          },
          OvershootInterpolator: class {
            readonly kind = 'overshoot';
            constructor(tension: number) {
              overshootArgs.push(tension);
            }
          },
        },
      },
    };
    g.java = {
      lang: {
        Runnable: class {
          run: () => void;
          constructor(impl: { run: () => void }) {
            this.run = impl.run;
          }
        },
      },
    };
  });

  afterEach(() => {
    delete g.android;
    delete g.java;
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('is crash-safe on non-native runtimes and invokes hero-out / slide-out onEnd immediately', () => {
    mockIsAndroid = false;
    mockIsIOS = false;
    const view = createMockAndroidView({ x: 10, y: 20, width: 100, height: 100 });
    expect(measureNativeRect({ nativeElement: { android: view } })).toBeNull();
    expect(() => animateSharedHeroIn(view, { x: 0, y: 0, width: 50, height: 50 })).not.toThrow();
    expect(() => animateSlideFadeIn(view)).not.toThrow();
    expect(() => animateScaleSpring(view, 0.94)).not.toThrow();
    expect(() => animateTapBounce(view)).not.toThrow();
    expect(() => animateRowTap(view)).not.toThrow();
    expect(() => animatePillIndicatorIn(view)).not.toThrow();
    expect(() => animateCrossfadeScaleIn(view)).not.toThrow();

    const onEnd = vi.fn();
    animateSharedHeroOut(view, { x: 0, y: 0, width: 50, height: 50 }, view, 220, onEnd);
    expect(onEnd).toHaveBeenCalledTimes(1);

    const onSlideOutEnd = vi.fn();
    animateSlideFadeOut(view, 24, 150, onSlideOutEnd);
    expect(onSlideOutEnd).toHaveBeenCalledTimes(1);
  });

  it('measures native rects across ElementRef, tap GestureEventData, and raw Android views', () => {
    const view = createMockAndroidView({ x: 40, y: 800, width: 110, height: 110 });
    expect(measureNativeRect({ nativeElement: { android: view } })).toEqual({
      x: 40,
      y: 800,
      width: 110,
      height: 110,
    });
    expect(measureNativeRect({ object: { android: view } })).toEqual({
      x: 40,
      y: 800,
      width: 110,
      height: 110,
    });
    expect(measureNativeRect(view)).toEqual({ x: 40, y: 800, width: 110, height: 110 });
  });

  it('performs FLIP shared-element entrance via post(Runnable) with Dyad standard decelerate', () => {
    const target = createMockAndroidView({ x: 100, y: 200, width: 400, height: 400 });
    const fromRect = { x: 20, y: 900, width: 100, height: 100 };

    animateSharedHeroIn({ nativeElement: { android: target } }, fromRect, 300);
    expect(target.post).toHaveBeenCalledTimes(1);
    expect(target._state().alpha).toBe(0);

    target._posted[0].run();

    expect(target._state().alpha).toBe(1);
    expect(target._state().pivotX).toBe(0);
    expect(target._state().pivotY).toBe(0);
    expect(target._state().tx).toBe(-80);
    expect(target._state().ty).toBe(700);
    expect(target._state().sx).toBeCloseTo(0.25);
    expect(target._state().sy).toBeCloseTo(0.25);

    const anim = target._animatorCalls.find((c) => c.started);
    expect(anim).toBeDefined();
    expect(anim?.translationX).toBe(0);
    expect(anim?.translationY).toBe(0);
    expect(anim?.scaleX).toBe(1);
    expect(anim?.scaleY).toBe(1);
    expect(anim?.duration).toBe(300);
    expect(pathInterpArgs).toContainEqual([0.2, 0.0, 0.0, 1.0]);

    anim?.endAction?.run();
    expect(target._state().pivotX).toBe(200);
    expect(target._state().pivotY).toBe(200);
  });

  it('reverse-FLIPs artwork to target rect and guarantees onEnd runs once (withEndAction + safety timer)', () => {
    vi.useFakeTimers();
    const source = createMockAndroidView({ x: 100, y: 200, width: 400, height: 400 });
    const overlay = createMockAndroidView({ x: 0, y: 0, width: 1080, height: 2400 });
    const toRect = { x: 20, y: 900, width: 100, height: 100 };
    const onEnd = vi.fn();

    animateSharedHeroOut(source, toRect, overlay, 220, onEnd);
    const heroAnim = source._animatorCalls.find((c) => c.started);
    const overlayAnim = overlay._animatorCalls.find((c) => c.started);
    expect(heroAnim?.scaleX).toBeCloseTo(0.25);
    expect(heroAnim?.scaleY).toBeCloseTo(0.25);
    expect(heroAnim?.translationX).toBe(-80);
    expect(heroAnim?.translationY).toBe(620);
    expect(overlayAnim?.alpha).toBe(0);
    expect(overlayAnim?.translationY).toBe(80);

    overlayAnim?.endAction?.run();
    vi.advanceTimersByTime(500);
    expect(onEnd).toHaveBeenCalledTimes(1);

    const onEndTimeout = vi.fn();
    animateSharedHeroOut(source, toRect, overlay, 220, onEndTimeout);
    vi.advanceTimersByTime(400);
    expect(onEndTimeout).toHaveBeenCalledTimes(1);
  });

  it('animates slide-fade-in, spring tension 1.15, tap bounce, row tap, and pill reveal', () => {
    const view = createMockAndroidView({ x: 0, y: 0, width: 200, height: 200 });

    animateSlideFadeIn(view, 20, 220);
    expect(view._state().alpha).toBe(0);
    expect(view._state().ty).toBe(50);
    const slideAnim = view._animatorCalls.find((c) => c.started);
    expect(slideAnim?.alpha).toBe(1);
    expect(slideAnim?.translationY).toBe(0);
    expect(slideAnim?.duration).toBe(220);

    animateScaleSpring(view, 1.0, 260);
    expect(overshootArgs).toContain(1.15);

    animateScaleSpring(view, 0.94, 260);
    expect(pathInterpArgs).toContainEqual([0.2, 0.0, 0.0, 1.0]);

    animateTapBounce(view);
    expect(view._state().sx).toBeCloseTo(0.92);
    expect(view._state().sy).toBeCloseTo(0.92);

    animateRowTap(view);
    expect(view._state().sx).toBeCloseTo(0.97);
    expect(view._state().sy).toBeCloseTo(0.97);
    expect(pathInterpArgs).toContainEqual([0.22, 1.0, 0.36, 1.0]);

    animatePillIndicatorIn(view, 150);
    expect(view._state().sx).toBeCloseTo(0.72);
    expect(view._state().alpha).toBeCloseTo(0.35);
  });

  it('choreographs artwork and paired metadata during horizontal track swipe transition', () => {
    const art = createMockAndroidView({ x: 40, y: 120, width: 300, height: 300 });
    const meta = createMockAndroidView({ x: 40, y: 460, width: 300, height: 60 });
    const onCommit = vi.fn();

    animateTrackSwipeTransition(art, 'next', onCommit, 120, 120, 220, 1.0, meta);
    const artOut = art._animatorCalls.find((c) => c.started);
    const metaOut = meta._animatorCalls.find((c) => c.started);
    expect(artOut?.translationX).toBe(-300); // -120dp * 2.5 scale
    expect(artOut?.rotation).toBe(-3.5);
    expect(metaOut?.alpha).toBe(0);
    expect(metaOut?.translationX).toBeCloseTo(-84); // 0.28 * -300
    expect(onCommit).not.toHaveBeenCalled();

    artOut?.endAction?.run();
    expect(onCommit).toHaveBeenCalledTimes(1);
    const artIn = art._animatorCalls.filter((c) => c.started)[1];
    const metaIn = meta._animatorCalls.filter((c) => c.started)[1];
    expect(artIn?.translationX).toBe(0);
    expect(artIn?.alpha).toBe(1);
    expect(metaIn?.translationX).toBe(0);
    expect(metaIn?.alpha).toBe(1);
  });

  it('computes velocity-aware dismiss, track swipe, and rubber-band drag physics', () => {
    // Distance-based dismiss (>= 84dp)
    expect(shouldDismissSheet(84, 0)).toBe(true);
    expect(shouldDismissSheet(50, 0.1)).toBe(false);
    // Fast downward flick (>= 36dp and >= 0.45 dp/ms)
    expect(shouldDismissSheet(40, 0.6)).toBe(true);
    expect(shouldDismissSheet(-20, 1.0)).toBe(false);

    // Distance & velocity track swipes
    expect(resolveTrackSwipeDirection(-60, 0)).toBe('next');
    expect(resolveTrackSwipeDirection(60, 0)).toBe('previous');
    expect(resolveTrackSwipeDirection(-32, -0.55)).toBe('next');
    expect(resolveTrackSwipeDirection(32, 0.55)).toBe('previous');
    expect(resolveTrackSwipeDirection(20, 0.1)).toBeNull();

    // Rubber-band upward drag & progressive downward dismiss scale/alpha
    expect(computeRubberBandOffset(-100, 22)).toBeLessThan(0);
    expect(computeRubberBandOffset(-100, 22)).toBeGreaterThan(-22);
    const up = computeDismissDragVisuals(-80);
    expect(up.translateY).toBeLessThan(0);
    expect(up.scale).toBe(1);
    expect(up.alpha).toBe(1);

    const down = computeDismissDragVisuals(170);
    expect(down.translateY).toBe(170);
    expect(down.scale).toBeCloseTo(0.97, 2);
    expect(down.alpha).toBeCloseTo(0.88, 2);

    const view = createMockAndroidView({ x: 0, y: 0, width: 400, height: 800 });
    setNativeDragTransform(view, 0, down.translateY, 0, down.alpha, down.scale);
    expect(view._state().ty).toBe(425);
    expect(view._state().sx).toBeCloseTo(down.scale, 3);
  });

  it('keeps apps/mobile/src/app.css Mason v2-safe and free of hardcoded dark surfaces', () => {
    const cssPath = resolve(__dirname, '../app.css');
    const raw = readFileSync(cssPath, 'utf-8');
    const stripped = raw.replace(/\/\*[\s\S]*?\*\//g, '');

    expect(stripped).not.toMatch(/:root\b/);
    expect(stripped).not.toMatch(/::before|::after/);
    expect(stripped).not.toMatch(/:nth-child/);
    expect(stripped).not.toMatch(/(^|\s)transition(-[a-z]+)?\s*:/m);
    expect(stripped).not.toMatch(/#(161822|1e2230|242424|262a38|3e455c)\b/i);
  });
});
