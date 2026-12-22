export interface ElementRectLike {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface MasonPointerEventLike {
  pointerId?: number;
  clientX?: number;
  clientY?: number;
  pageX?: number;
  pageY?: number;
  offsetX?: number;
  offsetY?: number;
  button?: number;
  buttons?: number;
  deltaY?: number;
  currentTarget?: any;
  target?: any;
  object?: any;
  preventDefault?: () => void;
  stopPropagation?: () => void;
}

/**
 * Measures a MasonKit ViewBase / NativeScript View or standard DOM element in DIPs / CSS pixels.
 */
export function measureElementRect(el: any): ElementRectLike {
  if (!el) {
    return { left: 0, top: 0, width: 0, height: 0 };
  }

  if (typeof el.getBoundingClientRect === 'function') {
    const r = el.getBoundingClientRect();
    if (r && Number.isFinite(r.width) && Number.isFinite(r.height)) {
      return {
        left: r.left ?? 0,
        top: r.top ?? 0,
        width: r.width ?? 0,
        height: r.height ?? 0,
      };
    }
  }

  let left = 0;
  let top = 0;
  if (typeof el.getLocationInWindow === 'function') {
    const loc = el.getLocationInWindow();
    if (loc) {
      left = loc.x ?? 0;
      top = loc.y ?? 0;
    }
  }

  if (typeof el._getCurrentLayoutBounds === 'function') {
    const b = el._getCurrentLayoutBounds();
    if (b) {
      const width = Math.max(0, (b.right ?? 0) - (b.left ?? 0));
      const height = Math.max(0, (b.bottom ?? 0) - (b.top ?? 0));
      if (width > 0 || height > 0) {
        return {
          left: left || b.left || 0,
          top: top || b.top || 0,
          width,
          height,
        };
      }
    }
  }

  const width =
    (typeof el.clientWidth === 'number' && el.clientWidth > 0 ? el.clientWidth : 0) ||
    (typeof el.getActualSize === 'function' ? el.getActualSize()?.width ?? 0 : 0) ||
    (typeof el.getMeasuredWidth === 'function' ? el.getMeasuredWidth() : 0) ||
    0;

  const height =
    (typeof el.clientHeight === 'number' && el.clientHeight > 0 ? el.clientHeight : 0) ||
    (typeof el.getActualSize === 'function' ? el.getActualSize()?.height ?? 0 : 0) ||
    (typeof el.getMeasuredHeight === 'function' ? el.getMeasuredHeight() : 0) ||
    0;

  return { left, top, width, height };
}

export function trySetPointerCapture(el: any, pointerId: number | undefined): void {
  if (pointerId === undefined || !el) {
    return;
  }
  try {
    if (typeof el.setPointerCapture === 'function') {
      el.setPointerCapture(pointerId);
    }
  } catch {
    // Ignore capture errors on synthetic or non-active pointers.
  }
}

export function tryReleasePointerCapture(el: any, pointerId: number | undefined): void {
  if (pointerId === undefined || !el) {
    return;
  }
  try {
    if (typeof el.releasePointerCapture === 'function') {
      el.releasePointerCapture(pointerId);
    }
  } catch {
    // Ignore release errors when capture was already released.
  }
}

export function isSecondaryMouseButton(event: MasonPointerEventLike | null | undefined): boolean {
  return event?.button === 2;
}

export function getPointerClientPoint(event: MasonPointerEventLike | null | undefined): { x: number; y: number } {
  return {
    x: event?.clientX ?? event?.pageX ?? 0,
    y: event?.clientY ?? event?.pageY ?? 0,
  };
}
