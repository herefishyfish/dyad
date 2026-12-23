import { Screen, isAndroid } from '@nativescript/core';

export interface ScreenRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

function getDensity(): number {
  try {
    const scale = Screen?.mainScreen?.scale;
    return typeof scale === 'number' && Number.isFinite(scale) && scale > 0 ? scale : 1;
  } catch {
    return 1;
  }
}

function unwrapAndroidView(viewOrEl: unknown): any | null {
  if (!isAndroid || !viewOrEl || typeof viewOrEl !== 'object') {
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
      !('nativeViewProtected' in current) &&
      'object' in current &&
      current.object
    ) {
      current = current.object;
    }
    if (!current || typeof current !== 'object') {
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

function createEmphasizedDecelerate(): any | null {
  try {
    if (typeof android !== 'undefined' && android?.view?.animation?.PathInterpolator) {
      return new android.view.animation.PathInterpolator(0.2, 0.0, 0.0, 1.0);
    }
    if (typeof android !== 'undefined' && android?.view?.animation?.DecelerateInterpolator) {
      return new android.view.animation.DecelerateInterpolator(2.0);
    }
  } catch {
    // Ignore on unsupported runtimes
  }
  return null;
}

function createOvershootInterpolator(tension = 1.1): any | null {
  try {
    if (typeof android !== 'undefined' && android?.view?.animation?.OvershootInterpolator) {
      return new android.view.animation.OvershootInterpolator(tension);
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
 * with Material 3 Emphasized Decelerate easing.
 */
export function animateSharedHeroIn(
  targetEl: unknown,
  fromRect: ScreenRect | null | undefined,
  durationMs = 300
): void {
  const nativeView = unwrapAndroidView(targetEl);
  if (!nativeView) {
    return;
  }
  if (!fromRect || fromRect.width <= 0 || fromRect.height <= 0) {
    animateCrossfadeScaleIn(targetEl, Math.min(durationMs, 240), 1.0);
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
      // Safety guard in case post() is dropped on detach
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
  durationMs = 220,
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
      overlayView.animate?.()?.cancel?.();
      const overlayAnim = overlayView
        .animate()
        .alpha(0)
        .translationY(overlaySlidePx)
        .setDuration(durationMs);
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
export function animateSlideFadeIn(el: unknown, fromOffsetDp = 20, durationMs = 220): void {
  const nativeView = unwrapAndroidView(el);
  if (!nativeView) {
    return;
  }
  try {
    const offsetPx = fromOffsetDp * getDensity();
    nativeView.animate?.()?.cancel?.();
    nativeView.setAlpha?.(0);
    nativeView.setTranslationY?.(offsetPx);

    const anim = nativeView.animate().alpha(1).translationY(0).setDuration(durationMs);
    const interp = createEmphasizedDecelerate();
    if (interp) {
      anim.setInterpolator(interp);
    }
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
 * Smooth crossfade + subtle scale entrance for view swaps (e.g., Lyrics <-> Cover toggle).
 */
export function animateCrossfadeScaleIn(el: unknown, durationMs = 200, targetScale = 1.0): void {
  const nativeView = unwrapAndroidView(el);
  if (!nativeView) {
    return;
  }
  try {
    centerPivot(nativeView);
    const startScale = Math.max(0.85, targetScale * 0.94);
    nativeView.animate?.()?.cancel?.();
    nativeView.setAlpha?.(0);
    nativeView.setScaleX?.(startScale);
    nativeView.setScaleY?.(startScale);

    const anim = nativeView
      .animate()
      .alpha(1)
      .scaleX(targetScale)
      .scaleY(targetScale)
      .setDuration(durationMs);
    const interp = createEmphasizedDecelerate();
    if (interp) {
      anim.setInterpolator(interp);
    }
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
 * Uses OvershootInterpolator(1.1) when scaling up to >= 1.0, and
 * PathInterpolator(0.2, 0, 0, 1) when scaling down.
 */
export function animateScaleSpring(el: unknown, targetScale: number, durationMs = 260): void {
  const nativeView = unwrapAndroidView(el);
  if (!nativeView) {
    return;
  }
  try {
    centerPivot(nativeView);
    nativeView.animate?.()?.cancel?.();
    const anim = nativeView.animate().scaleX(targetScale).scaleY(targetScale).setDuration(durationMs);
    const interp = targetScale >= 1.0 ? createOvershootInterpolator(1.1) : createEmphasizedDecelerate();
    if (interp) {
      anim.setInterpolator(interp);
    }
    anim.start();
  } catch {
    // Ignore
  }
}

/**
 * Tactile 0.93 -> 1.0 micro-bounce feedback on tap.
 */
export function animateTapBounce(el: unknown): void {
  const nativeView = unwrapAndroidView(el);
  if (!nativeView) {
    return;
  }
  try {
    centerPivot(nativeView);
    nativeView.animate?.()?.cancel?.();
    nativeView.setScaleX?.(0.93);
    nativeView.setScaleY?.(0.93);
    const anim = nativeView.animate().scaleX(1).scaleY(1).setDuration(180);
    const interp = createOvershootInterpolator(1.5);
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
  alpha = 1
): void {
  const nativeView = unwrapAndroidView(el);
  if (!nativeView) {
    return;
  }
  try {
    const density = getDensity();
    nativeView.animate?.()?.cancel?.();
    centerPivot(nativeView);
    nativeView.setTranslationX?.(dxDip * density);
    nativeView.setTranslationY?.(dyDip * density);
    nativeView.setRotation?.(rotationDeg);
    nativeView.setAlpha?.(Math.max(0.1, Math.min(1, alpha)));
  } catch {
    // Ignore
  }
}

/**
 * Springs a view smoothly back to its resting identity transform after a cancelled drag.
 */
export function animateSnapBack(el: unknown, durationMs = 220, targetScale = 1.0): void {
  const nativeView = unwrapAndroidView(el);
  if (!nativeView) {
    return;
  }
  try {
    centerPivot(nativeView);
    nativeView.animate?.()?.cancel?.();
    const anim = nativeView
      .animate()
      .translationX(0)
      .translationY(0)
      .rotation(0)
      .alpha(1)
      .scaleX(targetScale)
      .scaleY(targetScale)
      .setDuration(durationMs);
    const interp = createEmphasizedDecelerate();
    if (interp) {
      anim.setInterpolator(interp);
    }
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
 * Animated horizontal track change transition:
 * Glides the current artwork/content out in the swipe direction, commits the track change,
 * snaps to the opposite edge, and slides the incoming track smoothly into center.
 */
export function animateTrackSwipeTransition(
  el: unknown,
  direction: 'next' | 'previous',
  onCommit: () => void,
  distanceDip = 120,
  durationOutMs = 140,
  durationInMs = 230,
  targetScale = 1.0
): void {
  const nativeView = unwrapAndroidView(el);
  if (!nativeView) {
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
      const enterOffsetPx = (direction === 'next' ? distanceDip : -distanceDip) * density * 0.7;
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
        .alpha(1)
        .scaleX(targetScale)
        .scaleY(targetScale)
        .setDuration(durationInMs);
      const interp = createEmphasizedDecelerate();
      if (interp) {
        inAnim.setInterpolator(interp);
      }
      inAnim.start();
    } catch {
      try {
        nativeView.setTranslationX?.(0);
        nativeView.setRotation?.(0);
        nativeView.setAlpha?.(1);
        nativeView.setScaleX?.(targetScale);
        nativeView.setScaleY?.(targetScale);
      } catch {
        // Ignore
      }
    }
  };

  try {
    const density = getDensity();
    const exitPx = (direction === 'next' ? -distanceDip : distanceDip) * density;
    const exitRot = direction === 'next' ? -4 : 4;
    nativeView.animate?.()?.cancel?.();
    centerPivot(nativeView);
    const outAnim = nativeView
      .animate()
      .translationX(exitPx)
      .rotation(exitRot)
      .alpha(0.1)
      .setDuration(durationOutMs);
    const interp = createEmphasizedDecelerate();
    if (interp) {
      outAnim.setInterpolator(interp);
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
