import { Injectable, computed, signal } from '@angular/core';
import { MasonPointerEventLike, getPointerClientPoint, isSecondaryMouseButton } from '../utils/mason-helpers';

export interface DpContextMenuItem {
  readonly id: string;
  readonly label?: string;
  readonly icon?: string;
  readonly checked?: boolean;
  readonly disabled?: boolean;
  readonly danger?: boolean;
  readonly divider?: boolean;
  readonly shortcut?: string;
  readonly submenu?: readonly DpContextMenuItem[];
  readonly action?: () => void;
}

export interface DpContextMenuOpenOptions {
  x: number;
  y: number;
  items: readonly DpContextMenuItem[];
  viewportWidth?: number;
  viewportHeight?: number;
  menuWidth?: number;
}

export interface DpContextMenuState {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly items: readonly DpContextMenuItem[];
  readonly viewportWidth: number;
  readonly viewportHeight: number;
}

export interface DpSubmenuState {
  readonly parentItemId: string;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly items: readonly DpContextMenuItem[];
}

const DEFAULT_MENU_WIDTH = 220;
const ESTIMATED_ITEM_HEIGHT = 32;
const ESTIMATED_DIVIDER_HEIGHT = 9;
const MENU_PADDING = 10;

export function estimateContextMenuHeight(items: readonly DpContextMenuItem[]): number {
  let height = MENU_PADDING;
  for (const item of items) {
    height += item.divider ? ESTIMATED_DIVIDER_HEIGHT : ESTIMATED_ITEM_HEIGHT;
  }
  return height;
}

/**
 * Clamps a popup context menu's `(x, y)` coordinates within the viewport bounds.
 */
export function clampMenuPosition(
  x: number,
  y: number,
  menuWidth: number,
  menuHeight: number,
  viewportWidth: number,
  viewportHeight: number,
  margin = 8,
): { x: number; y: number } {
  const safeViewportW = Math.max(menuWidth + margin * 2, viewportWidth || 1000);
  const safeViewportH = Math.max(menuHeight + margin * 2, viewportHeight || 650);

  let clampedX = Number.isFinite(x) ? x : margin;
  let clampedY = Number.isFinite(y) ? y : margin;

  if (clampedX + menuWidth + margin > safeViewportW) {
    clampedX = safeViewportW - menuWidth - margin;
  }
  if (clampedY + menuHeight + margin > safeViewportH) {
    clampedY = safeViewportH - menuHeight - margin;
  }

  return {
    x: Math.max(margin, Math.round(clampedX)),
    y: Math.max(margin, Math.round(clampedY)),
  };
}

@Injectable({ providedIn: 'root' })
export class DpContextMenuService {
  private readonly menuSignal = signal<DpContextMenuState | null>(null);
  private readonly submenuSignal = signal<DpSubmenuState | null>(null);

  readonly menu = this.menuSignal.asReadonly();
  readonly submenu = this.submenuSignal.asReadonly();
  readonly isOpen = computed<boolean>(() => this.menuSignal() !== null);

  open(options: DpContextMenuOpenOptions): void {
    if (!options.items || options.items.length === 0) {
      this.close();
      return;
    }

    const width = options.menuWidth ?? DEFAULT_MENU_WIDTH;
    const estHeight = estimateContextMenuHeight(options.items);
    const viewportWidth = options.viewportWidth ?? 1000;
    const viewportHeight = options.viewportHeight ?? 650;

    const pos = clampMenuPosition(options.x, options.y, width, estHeight, viewportWidth, viewportHeight);

    this.submenuSignal.set(null);
    this.menuSignal.set({
      x: pos.x,
      y: pos.y,
      width,
      items: options.items,
      viewportWidth,
      viewportHeight,
    });
  }

  /**
   * Opens the context menu on right-click (`pointerdown` / `pointerup` with `event.button === 2`),
   * matching MasonKit Windows right-click rules (#7).
   */
  openFromRightClick(
    event: MasonPointerEventLike,
    items: readonly DpContextMenuItem[],
    viewport?: { width: number; height: number },
  ): boolean {
    if (!isSecondaryMouseButton(event)) {
      return false;
    }
    event.preventDefault?.();
    event.stopPropagation?.();
    const point = getPointerClientPoint(event);
    this.open({
      x: point.x,
      y: point.y,
      items,
      viewportWidth: viewport?.width,
      viewportHeight: viewport?.height,
    });
    return true;
  }

  openSubmenu(item: DpContextMenuItem, itemIndex: number): void {
    const parent = this.menuSignal();
    if (!parent || !item.submenu || item.submenu.length === 0 || item.disabled) {
      this.submenuSignal.set(null);
      return;
    }

    const subWidth = DEFAULT_MENU_WIDTH;
    const subHeight = estimateContextMenuHeight(item.submenu);
    const anchorY = parent.y + MENU_PADDING / 2 + itemIndex * ESTIMATED_ITEM_HEIGHT;

    // Prefer opening to the right; flip to left if it would overflow viewport right edge
    const preferRightX = parent.x + parent.width - 4;
    const flipLeftX = parent.x - subWidth + 4;
    const rawX = preferRightX + subWidth + 8 <= parent.viewportWidth ? preferRightX : flipLeftX;

    const pos = clampMenuPosition(
      rawX,
      anchorY,
      subWidth,
      subHeight,
      parent.viewportWidth,
      parent.viewportHeight,
    );

    this.submenuSignal.set({
      parentItemId: item.id,
      x: pos.x,
      y: pos.y,
      width: subWidth,
      items: item.submenu,
    });
  }

  closeSubmenu(): void {
    this.submenuSignal.set(null);
  }

  selectItem(item: DpContextMenuItem, itemIndex = 0): boolean {
    if (item.disabled || item.divider) {
      return false;
    }
    if (item.submenu && item.submenu.length > 0) {
      this.openSubmenu(item, itemIndex);
      return false;
    }
    const action = item.action;
    this.close();
    action?.();
    return true;
  }

  close(): void {
    this.submenuSignal.set(null);
    this.menuSignal.set(null);
  }

  handleEscapeKey(): boolean {
    if (this.submenuSignal() !== null) {
      this.submenuSignal.set(null);
      return true;
    }
    if (this.menuSignal() !== null) {
      this.menuSignal.set(null);
      return true;
    }
    return false;
  }
}
