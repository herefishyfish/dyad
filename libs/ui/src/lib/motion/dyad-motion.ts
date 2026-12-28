/**
 * Unified Dyad Motion System (Desktop WinUI 3 Storyboards, Mobile Android/iOS, Web WAAPI/CSS).
 *
 * Design Principles:
 *  - Snappy micro-interactions: 120-160ms
 *  - Screen / panel / sheet transitions: 220-300ms (hard ceiling 320ms — zero sluggish fades)
 *  - GPU-composited properties ONLY: `opacity`, `translate`, `scale`, `rotate`
 *    (NEVER animate `width`, `height`, `padding`, or `margin` — avoids WinUI dependent
 *    animations & browser layout thrashing)
 *  - WinUI 3 Storyboard Safety: On NativeScript Windows, `_xamlEasing` maps named string
 *    curves (`'easeOut'`, `'easeIn'`, `'easeInOut'`, `'spring'`) to cached native XAML
 *    `CubicEase` / `BackEase` objects, whereas custom cubic-bezier objects fall back to
 *    linear. Every Dyad curve therefore pairs a `cubicBezier` / `css` tuple (Web & Mobile)
 *    with a guaranteed WinUI-safe `nsCurve`.
 */

export type DyadNsCurve = 'easeOut' | 'easeIn' | 'easeInOut' | 'spring';

export interface DyadEasingSpec {
  readonly name: string;
  readonly cubicBezier: readonly [number, number, number, number];
  readonly css: string;
  readonly nsCurve: DyadNsCurve;
  /** Optional Android OvershootInterpolator tension when using spring easing. */
  readonly androidOvershootTension?: number;
}

/** Snappy, unified duration scale in milliseconds (hard interactive ceiling: 320ms). */
export const DYAD_MOTION_DURATION = {
  instant: 80,
  micro: 120,
  fast: 150,
  normal: 220,
  screen: 260,
  sheet: 300,
  max: 320,
} as const;

export type DyadMotionDurationKey = keyof typeof DYAD_MOTION_DURATION;

/** Unified easing curves with native WinUI, Android/iOS, and Web representations. */
export const DYAD_MOTION_EASING = {
  /** Emphasized ease-out for screen/card/sheet entrances. */
  standard: {
    name: 'standard',
    cubicBezier: [0.2, 0.0, 0.0, 1.0],
    css: 'cubic-bezier(0.2, 0, 0, 1)',
    nsCurve: 'easeOut',
  },
  /** Smooth deceleration for drawers, modals, and settled reveals. */
  decelerate: {
    name: 'decelerate',
    cubicBezier: [0.0, 0.0, 0.2, 1.0],
    css: 'cubic-bezier(0, 0, 0.2, 1)',
    nsCurve: 'easeOut',
  },
  /** Crisp ease-in for fast exits and dismissals. */
  accelerate: {
    name: 'accelerate',
    cubicBezier: [0.3, 0.0, 1.0, 1.0],
    css: 'cubic-bezier(0.3, 0, 1, 1)',
    nsCurve: 'easeIn',
  },
  /** Snappy expo-out for micro-interactions, tabs, and hover/active states. */
  snappy: {
    name: 'snappy',
    cubicBezier: [0.22, 1.0, 0.36, 1.0],
    css: 'cubic-bezier(0.22, 1, 0.36, 1)',
    nsCurve: 'easeOut',
  },
  /** Symmetric ease-in-out for state toggles and reversible transitions. */
  smooth: {
    name: 'smooth',
    cubicBezier: [0.4, 0.0, 0.2, 1.0],
    css: 'cubic-bezier(0.4, 0, 0.2, 1)',
    nsCurve: 'easeInOut',
  },
  /** Subtle spring overshoot for play button bounce, love pop, and hero settle. */
  spring: {
    name: 'spring',
    cubicBezier: [0.34, 1.4, 0.64, 1.0],
    css: 'cubic-bezier(0.34, 1.4, 0.64, 1)',
    nsCurve: 'spring',
    androidOvershootTension: 1.15,
  },
} as const satisfies Record<string, DyadEasingSpec>;

export type DyadMotionEasingKey = keyof typeof DYAD_MOTION_EASING;

/** Shared gesture & micro-interaction physics constants (in DIPs / ratios). */
export const DYAD_MOTION_GESTURE = {
  pressScale: 0.96,
  pressIconScale: 0.92,
  hoverLiftY: -2,
  enterTranslateY: 10,
  panelTranslateY: 6,
  drawerSlidePx: 28,
  modalScaleFrom: 0.96,
  swipeTrackThresholdDp: 56,
  swipeDismissThresholdDp: 84,
  swipeVelocityThreshold: 0.45,
} as const;

export type DyadEntrancePreset =
  | 'micro'
  | 'crossfade'
  | 'panel'
  | 'screen'
  | 'modal'
  | 'drawer-right'
  | 'drawer-bottom'
  | 'sheet';

export interface DyadPresetConfig {
  readonly duration: number;
  readonly easing: DyadEasingSpec;
  readonly fromOpacity: number;
  readonly fromX: number;
  readonly fromY: number;
  readonly fromScale: number;
}

export const DYAD_MOTION_PRESETS: Readonly<Record<DyadEntrancePreset, DyadPresetConfig>> = {
  micro: {
    duration: DYAD_MOTION_DURATION.micro,
    easing: DYAD_MOTION_EASING.snappy,
    fromOpacity: 0,
    fromX: 0,
    fromY: 0,
    fromScale: 0.97,
  },
  crossfade: {
    duration: DYAD_MOTION_DURATION.fast,
    easing: DYAD_MOTION_EASING.snappy,
    fromOpacity: 0,
    fromX: 0,
    fromY: DYAD_MOTION_GESTURE.panelTranslateY,
    fromScale: 1,
  },
  panel: {
    duration: DYAD_MOTION_DURATION.normal,
    easing: DYAD_MOTION_EASING.standard,
    fromOpacity: 0,
    fromX: 0,
    fromY: DYAD_MOTION_GESTURE.panelTranslateY,
    fromScale: 1,
  },
  screen: {
    duration: DYAD_MOTION_DURATION.screen,
    easing: DYAD_MOTION_EASING.standard,
    fromOpacity: 0,
    fromX: 0,
    fromY: DYAD_MOTION_GESTURE.enterTranslateY,
    fromScale: 1,
  },
  modal: {
    duration: DYAD_MOTION_DURATION.normal,
    easing: DYAD_MOTION_EASING.snappy,
    fromOpacity: 0,
    fromX: 0,
    fromY: 8,
    fromScale: DYAD_MOTION_GESTURE.modalScaleFrom,
  },
  'drawer-right': {
    duration: DYAD_MOTION_DURATION.screen,
    easing: DYAD_MOTION_EASING.decelerate,
    fromOpacity: 0,
    fromX: DYAD_MOTION_GESTURE.drawerSlidePx,
    fromY: 0,
    fromScale: 1,
  },
  'drawer-bottom': {
    duration: DYAD_MOTION_DURATION.screen,
    easing: DYAD_MOTION_EASING.decelerate,
    fromOpacity: 0,
    fromX: 0,
    fromY: DYAD_MOTION_GESTURE.drawerSlidePx,
    fromScale: 1,
  },
  sheet: {
    duration: DYAD_MOTION_DURATION.sheet,
    easing: DYAD_MOTION_EASING.standard,
    fromOpacity: 0,
    fromX: 0,
    fromY: 32,
    fromScale: 1,
  },
};

/** Emits Web CSS custom properties for motion durations and easing curves. */
export function buildDyadMotionCssTokens(): Record<string, string> {
  return {
    '--dp-duration-instant': `${DYAD_MOTION_DURATION.instant}ms`,
    '--dp-duration-micro': `${DYAD_MOTION_DURATION.micro}ms`,
    '--dp-duration-fast': `${DYAD_MOTION_DURATION.fast}ms`,
    '--dp-duration-normal': `${DYAD_MOTION_DURATION.normal}ms`,
    '--dp-duration-screen': `${DYAD_MOTION_DURATION.screen}ms`,
    '--dp-duration-sheet': `${DYAD_MOTION_DURATION.sheet}ms`,
    '--dp-ease-standard': DYAD_MOTION_EASING.standard.css,
    '--dp-ease-decelerate': DYAD_MOTION_EASING.decelerate.css,
    '--dp-ease-accelerate': DYAD_MOTION_EASING.accelerate.css,
    '--dp-ease-snappy': DYAD_MOTION_EASING.snappy.css,
    '--dp-ease-smooth': DYAD_MOTION_EASING.smooth.css,
    '--dp-ease-spring': DYAD_MOTION_EASING.spring.css,
  };
}

export interface DyadMotionHandle {
  readonly cancel: () => void;
  readonly finished: Promise<void>;
}

const NOOP_HANDLE: DyadMotionHandle = {
  cancel: () => undefined,
  finished: Promise.resolve(),
};

interface NsAnimatableViewLike {
  opacity?: number;
  translateX?: number;
  translateY?: number;
  scaleX?: number;
  scaleY?: number;
  animate: (definition: {
    opacity?: number;
    translate?: { x: number; y: number };
    scale?: { x: number; y: number };
    duration?: number;
    curve?: DyadNsCurve;
  }) => Promise<void> & { cancel?: () => void };
}

interface DomAnimatableElementLike {
  nodeType: number;
  style?: {
    opacity?: string;
    transform?: string;
  };
  animate: (
    keyframes: Array<{ opacity?: number; transform?: string }>,
    options: { duration: number; easing: string; fill?: 'both' | 'forwards' | 'backwards' | 'none' },
  ) => {
    cancel?: () => void;
    finished?: Promise<unknown>;
  };
}

const activeCancelByTarget = new WeakMap<object, () => void>();

/** Returns true when the Web host requests reduced motion. Safe on native & Node. */
export function prefersReducedMotion(): boolean {
  try {
    if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
      return Boolean(window.matchMedia('(prefers-reduced-motion: reduce)')?.matches);
    }
  } catch {
    // Ignore on non-browser runtimes
  }
  return false;
}

/**
 * Unwraps an Angular ElementRef, NativeScript event payload (`{ object }`),
 * NativeScript View, or DOM HTMLElement into the underlying animatable target.
 */
export function unwrapMotionTarget(target: unknown): object | null {
  if (!target || typeof target !== 'object') {
    return null;
  }
  let current: any = target;
  if ('nativeElement' in current && current.nativeElement) {
    current = current.nativeElement;
  }
  if (current && typeof current === 'object' && 'object' in current && current.object && !('animate' in current)) {
    current = current.object;
  }
  return current && typeof current === 'object' ? current : null;
}

function isDomElement(el: any): el is DomAnimatableElementLike {
  return Boolean(el && typeof el.nodeType === 'number' && typeof el.animate === 'function');
}

function isNsView(el: any): el is NsAnimatableViewLike {
  return Boolean(el && typeof el.nodeType !== 'number' && typeof el.animate === 'function');
}

function registerActive(target: object, cancel: () => void): void {
  const prev = activeCancelByTarget.get(target);
  if (prev) {
    try {
      prev();
    } catch {
      // Ignore cancel errors from detached views
    }
  }
  activeCancelByTarget.set(target, cancel);
}

function clearActive(target: object, cancel: () => void): void {
  if (activeCancelByTarget.get(target) === cancel) {
    activeCancelByTarget.delete(target);
  }
}

function buildCssTransform(x: number, y: number, scale: number): string {
  const parts: string[] = [];
  if (x !== 0 || y !== 0) {
    parts.push(`translate3d(${x}px, ${y}px, 0)`);
  }
  if (scale !== 1) {
    parts.push(`scale(${scale})`);
  }
  return parts.length > 0 ? parts.join(' ') : 'none';
}

export interface DyadAnimateOptions {
  readonly duration?: number;
  readonly easing?: DyadEasingSpec;
  readonly fromX?: number;
  readonly fromY?: number;
  readonly fromScale?: number;
  readonly fromOpacity?: number;
  /**
   * When true, applies initial transform/opacity synchronously then starts the
   * animation on the next animation frame so initial mount/layout finishes before
   * the animation clock begins (prevents frame-0 stalls on MasonKit Windows).
   */
  readonly deferFrame?: boolean;
  readonly onComplete?: () => void;
}

function scheduleNextFrame(cb: () => void): () => void {
  if (typeof requestAnimationFrame === 'function') {
    const id = requestAnimationFrame(cb);
    return () => {
      if (typeof cancelAnimationFrame === 'function') {
        cancelAnimationFrame(id);
      }
    };
  }
  const timer = setTimeout(cb, 0);
  return () => clearTimeout(timer);
}

/**
 * Runs a GPU-composited entrance animation (`opacity` + `translate` + `scale` only).
 * Automatically cancels any previous in-flight animation on the same element so rapid
 * tab/route switches stay crisp with zero flicker or buildup.
 */
export function animateDyadEntrance(
  target: unknown,
  preset: DyadEntrancePreset = 'panel',
  options?: DyadAnimateOptions,
): DyadMotionHandle {
  const el = unwrapMotionTarget(target);
  if (!el) {
    options?.onComplete?.();
    return NOOP_HANDLE;
  }

  const base = DYAD_MOTION_PRESETS[preset];
  const duration = Math.min(DYAD_MOTION_DURATION.max, Math.max(0, options?.duration ?? base.duration));
  const easing = options?.easing ?? base.easing;
  const fromOpacity = options?.fromOpacity ?? base.fromOpacity;
  const fromX = options?.fromX ?? base.fromX;
  const fromY = options?.fromY ?? base.fromY;
  const fromScale = options?.fromScale ?? base.fromScale;

  if (prefersReducedMotion() || duration === 0) {
    if (isNsView(el)) {
      el.opacity = 1;
      el.translateX = 0;
      el.translateY = 0;
      el.scaleX = 1;
      el.scaleY = 1;
    } else if (isDomElement(el) && el.style) {
      el.style.opacity = '1';
      el.style.transform = '';
    }
    options?.onComplete?.();
    return NOOP_HANDLE;
  }

  if (isDomElement(el)) {
    try {
      const anim = el.animate(
        [
          { opacity: fromOpacity, transform: buildCssTransform(fromX, fromY, fromScale) },
          { opacity: 1, transform: 'translate3d(0, 0, 0) scale(1)' },
        ],
        { duration, easing: easing.css, fill: 'backwards' },
      );

      let cancelled = false;
      const cancel = () => {
        if (cancelled) return;
        cancelled = true;
        try {
          anim.cancel?.();
        } catch {
          // Ignore
        }
        clearActive(el, cancel);
      };
      registerActive(el, cancel);

      const finished = Promise.resolve(anim.finished)
        .catch(() => undefined)
        .then(() => {
          clearActive(el, cancel);
          if (!cancelled) {
            options?.onComplete?.();
          }
        });
      return { cancel, finished };
    } catch {
      options?.onComplete?.();
      return NOOP_HANDLE;
    }
  }

  if (isNsView(el)) {
    try {
      el.opacity = fromOpacity;
      if (fromX !== 0 || fromY !== 0) {
        el.translateX = fromX;
        el.translateY = fromY;
      }
      if (fromScale !== 1) {
        el.scaleX = fromScale;
        el.scaleY = fromScale;
      }

      const def: {
        opacity: number;
        translate?: { x: number; y: number };
        scale?: { x: number; y: number };
        duration: number;
        curve: DyadNsCurve;
      } = {
        opacity: 1,
        duration,
        curve: easing.nsCurve,
      };
      if (fromX !== 0 || fromY !== 0) {
        def.translate = { x: 0, y: 0 };
      }
      if (fromScale !== 1) {
        def.scale = { x: 1, y: 1 };
      }

      let cancelled = false;
      let cancelInner: (() => void) | null = null;
      let resolveFinished!: () => void;
      const finished = new Promise<void>((res) => {
        resolveFinished = res;
      });

      const cancel = () => {
        if (cancelled) return;
        cancelled = true;
        try {
          cancelInner?.();
        } catch {
          // Ignore
        }
        clearActive(el, cancel);
        resolveFinished();
      };
      registerActive(el, cancel);

      const startNative = () => {
        if (cancelled) return;
        try {
          const animPromise = el.animate(def);
          cancelInner = () => animPromise?.cancel?.();
          Promise.resolve(animPromise)
            .catch(() => undefined)
            .then(() => {
              clearActive(el, cancel);
              if (!cancelled) {
                el.opacity = 1;
                if (fromX !== 0 || fromY !== 0) {
                  el.translateX = 0;
                  el.translateY = 0;
                }
                if (fromScale !== 1) {
                  el.scaleX = 1;
                  el.scaleY = 1;
                }
                options?.onComplete?.();
              }
              resolveFinished();
            });
        } catch {
          el.opacity = 1;
          el.translateX = 0;
          el.translateY = 0;
          el.scaleX = 1;
          el.scaleY = 1;
          clearActive(el, cancel);
          if (!cancelled) {
            options?.onComplete?.();
          }
          resolveFinished();
        }
      };

      if (options?.deferFrame) {
        cancelInner = scheduleNextFrame(startNative);
      } else {
        startNative();
      }
      return { cancel, finished };
    } catch {
      el.opacity = 1;
      el.translateX = 0;
      el.translateY = 0;
      el.scaleX = 1;
      el.scaleY = 1;
      options?.onComplete?.();
      return NOOP_HANDLE;
    }
  }

  options?.onComplete?.();
  return NOOP_HANDLE;
}

/**
 * Runs a crisp GPU-composited exit animation (`accelerate` curve, fast duration).
 * Calls `onComplete` at most once.
 */
export function animateDyadExit(
  target: unknown,
  preset: DyadEntrancePreset = 'panel',
  options?: { readonly duration?: number; readonly onComplete?: () => void },
): DyadMotionHandle {
  const el = unwrapMotionTarget(target);
  if (!el || prefersReducedMotion()) {
    options?.onComplete?.();
    return NOOP_HANDLE;
  }

  const base = DYAD_MOTION_PRESETS[preset];
  const duration = Math.min(DYAD_MOTION_DURATION.normal, Math.max(0, options?.duration ?? DYAD_MOTION_DURATION.fast));
  const easing = DYAD_MOTION_EASING.accelerate;

  if (duration === 0) {
    options?.onComplete?.();
    return NOOP_HANDLE;
  }

  if (isDomElement(el)) {
    try {
      const anim = el.animate(
        [
          { opacity: 1, transform: 'translate3d(0, 0, 0) scale(1)' },
          { opacity: 0, transform: buildCssTransform(base.fromX, base.fromY, base.fromScale) },
        ],
        { duration, easing: easing.css, fill: 'forwards' },
      );
      let cancelled = false;
      const cancel = () => {
        if (cancelled) return;
        cancelled = true;
        try {
          anim.cancel?.();
        } catch {
          // Ignore
        }
        clearActive(el, cancel);
      };
      registerActive(el, cancel);
      const finished = Promise.resolve(anim.finished)
        .catch(() => undefined)
        .then(() => {
          clearActive(el, cancel);
          if (!cancelled) {
            options?.onComplete?.();
          }
        });
      return { cancel, finished };
    } catch {
      options?.onComplete?.();
      return NOOP_HANDLE;
    }
  }

  if (isNsView(el)) {
    try {
      const def: {
        opacity: number;
        translate?: { x: number; y: number };
        scale?: { x: number; y: number };
        duration: number;
        curve: DyadNsCurve;
      } = {
        opacity: 0,
        duration,
        curve: easing.nsCurve,
      };
      if (base.fromX !== 0 || base.fromY !== 0) {
        def.translate = { x: base.fromX, y: base.fromY };
      }
      if (base.fromScale !== 1) {
        def.scale = { x: base.fromScale, y: base.fromScale };
      }

      const animPromise = el.animate(def);
      let cancelled = false;
      const cancel = () => {
        if (cancelled) return;
        cancelled = true;
        try {
          animPromise?.cancel?.();
        } catch {
          // Ignore
        }
        clearActive(el, cancel);
      };
      registerActive(el, cancel);
      const finished = Promise.resolve(animPromise)
        .catch(() => undefined)
        .then(() => {
          clearActive(el, cancel);
          if (!cancelled) {
            options?.onComplete?.();
          }
        });
      return { cancel, finished };
    } catch {
      options?.onComplete?.();
      return NOOP_HANDLE;
    }
  }

  options?.onComplete?.();
  return NOOP_HANDLE;
}

/**
 * Tactile press micro-bounce (`scale -> 1.0`, 120ms spring).
 * GPU-composited transform only — safe on Desktop WinUI, Mobile, and Web.
 */
export function animateDyadPress(
  target: unknown,
  options?: { readonly scale?: number; readonly duration?: number },
): DyadMotionHandle {
  const scale = options?.scale ?? DYAD_MOTION_GESTURE.pressScale;
  const duration = options?.duration ?? DYAD_MOTION_DURATION.micro;
  return animateDyadEntrance(target, 'micro', {
    duration,
    easing: DYAD_MOTION_EASING.spring,
    fromOpacity: 1,
    fromX: 0,
    fromY: 0,
    fromScale: scale,
  });
}

/**
 * Snappy content/tab crossfade (`150ms`, subtle 6px vertical lift, zero layout shift).
 */
export function animateDyadCrossfade(
  target: unknown,
  options?: { readonly duration?: number; readonly fromY?: number },
): DyadMotionHandle {
  return animateDyadEntrance(target, 'crossfade', {
    duration: options?.duration ?? DYAD_MOTION_DURATION.fast,
    fromY: options?.fromY ?? DYAD_MOTION_GESTURE.panelTranslateY,
  });
}

/**
 * Pure cubic-bezier easing evaluator (`t` in `[0, 1]`) for custom gesture physics
 * and deterministic animation math tests.
 */
export function evaluateCubicBezier(t: number, x1: number, y1: number, x2: number, y2: number): number {
  const clamped = Math.max(0, Math.min(1, t));
  if (clamped === 0 || clamped === 1) return clamped;

  const sampleX = (u: number) => ((3 * (1 - u) * (1 - u) * x1 + 3 * (1 - u) * u * x2) * u) + u * u * u;
  const sampleY = (u: number) => ((3 * (1 - u) * (1 - u) * y1 + 3 * (1 - u) * u * y2) * u) + u * u * u;

  let lo = 0;
  let hi = 1;
  let u = clamped;
  for (let i = 0; i < 12; i++) {
    u = (lo + hi) * 0.5;
    const x = sampleX(u);
    if (Math.abs(x - clamped) < 1e-5) break;
    if (x < clamped) {
      lo = u;
    } else {
      hi = u;
    }
  }
  return sampleY(u);
}
