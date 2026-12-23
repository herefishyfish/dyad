import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

let mockIsAndroid = true;

vi.mock('@nativescript/core', () => ({
  get isAndroid() {
    return mockIsAndroid;
  },
  Screen: {
    mainScreen: { scale: 2.5, widthDIPs: 412, heightDIPs: 915 },
  },
}));

import {
  animateCrossfadeScaleIn,
  animateScaleSpring,
  animateSharedHeroIn,
  animateSharedHeroOut,
  animateSlideFadeIn,
  animateTapBounce,
  measureNativeRect,
} from './mobile-motion';

interface MockAnimatorCall {
  translationX?: number;
  translationY?: number;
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
    _state: () => ({ tx, ty, sx, sy, pivotX, pivotY, alpha }),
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

  it('is crash-safe on non-Android runtimes and invokes hero-out onEnd immediately', () => {
    mockIsAndroid = false;
    const view = createMockAndroidView({ x: 10, y: 20, width: 100, height: 100 });
    expect(measureNativeRect({ nativeElement: { android: view } })).toBeNull();
    expect(() => animateSharedHeroIn(view, { x: 0, y: 0, width: 50, height: 50 })).not.toThrow();
    expect(() => animateSlideFadeIn(view)).not.toThrow();
    expect(() => animateScaleSpring(view, 0.92)).not.toThrow();
    expect(() => animateTapBounce(view)).not.toThrow();
    expect(() => animateCrossfadeScaleIn(view)).not.toThrow();

    const onEnd = vi.fn();
    animateSharedHeroOut(view, { x: 0, y: 0, width: 50, height: 50 }, view, 220, onEnd);
    expect(onEnd).toHaveBeenCalledTimes(1);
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

  it('performs FLIP shared-element entrance via post(Runnable) with Material 3 Emphasized Decelerate', () => {
    const target = createMockAndroidView({ x: 100, y: 200, width: 400, height: 400 });
    const fromRect = { x: 20, y: 900, width: 100, height: 100 };

    animateSharedHeroIn({ nativeElement: { android: target } }, fromRect, 300);
    expect(target.post).toHaveBeenCalledTimes(1);
    expect(target._state().alpha).toBe(0);

    // Execute posted layout runnable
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

    // End action restores centered pivot for subsequent play/pause scale animations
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
    // 700px delta minus 32dp * 2.5 scale = 80px overlay downward slide
    expect(heroAnim?.translationY).toBe(620);
    expect(overlayAnim?.alpha).toBe(0);
    expect(overlayAnim?.translationY).toBe(80);

    // Firing withEndAction invokes onEnd once; subsequent safety timeout does not double-fire
    overlayAnim?.endAction?.run();
    vi.advanceTimersByTime(500);
    expect(onEnd).toHaveBeenCalledTimes(1);

    // Safety timer fires even if withEndAction is never called
    const onEndTimeout = vi.fn();
    animateSharedHeroOut(source, toRect, overlay, 220, onEndTimeout);
    vi.advanceTimersByTime(400);
    expect(onEndTimeout).toHaveBeenCalledTimes(1);
  });

  it('animates slide-fade-in, scale spring interpolators, and tap bounce', () => {
    const view = createMockAndroidView({ x: 0, y: 0, width: 200, height: 200 });

    animateSlideFadeIn(view, 20, 220);
    expect(view._state().alpha).toBe(0);
    expect(view._state().ty).toBe(50); // 20dp * 2.5 scale
    const slideAnim = view._animatorCalls.find((c) => c.started);
    expect(slideAnim?.alpha).toBe(1);
    expect(slideAnim?.translationY).toBe(0);
    expect(slideAnim?.duration).toBe(220);

    animateScaleSpring(view, 1.0, 260);
    expect(overshootArgs).toContain(1.1);

    animateScaleSpring(view, 0.92, 260);
    expect(pathInterpArgs).toContainEqual([0.2, 0.0, 0.0, 1.0]);

    animateTapBounce(view);
    expect(view._state().sx).toBeCloseTo(0.93);
    expect(view._state().sy).toBeCloseTo(0.93);
  });
});
