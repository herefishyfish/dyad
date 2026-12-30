import { Screen, isAndroid, isIOS } from '@nativescript/core';
import {
  DYAD_MOTION_DURATION,
  DYAD_MOTION_EASING,
  DYAD_MOTION_GESTURE,
  DyadEasingSpec,
} from '../../../../libs/ui/src/lib/motion/dyad-motion';

export interface ScreenRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface DismissDragVisuals {
  translateY: number;
  scale: number;
  alpha: number;
}

function getDensity(): number {
  try {
    const scale = Screen?.mainScreen?.scale;
    return typeof scale === 'number' && Number.isFinite(scale) && scale > 0 ? scale : 1;
  } catch {
    return 1;
  }
}

function unwrapNsView(viewOrEl: unknown): any | null {
  if (!viewOrEl || typeof viewOrEl !== 'object') {
    return null;
  }
  try {
    let current: any = viewOrEl;
    if ('nativeElement' in current && current.nativeElement) {
      current = current.nativeElement;
    }
    if (
      current &&
      typeof current === 'object' &&
      !('android' in current) &&
      !('ios' in current) &&
      !('nativeViewProtected' in current) &&
      'object' in current &&
      current.object
    ) {
      current = current.object;
    }
    return current && typeof current === 'object' ? current : null;
  } catch {
    return null;
  }
}

function unwrapAndroidView(viewOrEl: unknown): any | null {
  if (!isAndroid || !viewOrEl || typeof viewOrEl !== 'object') {
    return null;
  }
  try {
    const current = unwrapNsView(viewOrEl);
    if (!current) {
      return null;
    }
    if (current.android) {
      return current.android;
    }
    if (current.nativeViewProtected) {
      return current.nativeViewProtected;
    }
    if (current.nativeView) {
      return current.nativeView;
    }
    if (typeof current.getLocationOnScreen === 'function' && typeof current.animate === 'function') {
      return current;
    }
  } catch {
    return null;
  }
  return null;
}

function unwrapIOSAnimatableView(viewOrEl: unknown): any | null {
  if (!isIOS || !viewOrEl || typeof viewOrEl !== 'object') {
    return null;
  }
  const current = unwrapNsView(viewOrEl);
  if (current && typeof current.animate === 'function') {
    return current;
  }
  return null;
}

const cachedPathInterpolators = new WeakMap<Function, Map<string, any>>();
const cachedOvershootInterpolators = new WeakMap<Function, Map<number, any>>();
const cachedDecelerateInterpolators = new WeakMap<Function, any>();

function createPathInterpolator(easing: DyadEasingSpec): any | null {
  try {
    const [x1, y1, x2, y2] = easing.cubicBezier;
    const PathCtor = typeof android !== 'undefined' ? android?.view?.animation?.PathInterpolator : undefined;
    if (typeof PathCtor === 'function') {
      let byCurve = cachedPathInterpolators.get(PathCtor);
      if (!byCurve) {
        byCurve = new Map<string, any>();
        cachedPathInterpolators.set(PathCtor, byCurve);
      }
      const key = `${x1},${y1},${x2},${y2}`;
      const existing = byCurve.get(key);
      if (existing) {
        return existing;
      }
      const interp = new PathCtor(x1, y1, x2, y2);
      byCurve.set(key, interp);
      return interp;
    }
    const DecelCtor = typeof android !== 'undefined' ? android?.view?.animation?.DecelerateInterpolator : undefined;
    if (typeof DecelCtor === 'function') {
      const existing = cachedDecelerateInterpolators.get(DecelCtor);
      if (existing) {
        return existing;
      }
      const interp = new DecelCtor(2.0);
      cachedDecelerateInterpolators.set(DecelCtor, interp);
      return interp;
    }
  } catch {
    // Ignore on unsupported runtimes
  }
  return null;
}

function createEmphasizedDecelerate(): any | null {
  return createPathInterpolator(DYAD_MOTION_EASING.standard);
}

function createSnappyInterpolator(): any | null {
  return createPathInterpolator(DYAD_MOTION_EASING.snappy);
}

function createAccelerateInterpolator(): any | null {
  return createPathInterpolator(DYAD_MOTION_EASING.accelerate);
}

function createOvershootInterpolator(
  tension = DYAD_MOTION_EASING.spring.androidOvershootTension ?? 1.15
): any | null {
  try {
    const OvershootCtor =
      typeof android !== 'undefined' ? android?.view?.animation?.OvershootInterpolator : undefined;
    if (typeof OvershootCtor === 'function') {
      let byTension = cachedOvershootInterpolators.get(OvershootCtor);
      if (!byTension) {
        byTension = new Map<number, any>();
        cachedOvershootInterpolators.set(OvershootCtor, byTension);
      }
      const existing = byTension.get(tension);
      if (existing) {
        return existing;
      }
      const interp = new OvershootCtor(tension);
      byTension.set(tension, interp);
      return interp;
    }
  } catch {
    // Ignore on unsupported runtimes
  }
  return createEmphasizedDecelerate();
}

function createRunnable(fn: () => void): any | null {
  try {
    if (typeof java !== 'undefined' && java?.lang?.Runnable) {
      return new java.lang.Runnable({ run: fn });
    }
  } catch {
    // Ignore on unsupported runtimes
  }
  return null;
}

function centerPivot(nativeView: any): void {
  try {
    const w = Number(nativeView.getWidth?.() ?? 0);
    const h = Number(nativeView.getHeight?.() ?? 0);
    if (w > 0 && h > 0) {
      nativeView.setPivotX?.(w / 2);
      nativeView.setPivotY?.(h / 2);
    }
  } catch {
    // Ignore
  }
}

const activeAlphaAnimators = new WeakMap<object, any>();
const motionGenerations = new WeakMap<object, number>();
const activeDragViews = new WeakSet<object>();

function cancelAndroidAlphaAnimator(nativeView: any): void {
  if (!nativeView || typeof nativeView !== 'object') return;
  const prev = activeAlphaAnimators.get(nativeView);
  if (prev) {
    activeAlphaAnimators.delete(nativeView);
    try {
      prev.cancel?.();
    } catch {
      // Ignore
    }
  }
}

function nextMotionGeneration(nativeView: any): number {
  cancelAndroidAlphaAnimator(nativeView);
  if (!nativeView || typeof nativeView !== 'object') return 0;
  activeDragViews.delete(nativeView);
  const next = (motionGenerations.get(nativeView) ?? 0) + 1;
  motionGenerations.set(nativeView, next);
  return next;
}

function isMasonAndroidView(nativeView: any): boolean {
  try {
    const clsName = String(nativeView?.getClass?.()?.getName?.() ?? '');
    return clsName.startsWith('org.nativescript.mason.');
  } catch {
    return false;
  }
}

function createJavaFloatPair(from: number, to: number): any {
  const arrayCtor = Array as unknown as { create?: (type: string, len: number) => any };
  if (typeof arrayCtor.create === 'function') {
    const arr = arrayCtor.create('float', 2);
    arr[0] = from;
    arr[1] = to;
    return arr;
  }
  return [from, to];
}

/**
 * MasonKit Android views (`Scroll` / `View`) override `public void setAlpha(float)` to manage
 * `node.fade` (`Opacity.begin`). Android's `ViewPropertyAnimator.alpha()` calls package-private
 * `setAlphaNoInvalidation()`, bypassing `setAlpha(1.0f)` at completion and leaving `node.fade`
 * stuck at an intermediate dim value. On MasonKit views we therefore drive `alpha` via native
 * `ObjectAnimator.ofFloat(view, "alpha", ...)` which invokes `public setAlpha(float)` on every
 * frame and clears `node.fade = null` at `1.0f`.
 */
function applyAndroidAlphaAnimation(
  nativeView: any,
  anim: any,
  fromAlpha: number,
  toAlpha: number,
  durationMs: number,
  interp: any | null
): void {
  const ObjectAnimator = (globalThis as any)?.android?.animation?.ObjectAnimator;
  if (isMasonAndroidView(nativeView) && typeof ObjectAnimator?.ofFloat === 'function') {
    try {
      const alphaAnim = ObjectAnimator.ofFloat(
        nativeView,
        'alpha',
        createJavaFloatPair(fromAlpha, toAlpha)
      );
      alphaAnim.setDuration(durationMs);
      if (interp) {
        alphaAnim.setInterpolator(interp);
      }
      activeAlphaAnimators.set(nativeView, alphaAnim);
      alphaAnim.start();
      return;
    } catch {
      // Fall back to ViewPropertyAnimator
    }
  }
  anim.alpha(toAlpha);
}

/**
 * Guarantees that an entrance/recovery animation lands on its exact resting visual state
 * (`alpha = 1`, `translation = 0`, `scale = targetScale`) via `withEndAction` plus a
 * generation-guarded fallback timer so interrupted/rapid transitions never leave views dimmed.
 */
function attachMotionSettleGuard(
  nativeView: any,
  anim: any,
  gen: number,
  durationMs: number,
  settle: () => void
): void {
  let settled = false;
  let guardTimer: ReturnType<typeof setTimeout> | null = null;
  const runSettle = (): void => {
    if (settled) return;
    settled = true;
    if (guardTimer !== null) {
      clearTimeout(guardTimer);
      guardTimer = null;
    }
    if (nativeView && typeof nativeView === 'object' && motionGenerations.get(nativeView) !== gen) {
      return;
    }
    try {
      settle();
    } catch {
      // Ignore on detached views
    }
  };
  const endRunnable = createRunnable(runSettle);
  if (endRunnable && typeof anim?.withEndAction === 'function') {
    anim.withEndAction(endRunnable);
  }
  guardTimer = setTimeout(runSettle, Math.max(0, durationMs) + 90);
}

/**
 * Computes soft rubber-band resistance for overscrolling past a boundary (e.g. upward pull on sheet).
 */
export function computeRubberBandOffset(offsetDip: number, maxDip = 28): number {
  if (!Number.isFinite(offsetDip) || offsetDip === 0) {
    return 0;
  }
  const sign = offsetDip < 0 ? -1 : 1;
  const abs = Math.abs(offsetDip);
  const damped = (abs * maxDip) / (abs + maxDip * 2.5);
  return sign * Math.round(damped * 10) / 10;
}

/**
 * Computes progressive sheet dismiss visuals (translateY, subtle scale-down, alpha)
 * with rubber-band resistance if pulled upward.
 */
export function computeDismissDragVisuals(deltaYDip: number): DismissDragVisuals {
  if (!Number.isFinite(deltaYDip)) {
    return { translateY: 0, scale: 1, alpha: 1 };
  }
  if (deltaYDip < 0) {
    return {
      translateY: computeRubberBandOffset(deltaYDip, 22),
      scale: 1,
      alpha: 1,
    };
  }
  const clamped = Math.max(0, deltaYDip);
  const progress = Math.min(1, clamped / 340);
  return {
    translateY: clamped,
    scale: Number((1 - progress * 0.06).toFixed(4)),
    alpha: Number((1 - progress * 0.24).toFixed(4)),
  };
}

/**
 * Velocity-aware decision for vertical swipe-to-dismiss on full-screen sheets.
 * `velocityYDpPerMs` is positive downward (DIPs per millisecond).
 */
export function shouldDismissSheet(deltaYDip: number, velocityYDpPerMs = 0): boolean {
  if (!Number.isFinite(deltaYDip) || deltaYDip <= 0) {
    return false;
  }
  if (deltaYDip >= DYAD_MOTION_GESTURE.swipeDismissThresholdDp) {
    return true;
  }
  return (
    deltaYDip >= 36 &&
    Number.isFinite(velocityYDpPerMs) &&
    velocityYDpPerMs >= DYAD_MOTION_GESTURE.swipeVelocityThreshold
  );
}

/**
 * Velocity-aware decision for horizontal track-skip gestures (Now Playing & Mini Player).
 * `velocityXDpPerMs` is negative for left swipes (next) and positive for right swipes (previous).
 */
export function resolveTrackSwipeDirection(
  deltaXDip: number,
  velocityXDpPerMs = 0,
  thresholdDp: number = DYAD_MOTION_GESTURE.swipeTrackThresholdDp
): 'next' | 'previous' | null {
  if (!Number.isFinite(deltaXDip)) {
    return null;
  }
  const vel = Number.isFinite(velocityXDpPerMs) ? velocityXDpPerMs : 0;
  const flickDist = Math.max(24, Math.round(thresholdDp * 0.5));
  const velThreshold = DYAD_MOTION_GESTURE.swipeVelocityThreshold;

  if (deltaXDip <= -thresholdDp || (deltaXDip <= -flickDist && vel <= -velThreshold)) {
    return 'next';
  }
  if (deltaXDip >= thresholdDp || (deltaXDip >= flickDist && vel >= velThreshold)) {
    return 'previous';
  }
  return null;
}

/**
 * Measures the screen-space bounding rectangle (in physical pixels) of a NativeScript view,
 * Angular ElementRef, tap event target, or raw android.view.View.
 */
export function measureNativeRect(viewOrEl: unknown): ScreenRect | null {
  const nativeView = unwrapAndroidView(viewOrEl);
  if (!nativeView) {
    return null;
  }
  try {
    const width = Number(nativeView.getWidth?.() ?? 0);
    const height = Number(nativeView.getHeight?.() ?? 0);
    if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
      return null;
    }
    const loc =
      typeof (Array as any).create === 'function' ? (Array as any).create('int', 2) : [0, 0];
    nativeView.getLocationOnScreen(loc);
    const x = Number(loc[0] ?? 0);
    const y = Number(loc[1] ?? 0);
    if (!Number.isFinite(x) || !Number.isFinite(y)) {
      return null;
    }
    return { x, y, width, height };
  } catch {
    return null;
  }
}

/**
 * FLIP shared-element entrance animation:
 * Posts onto the Android UI layout queue to measure the target's final screen rect,
 * inverts translation/scale back to `fromRect`, and animates smoothly to identity
 * with Dyad's standard emphasized decelerate curve (`[0.2, 0, 0, 1]`).
 */
export function animateSharedHeroIn(
  targetEl: unknown,
  fromRect: ScreenRect | null | undefined,
  durationMs: number = DYAD_MOTION_DURATION.sheet
): void {
  const nativeView = unwrapAndroidView(targetEl);
  if (!nativeView) {
    const iosView = unwrapIOSAnimatableView(targetEl);
    if (iosView) {
      animateCrossfadeScaleIn(iosView, Math.min(durationMs, DYAD_MOTION_DURATION.screen), 1.0);
    }
    return;
  }
  if (!fromRect || fromRect.width <= 0 || fromRect.height <= 0) {
    animateCrossfadeScaleIn(targetEl, Math.min(durationMs, DYAD_MOTION_DURATION.normal), 1.0);
    return;
  }

  let ran = false;
  const runFlip = (): void => {
    if (ran) return;
    ran = true;
    try {
      nativeView.animate?.()?.cancel?.();
      nativeView.setAlpha?.(1);
      const toRect = measureNativeRect(nativeView);
      if (!toRect || toRect.width <= 0 || toRect.height <= 0) {
        return;
      }

      const sx = Math.max(0.05, fromRect.width / toRect.width);
      const sy = Math.max(0.05, fromRect.height / toRect.height);
      const dx = fromRect.x - toRect.x;
      const dy = fromRect.y - toRect.y;

      nativeView.setPivotX?.(0);
      nativeView.setPivotY?.(0);
      nativeView.setTranslationX?.(dx);
      nativeView.setTranslationY?.(dy);
      nativeView.setScaleX?.(sx);
      nativeView.setScaleY?.(sy);

      const anim = nativeView
        .animate()
        .translationX(0)
        .translationY(0)
        .scaleX(1)
        .scaleY(1)
        .setDuration(durationMs);

      const interp = createEmphasizedDecelerate();
      if (interp) {
        anim.setInterpolator(interp);
      }

      const endRunnable = createRunnable(() => centerPivot(nativeView));
      if (endRunnable && typeof anim.withEndAction === 'function') {
        anim.withEndAction(endRunnable);
      }
      anim.start();
    } catch {
      try {
        nativeView.setAlpha?.(1);
        nativeView.setTranslationX?.(0);
        nativeView.setTranslationY?.(0);
        nativeView.setScaleX?.(1);
        nativeView.setScaleY?.(1);
      } catch {
        // Ignore
      }
    }
  };

  try {
    nativeView.setAlpha?.(0);
    const runnable = createRunnable(runFlip);
    if (runnable && typeof nativeView.post === 'function') {
      nativeView.post(runnable);
      setTimeout(() => {
        if (!ran) {
          runFlip();
        }
      }, 90);
    } else {
      runFlip();
    }
  } catch {
    runFlip();
  }
}

/**
 * Reverse-FLIP shared-element exit animation:
 * Animates the hero artwork back toward `toRect` while sliding/fading the overlay down.
 * Calls `onEnd` exactly once via `withEndAction` plus a `setTimeout` safety guard.
 */
export function animateSharedHeroOut(
  sourceEl: unknown,
  toRect: ScreenRect | null | undefined,
  overlayEl: unknown,
  durationMs: number = DYAD_MOTION_DURATION.normal,
  onEnd?: () => void
): void {
  let finished = false;
  let guardTimer: ReturnType<typeof setTimeout> | null = null;
  const done = (): void => {
    if (finished) return;
    finished = true;
    if (guardTimer !== null) {
      clearTimeout(guardTimer);
      guardTimer = null;
    }
    onEnd?.();
  };

  if (!isAndroid) {
    const iosOverlay = unwrapIOSAnimatableView(overlayEl);
    if (iosOverlay) {
      guardTimer = setTimeout(done, durationMs + 100);
      Promise.resolve(
        iosOverlay.animate({
          opacity: 0,
          translate: { x: 0, y: 36 },
          duration: durationMs,
          curve: DYAD_MOTION_EASING.accelerate.nsCurve,
        })
      )
        .catch(() => undefined)
        .then(done);
      return;
    }
    done();
    return;
  }

  const sourceView = unwrapAndroidView(sourceEl);
  const overlayView = unwrapAndroidView(overlayEl);
  if (!sourceView && !overlayView) {
    done();
    return;
  }

  try {
    guardTimer = setTimeout(done, durationMs + 120);
    const interp = createEmphasizedDecelerate();
    const overlaySlidePx = overlayView ? Math.round(32 * getDensity()) : 0;

    let heroAnimated = false;
    if (sourceView && toRect && toRect.width > 0 && toRect.height > 0) {
      try {
        const curScaleX = Number(sourceView.getScaleX?.() ?? 1) || 1;
        const curScaleY = Number(sourceView.getScaleY?.() ?? 1) || 1;
        const before = measureNativeRect(sourceView);

        sourceView.animate?.()?.cancel?.();
        sourceView.setPivotX?.(0);
        sourceView.setPivotY?.(0);
        sourceView.setScaleX?.(1);
        sourceView.setScaleY?.(1);
        sourceView.setTranslationX?.(0);
        sourceView.setTranslationY?.(0);

        const base = measureNativeRect(sourceView);
        if (before && base && base.width > 0 && base.height > 0) {
          sourceView.setTranslationX?.(before.x - base.x);
          sourceView.setTranslationY?.(before.y - base.y);
          sourceView.setScaleX?.(curScaleX);
          sourceView.setScaleY?.(curScaleY);

          const targetDx = toRect.x - base.x;
          const targetDy = toRect.y - base.y - overlaySlidePx;
          const targetSx = Math.max(0.05, toRect.width / base.width);
          const targetSy = Math.max(0.05, toRect.height / base.height);

          const heroAnim = sourceView
            .animate()
            .translationX(targetDx)
            .translationY(targetDy)
            .scaleX(targetSx)
            .scaleY(targetSy)
            .setDuration(durationMs);
          if (interp) {
            heroAnim.setInterpolator(interp);
          }
          if (!overlayView) {
            const endRunnable = createRunnable(done);
            if (endRunnable && typeof heroAnim.withEndAction === 'function') {
              heroAnim.withEndAction(endRunnable);
            }
          }
          heroAnim.start();
          heroAnimated = true;
        }
      } catch {
        // Fall through to overlay fade-out
      }
    }

    if (overlayView) {
      nextMotionGeneration(overlayView);
      overlayView.animate?.()?.cancel?.();
      const isMasonOverlay = isMasonAndroidView(overlayView);
      const overlayAnim = isMasonOverlay
        ? overlayView.animate().translationY(overlaySlidePx).setDuration(durationMs)
        : overlayView.animate().alpha(0).translationY(overlaySlidePx).setDuration(durationMs);
      if (interp) {
        overlayAnim.setInterpolator(interp);
      }
      const endRunnable = createRunnable(done);
      if (endRunnable && typeof overlayAnim.withEndAction === 'function') {
        overlayAnim.withEndAction(endRunnable);
      }
      overlayAnim.start();
    } else if (!heroAnimated) {
      done();
    }
  } catch {
    done();
  }
}

/**
 * Smooth hardware-accelerated fade + vertical slide entrance (alpha 0->1, translationY -> 0).
 */
export function animateSlideFadeIn(
  el: unknown,
  fromOffsetDp = 20,
  durationMs: number = DYAD_MOTION_DURATION.normal
): void {
  const nativeView = unwrapAndroidView(el);
  if (!nativeView) {
    const iosView = unwrapIOSAnimatableView(el);
    if (iosView) {
      try {
        iosView.opacity = 0;
        iosView.translateY = fromOffsetDp;
        void iosView.animate({
          opacity: 1,
          translate: { x: 0, y: 0 },
          duration: durationMs,
          curve: DYAD_MOTION_EASING.standard.nsCurve,
        });
      } catch {
        // Ignore
      }
    }
    return;
  }
  try {
    const gen = nextMotionGeneration(nativeView);
    const offsetPx = fromOffsetDp * getDensity();
    const isMason = isMasonAndroidView(nativeView);
    nativeView.animate?.()?.cancel?.();
    if (isMason) {
      // MasonKit's setAlpha(0<a<1) allocates a full-screen Canvas.saveLayer + calls parent.invalidate()
      // on every frame. Keep alpha=1 and animate pure RenderNode GPU translationY for true 90Hz butter.
      nativeView.setAlpha?.(1);
    } else {
      nativeView.setAlpha?.(0);
    }
    nativeView.setTranslationY?.(offsetPx);

    const anim = nativeView.animate().translationY(0).setDuration(durationMs);
    const interp = createEmphasizedDecelerate();
    if (interp) {
      anim.setInterpolator(interp);
    }
    if (!isMason) {
      anim.alpha(1);
    }
    attachMotionSettleGuard(nativeView, anim, gen, durationMs, () => {
      nativeView.setAlpha?.(1);
      nativeView.setTranslationY?.(0);
    });
    anim.start();
  } catch {
    try {
      nativeView.setAlpha?.(1);
      nativeView.setTranslationY?.(0);
    } catch {
      // Ignore
    }
  }
}

/**
 * Crisp accelerated slide-fade exit (alpha -> 0, translationY -> toOffsetDp).
 * Calls `onEnd` exactly once.
 */
export function animateSlideFadeOut(
  el: unknown,
  toOffsetDp = 24,
  durationMs: number = DYAD_MOTION_DURATION.fast,
  onEnd?: () => void
): void {
  let finished = false;
  let guardTimer: ReturnType<typeof setTimeout> | null = null;
  const done = (): void => {
    if (finished) return;
    finished = true;
    if (guardTimer !== null) {
      clearTimeout(guardTimer);
      guardTimer = null;
    }
    onEnd?.();
  };

  const nativeView = unwrapAndroidView(el);
  if (!nativeView) {
    const iosView = unwrapIOSAnimatableView(el);
    if (iosView) {
      guardTimer = setTimeout(done, durationMs + 80);
      Promise.resolve(
        iosView.animate({
          opacity: 0,
          translate: { x: 0, y: toOffsetDp },
          duration: durationMs,
          curve: DYAD_MOTION_EASING.accelerate.nsCurve,
        })
      )
        .catch(() => undefined)
        .then(done);
      return;
    }
    done();
    return;
  }

  try {
    nextMotionGeneration(nativeView);
    guardTimer = setTimeout(done, durationMs + 90);
    const offsetPx = toOffsetDp * getDensity();
    nativeView.animate?.()?.cancel?.();
    const anim = nativeView.animate().translationY(offsetPx).setDuration(durationMs);
    const interp = createAccelerateInterpolator();
    if (interp) {
      anim.setInterpolator(interp);
    }
    const startAlpha = Number(nativeView.getAlpha?.() ?? 1);
    applyAndroidAlphaAnimation(
      nativeView,
      anim,
      Number.isFinite(startAlpha) ? startAlpha : 1,
      0,
      durationMs,
      interp
    );
    const endRunnable = createRunnable(done);
    if (endRunnable && typeof anim.withEndAction === 'function') {
      anim.withEndAction(endRunnable);
    }
    anim.start();
  } catch {
    done();
  }
}

/**
 * Snappy active-pill indicator reveal (scaleX 0.72 -> 1.0, alpha 0.35 -> 1.0)
 * for bottom navigation active pill and segmented library tabs.
 */
export function animatePillIndicatorIn(
  el: unknown,
  durationMs: number = DYAD_MOTION_DURATION.fast
): void {
  const nativeView = unwrapAndroidView(el);
  if (!nativeView) {
    const iosView = unwrapIOSAnimatableView(el);
    if (iosView) {
      try {
        iosView.opacity = 0.35;
        iosView.scaleX = 0.72;
        void iosView.animate({
          opacity: 1,
          scale: { x: 1, y: 1 },
          duration: durationMs,
          curve: DYAD_MOTION_EASING.snappy.nsCurve,
        });
      } catch {
        // Ignore
      }
    }
    return;
  }
  try {
    const gen = nextMotionGeneration(nativeView);
    centerPivot(nativeView);
    nativeView.animate?.()?.cancel?.();
    nativeView.setAlpha?.(0.35);
    nativeView.setScaleX?.(0.72);
    const anim = nativeView.animate().scaleX(1).setDuration(durationMs);
    const interp = createSnappyInterpolator();
    if (interp) {
      anim.setInterpolator(interp);
    }
    applyAndroidAlphaAnimation(nativeView, anim, 0.35, 1, durationMs, interp);
    attachMotionSettleGuard(nativeView, anim, gen, durationMs, () => {
      nativeView.setAlpha?.(1);
      nativeView.setScaleX?.(1);
    });
    anim.start();
  } catch {
    try {
      nativeView.setAlpha?.(1);
      nativeView.setScaleX?.(1);
    } catch {
      // Ignore
    }
  }
}

/**
 * Smooth crossfade + subtle scale entrance for view swaps (e.g., Lyrics <-> Cover toggle).
 */
export function animateCrossfadeScaleIn(
  el: unknown,
  durationMs: number = DYAD_MOTION_DURATION.normal,
  targetScale = 1.0
): void {
  const nativeView = unwrapAndroidView(el);
  if (!nativeView) {
    const iosView = unwrapIOSAnimatableView(el);
    if (iosView) {
      try {
        const startScale = Math.max(0.85, targetScale * 0.94);
        iosView.opacity = 0;
        iosView.scaleX = startScale;
        iosView.scaleY = startScale;
        void iosView.animate({
          opacity: 1,
          scale: { x: targetScale, y: targetScale },
          duration: durationMs,
          curve: DYAD_MOTION_EASING.standard.nsCurve,
        });
      } catch {
        // Ignore
      }
    }
    return;
  }
  try {
    const gen = nextMotionGeneration(nativeView);
    const isMason = isMasonAndroidView(nativeView);
    centerPivot(nativeView);
    const startScale = Math.max(0.85, targetScale * 0.94);
    nativeView.animate?.()?.cancel?.();
    if (isMason) {
      nativeView.setAlpha?.(1);
    } else {
      nativeView.setAlpha?.(0);
    }
    nativeView.setScaleX?.(startScale);
    nativeView.setScaleY?.(startScale);

    const anim = nativeView
      .animate()
      .scaleX(targetScale)
      .scaleY(targetScale)
      .setDuration(durationMs);
    const interp = createEmphasizedDecelerate();
    if (interp) {
      anim.setInterpolator(interp);
    }
    if (!isMason) {
      anim.alpha(1);
    }
    attachMotionSettleGuard(nativeView, anim, gen, durationMs, () => {
      nativeView.setAlpha?.(1);
      nativeView.setScaleX?.(targetScale);
      nativeView.setScaleY?.(targetScale);
    });
    anim.start();
  } catch {
    try {
      nativeView.setAlpha?.(1);
      nativeView.setScaleX?.(targetScale);
      nativeView.setScaleY?.(targetScale);
    } catch {
      // Ignore
    }
  }
}

/**
 * Smooth scale animation around center pivot.
 * Uses Dyad spring overshoot tension (1.15) when scaling up to >= 1.0, and
 * standard emphasized decelerate (`[0.2, 0, 0, 1]`) when scaling down.
 */
export function animateScaleSpring(
  el: unknown,
  targetScale: number,
  durationMs: number = DYAD_MOTION_DURATION.screen
): void {
  const nativeView = unwrapAndroidView(el);
  if (!nativeView) {
    const iosView = unwrapIOSAnimatableView(el);
    if (iosView) {
      try {
        void iosView.animate({
          scale: { x: targetScale, y: targetScale },
          duration: durationMs,
          curve: targetScale >= 1.0 ? DYAD_MOTION_EASING.spring.nsCurve : DYAD_MOTION_EASING.standard.nsCurve,
        });
      } catch {
        // Ignore
      }
    }
    return;
  }
  try {
    centerPivot(nativeView);
    nativeView.animate?.()?.cancel?.();
    const anim = nativeView.animate().scaleX(targetScale).scaleY(targetScale).setDuration(durationMs);
    const interp =
      targetScale >= 1.0
        ? createOvershootInterpolator(DYAD_MOTION_EASING.spring.androidOvershootTension ?? 1.15)
        : createEmphasizedDecelerate();
    if (interp) {
      anim.setInterpolator(interp);
    }
    anim.start();
  } catch {
    // Ignore
  }
}

/**
 * Tactile 0.92 -> 1.0 micro-bounce feedback on button/icon taps (`150ms` spring).
 */
export function animateTapBounce(el: unknown): void {
  const pressScale = DYAD_MOTION_GESTURE.pressIconScale;
  const nativeView = unwrapAndroidView(el);
  if (!nativeView) {
    const iosView = unwrapIOSAnimatableView(el);
    if (iosView) {
      try {
        iosView.scaleX = pressScale;
        iosView.scaleY = pressScale;
        void iosView.animate({
          scale: { x: 1, y: 1 },
          duration: DYAD_MOTION_DURATION.fast,
          curve: DYAD_MOTION_EASING.spring.nsCurve,
        });
      } catch {
        // Ignore
      }
    }
    return;
  }
  try {
    centerPivot(nativeView);
    nativeView.animate?.()?.cancel?.();
    nativeView.setScaleX?.(pressScale);
    nativeView.setScaleY?.(pressScale);
    const anim = nativeView
      .animate()
      .scaleX(1)
      .scaleY(1)
      .setDuration(DYAD_MOTION_DURATION.fast);
    const interp = createOvershootInterpolator(DYAD_MOTION_EASING.spring.androidOvershootTension ?? 1.15);
    if (interp) {
      anim.setInterpolator(interp);
    }
    anim.start();
  } catch {
    try {
      nativeView.setScaleX?.(1);
      nativeView.setScaleY?.(1);
    } catch {
      // Ignore
    }
  }
}

/**
 * Subtle tactile micro-press (`0.97 -> 1.0`, `120ms` snappy ease-out) for list rows and album cards.
 */
export function animateRowTap(el: unknown): void {
  const rowScale = 0.97;
  const nativeView = unwrapAndroidView(el);
  if (!nativeView) {
    const iosView = unwrapIOSAnimatableView(el);
    if (iosView) {
      try {
        iosView.scaleX = rowScale;
        iosView.scaleY = rowScale;
        void iosView.animate({
          scale: { x: 1, y: 1 },
          duration: DYAD_MOTION_DURATION.micro,
          curve: DYAD_MOTION_EASING.snappy.nsCurve,
        });
      } catch {
        // Ignore
      }
    }
    return;
  }
  try {
    centerPivot(nativeView);
    nativeView.animate?.()?.cancel?.();
    nativeView.setScaleX?.(rowScale);
    nativeView.setScaleY?.(rowScale);
    const anim = nativeView
      .animate()
      .scaleX(1)
      .scaleY(1)
      .setDuration(DYAD_MOTION_DURATION.micro);
    const interp = createSnappyInterpolator();
    if (interp) {
      anim.setInterpolator(interp);
    }
    anim.start();
  } catch {
    try {
      nativeView.setScaleX?.(1);
      nativeView.setScaleY?.(1);
    } catch {
      // Ignore
    }
  }
}

/**
 * Applies immediate finger-following drag transforms (in DIPs) during a pan gesture.
 */
export function setNativeDragTransform(
  el: unknown,
  dxDip: number,
  dyDip: number,
  rotationDeg = 0,
  alpha = 1,
  scale = 1
): void {
  const nativeView = unwrapAndroidView(el);
  if (!nativeView) {
    const iosView = unwrapIOSAnimatableView(el);
    if (iosView) {
      try {
        iosView.translateX = dxDip;
        iosView.translateY = dyDip;
        iosView.rotate = rotationDeg;
        iosView.scaleX = scale;
        iosView.scaleY = scale;
        iosView.opacity = Math.max(0.1, Math.min(1, alpha));
      } catch {
        // Ignore
      }
    }
    return;
  }
  try {
    const density = getDensity();
    // Only cancel running animators and compute center pivot ONCE at drag start —
    // avoids 4+ JNI calls and animator churn on every 90Hz ACTION_MOVE frame.
    if (!activeDragViews.has(nativeView)) {
      nextMotionGeneration(nativeView);
      activeDragViews.add(nativeView);
      nativeView.animate?.()?.cancel?.();
      centerPivot(nativeView);
    }
    nativeView.setTranslationX?.(dxDip * density);
    nativeView.setTranslationY?.(dyDip * density);
    if (rotationDeg !== 0) {
      nativeView.setRotation?.(rotationDeg);
    }
    nativeView.setScaleX?.(scale);
    nativeView.setScaleY?.(scale);
    const clampedAlpha = Math.max(0.1, Math.min(1, alpha));
    // Skip redundant setAlpha(1) on MasonKit views during drag to avoid Opacity/invalidate work
    if (!isMasonAndroidView(nativeView) || clampedAlpha < 0.999) {
      nativeView.setAlpha?.(clampedAlpha);
    }
  } catch {
    // Ignore
  }
}

/**
 * Springs a view smoothly back to its resting identity transform after a cancelled drag.
 */
export function animateSnapBack(
  el: unknown,
  durationMs: number = DYAD_MOTION_DURATION.normal,
  targetScale = 1.0
): void {
  const nativeView = unwrapAndroidView(el);
  if (!nativeView) {
    const iosView = unwrapIOSAnimatableView(el);
    if (iosView) {
      try {
        void iosView.animate({
          translate: { x: 0, y: 0 },
          rotate: 0,
          opacity: 1,
          scale: { x: targetScale, y: targetScale },
          duration: durationMs,
          curve: DYAD_MOTION_EASING.standard.nsCurve,
        });
      } catch {
        // Ignore
      }
    }
    return;
  }
  try {
    const gen = nextMotionGeneration(nativeView);
    const startAlpha = Number(nativeView.getAlpha?.() ?? 1);
    centerPivot(nativeView);
    nativeView.animate?.()?.cancel?.();
    const anim = nativeView
      .animate()
      .translationX(0)
      .translationY(0)
      .rotation(0)
      .scaleX(targetScale)
      .scaleY(targetScale)
      .setDuration(durationMs);
    const interp = createEmphasizedDecelerate();
    if (interp) {
      anim.setInterpolator(interp);
    }
    applyAndroidAlphaAnimation(
      nativeView,
      anim,
      Number.isFinite(startAlpha) ? startAlpha : 1,
      1,
      durationMs,
      interp
    );
    attachMotionSettleGuard(nativeView, anim, gen, durationMs, () => {
      nativeView.setTranslationX?.(0);
      nativeView.setTranslationY?.(0);
      nativeView.setRotation?.(0);
      nativeView.setAlpha?.(1);
      nativeView.setScaleX?.(targetScale);
      nativeView.setScaleY?.(targetScale);
    });
    anim.start();
  } catch {
    try {
      nativeView.setTranslationX?.(0);
      nativeView.setTranslationY?.(0);
      nativeView.setRotation?.(0);
      nativeView.setAlpha?.(1);
      nativeView.setScaleX?.(targetScale);
      nativeView.setScaleY?.(targetScale);
    } catch {
      // Ignore
    }
  }
}

/**
 * Animated horizontal track change transition with optional paired metadata choreography:
 * Glides the current artwork (and optional title/artist group) out in the swipe direction,
 * commits the track change, snaps to the opposite edge, and slides the incoming track smoothly into center.
 */
export function animateTrackSwipeTransition(
  el: unknown,
  direction: 'next' | 'previous',
  onCommit: () => void,
  distanceDip = 120,
  durationOutMs: number = DYAD_MOTION_DURATION.micro,
  durationInMs: number = DYAD_MOTION_DURATION.normal,
  targetScale = 1.0,
  pairedMetaEl?: unknown
): void {
  const nativeView = unwrapAndroidView(el);
  const metaView = pairedMetaEl ? unwrapAndroidView(pairedMetaEl) : null;

  if (!nativeView) {
    const iosView = unwrapIOSAnimatableView(el);
    if (iosView) {
      const exitX = direction === 'next' ? -distanceDip : distanceDip;
      const enterX = (direction === 'next' ? distanceDip : -distanceDip) * 0.65;
      Promise.resolve(
        iosView.animate({
          translate: { x: exitX, y: 0 },
          rotate: direction === 'next' ? -3.5 : 3.5,
          opacity: 0.12,
          duration: durationOutMs,
          curve: DYAD_MOTION_EASING.accelerate.nsCurve,
        })
      )
        .catch(() => undefined)
        .then(() => {
          try {
            onCommit();
          } catch {
            // Ignore
          }
          try {
            iosView.translateX = enterX;
            iosView.rotate = 0;
            iosView.opacity = 0.15;
            iosView.scaleX = targetScale * 0.96;
            iosView.scaleY = targetScale * 0.96;
            void iosView.animate({
              translate: { x: 0, y: 0 },
              opacity: 1,
              scale: { x: targetScale, y: targetScale },
              duration: durationInMs,
              curve: DYAD_MOTION_EASING.standard.nsCurve,
            });
          } catch {
            // Ignore
          }
        });
      return;
    }
    onCommit();
    return;
  }

  let committed = false;
  const commitAndSlideIn = (): void => {
    if (committed) return;
    committed = true;
    try {
      onCommit();
    } catch {
      // Ignore callback error
    }
    try {
      const density = getDensity();
      const enterOffsetPx = (direction === 'next' ? distanceDip : -distanceDip) * density * 0.68;
      const inGen = nextMotionGeneration(nativeView);
      nativeView.animate?.()?.cancel?.();
      centerPivot(nativeView);
      nativeView.setTranslationX?.(enterOffsetPx);
      nativeView.setTranslationY?.(0);
      nativeView.setRotation?.(0);
      nativeView.setAlpha?.(0.15);
      nativeView.setScaleX?.(targetScale * 0.96);
      nativeView.setScaleY?.(targetScale * 0.96);

      const inAnim = nativeView
        .animate()
        .translationX(0)
        .scaleX(targetScale)
        .scaleY(targetScale)
        .setDuration(durationInMs);
      const interp = createEmphasizedDecelerate();
      if (interp) {
        inAnim.setInterpolator(interp);
      }
      applyAndroidAlphaAnimation(nativeView, inAnim, 0.15, 1, durationInMs, interp);
      attachMotionSettleGuard(nativeView, inAnim, inGen, durationInMs, () => {
        nativeView.setTranslationX?.(0);
        nativeView.setTranslationY?.(0);
        nativeView.setRotation?.(0);
        nativeView.setAlpha?.(1);
        nativeView.setScaleX?.(targetScale);
        nativeView.setScaleY?.(targetScale);
      });
      inAnim.start();

      if (metaView) {
        const metaDur = Math.min(DYAD_MOTION_DURATION.screen, durationInMs + 20);
        const metaGen = nextMotionGeneration(metaView);
        const metaEnterPx = (direction === 'next' ? distanceDip : -distanceDip) * density * 0.24;
        metaView.animate?.()?.cancel?.();
        metaView.setTranslationX?.(metaEnterPx);
        metaView.setAlpha?.(0);
        const metaIn = metaView.animate().translationX(0).setDuration(metaDur);
        if (interp) {
          metaIn.setInterpolator(interp);
        }
        applyAndroidAlphaAnimation(metaView, metaIn, 0, 1, metaDur, interp);
        attachMotionSettleGuard(metaView, metaIn, metaGen, metaDur, () => {
          metaView.setTranslationX?.(0);
          metaView.setAlpha?.(1);
        });
        metaIn.start();
      }
    } catch {
      try {
        nativeView.setTranslationX?.(0);
        nativeView.setRotation?.(0);
        nativeView.setAlpha?.(1);
        nativeView.setScaleX?.(targetScale);
        nativeView.setScaleY?.(targetScale);
        if (metaView) {
          metaView.setTranslationX?.(0);
          metaView.setAlpha?.(1);
        }
      } catch {
        // Ignore
      }
    }
  };

  try {
    const density = getDensity();
    const exitPx = (direction === 'next' ? -distanceDip : distanceDip) * density;
    const exitRot = direction === 'next' ? -3.5 : 3.5;
    nextMotionGeneration(nativeView);
    nativeView.animate?.()?.cancel?.();
    centerPivot(nativeView);
    const outAnim = nativeView
      .animate()
      .translationX(exitPx)
      .rotation(exitRot)
      .setDuration(durationOutMs);
    const outInterp = createAccelerateInterpolator() ?? createEmphasizedDecelerate();
    if (outInterp) {
      outAnim.setInterpolator(outInterp);
    }
    const startAlpha = Number(nativeView.getAlpha?.() ?? 1);
    applyAndroidAlphaAnimation(
      nativeView,
      outAnim,
      Number.isFinite(startAlpha) ? startAlpha : 1,
      0.1,
      durationOutMs,
      outInterp
    );

    if (metaView) {
      const metaExitPx = exitPx * 0.28;
      nextMotionGeneration(metaView);
      metaView.animate?.()?.cancel?.();
      const metaOut = metaView.animate().translationX(metaExitPx).setDuration(durationOutMs);
      if (outInterp) {
        metaOut.setInterpolator(outInterp);
      }
      const metaStartAlpha = Number(metaView.getAlpha?.() ?? 1);
      applyAndroidAlphaAnimation(
        metaView,
        metaOut,
        Number.isFinite(metaStartAlpha) ? metaStartAlpha : 1,
        0,
        durationOutMs,
        outInterp
      );
      metaOut.start();
    }

    const runnable = createRunnable(commitAndSlideIn);
    if (runnable && typeof outAnim.withEndAction === 'function') {
      outAnim.withEndAction(runnable);
      setTimeout(commitAndSlideIn, durationOutMs + 80);
    } else {
      setTimeout(commitAndSlideIn, durationOutMs);
    }
    outAnim.start();
  } catch {
    commitAndSlideIn();
  }
}
