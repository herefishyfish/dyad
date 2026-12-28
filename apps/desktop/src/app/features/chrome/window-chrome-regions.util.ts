import type { DragRect } from '@dyad/core';

export interface MeasuredViewLike {
  getLocationInWindow?: () => { x: number; y: number } | undefined;
  nativeViewProtected?: { ActualWidth?: number; ActualHeight?: number };
  nativeView?: { ActualWidth?: number; ActualHeight?: number };
}

export interface StandardTitleBarRegionOptions {
  /** Fallback vertical offset (DIPs) when dragRect is unavailable (e.g. notification bar height). */
  topY?: number;
  /** Right-side horizontal padding (DIPs) outside `<dp-window-controls>` (e.g. 8 DIPs for Highlights / Now Playing). */
  rightInsetDip?: number;
  /** Minimum right-side width (DIPs) reserved as passthrough even when maximize button is hidden (e.g. Cover Player actions). */
  rightReserveDip?: number;
}

const WINDOW_CONTROL_BUTTON_WIDTH = 46;

export function measureViewRectDip(view?: MeasuredViewLike | null): DragRect | null {
  if (!view) {
    return null;
  }
  try {
    const loc = view.getLocationInWindow?.();
    const nv = view.nativeViewProtected ?? view.nativeView;
    const width = Number(nv?.ActualWidth ?? 0);
    const height = Number(nv?.ActualHeight ?? 0);
    if (
      loc &&
      Number.isFinite(loc.x) &&
      Number.isFinite(loc.y) &&
      Number.isFinite(width) &&
      Number.isFinite(height) &&
      width > 0 &&
      height > 0
    ) {
      return {
        x: Math.max(0, Math.round(loc.x)),
        y: Math.max(0, Math.round(loc.y)),
        width: Math.round(width),
        height: Math.round(height),
      };
    }
  } catch {
    // Ignore native measurement errors before layout completes
  }
  return null;
}

export function buildStandardTitleBarRegions(
  clientWidth: number,
  headerHeight: number,
  dragRect: DragRect | null,
  hasMaximizeButton: boolean,
  options?: StandardTitleBarRegionOptions,
): { drag: DragRect[]; passthrough: DragRect[]; maximize: DragRect[] } {
  const safeWidth = Math.max(0, Math.round(clientWidth));
  const safeHeight = Math.max(0, Math.round(headerHeight));
  const topY =
    dragRect && Number.isFinite(dragRect.y)
      ? Math.max(0, Math.round(dragRect.y))
      : Math.max(0, Math.round(options?.topY ?? 0));
  const rightInset = Math.max(0, Math.round(options?.rightInsetDip ?? 0));
  const rightReserve = Math.max(0, Math.round(options?.rightReserveDip ?? 0));

  const maxWidth = WINDOW_CONTROL_BUTTON_WIDTH;
  const closeWidth = WINDOW_CONTROL_BUTTON_WIDTH;
  const controlsRight = Math.max(0, safeWidth - rightInset);
  const closeX = Math.max(0, controlsRight - closeWidth);
  const maxX = Math.max(0, controlsRight - (maxWidth + closeWidth));

  const maximize: DragRect[] =
    hasMaximizeButton && controlsRight >= maxWidth + closeWidth && safeHeight > 0
      ? [{ x: maxX, y: topY, width: maxWidth, height: safeHeight }]
      : [];

  // Clamp drag region so it can never overlap the maximize button, close button, or reserved right actions.
  const rightLimit = hasMaximizeButton
    ? Math.max(0, Math.min(maxX, safeWidth - rightReserve))
    : rightReserve > 0
      ? Math.max(0, safeWidth - rightReserve)
      : closeX;

  let clampedDrag: DragRect | null = null;
  if (dragRect && dragRect.width > 0 && dragRect.height > 0) {
    const dragX = Math.max(0, Math.min(safeWidth, Math.round(dragRect.x)));
    const dragWidth = Math.max(0, Math.min(Math.round(dragRect.width), rightLimit - dragX));
    const dragHeight = Math.max(0, Math.round(dragRect.height));
    if (dragWidth > 0 && dragHeight > 0) {
      clampedDrag = { x: dragX, y: topY, width: dragWidth, height: dragHeight };
    }
  } else if (rightReserve > 0 && safeHeight > 0 && rightLimit > 0) {
    // Fallback strip for auto-hiding headers (e.g. Cover Player) before first layout measurement.
    clampedDrag = { x: 0, y: topY, width: rightLimit, height: safeHeight };
  }

  const drag: DragRect[] = clampedDrag ? [clampedDrag] : [];
  const passthrough: DragRect[] = [];

  if (clampedDrag && safeHeight > 0) {
    if (clampedDrag.x > 0) {
      passthrough.push({ x: 0, y: topY, width: clampedDrag.x, height: safeHeight });
    }
    const dragRight = clampedDrag.x + clampedDrag.width;
    if (hasMaximizeButton) {
      if (maxX > dragRight) {
        passthrough.push({ x: dragRight, y: topY, width: maxX - dragRight, height: safeHeight });
      }
      if (safeWidth > closeX) {
        passthrough.push({ x: closeX, y: topY, width: safeWidth - closeX, height: safeHeight });
      }
    } else if (safeWidth > dragRight) {
      passthrough.push({ x: dragRight, y: topY, width: safeWidth - dragRight, height: safeHeight });
    }
  }

  return { drag, passthrough, maximize };
}
