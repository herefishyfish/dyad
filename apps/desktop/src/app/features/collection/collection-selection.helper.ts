import { Signal, computed, signal } from '@angular/core';
import { MasonPointerEventLike, isSecondaryMouseButton } from '@dyad/ui';

/**
 * Wraps a computed signal so that while `active()` is `false` (hidden collection tab),
 * it returns its last cached value without re-evaluating `compute` or tracking upstream
 * dependencies. Immediately recomputes on activation (`active()` -> `true`).
 */
export function activeComputed<T>(
  active: Signal<boolean>,
  compute: () => T,
  initialValue: T,
): Signal<T> {
  let cached = initialValue;
  return computed<T>(() => {
    if (!active()) {
      return cached;
    }
    cached = compute();
    return cached;
  });
}

export interface CollectionPointerEventLike extends MasonPointerEventLike {
  ctrlKey?: boolean;
  metaKey?: boolean;
  shiftKey?: boolean;
  detail?: number;
}

export interface CollectionTotals {
  readonly trackCount: number;
  readonly totalDurationMs: number;
  readonly totalFileSizeBytes: number;
}

export function computeCollectionTotals(
  tracks: readonly { durationInMilliseconds: number; fileSizeInBytes: number }[],
): CollectionTotals {
  let totalDurationMs = 0;
  let totalFileSizeBytes = 0;
  for (const t of tracks) {
    totalDurationMs += Number.isFinite(t.durationInMilliseconds) ? t.durationInMilliseconds : 0;
    totalFileSizeBytes += Number.isFinite(t.fileSizeInBytes) ? t.fileSizeInBytes : 0;
  }
  return {
    trackCount: tracks.length,
    totalDurationMs,
    totalFileSizeBytes,
  };
}

/**
 * Shared single-click, Ctrl+click, Shift+click, and right-click selection model
 * for Artists, Genres, Albums, Tracks, Playlists, and Folders lists/grids.
 */
export class CollectionSelectionModel<K extends string | number = string> {
  private readonly selectedKeysSignal = signal<ReadonlySet<K>>(new Set<K>());
  private anchorIndex = -1;
  private lastTapKey: K | null = null;
  private lastTapTimestamp = 0;

  readonly selectedKeys = this.selectedKeysSignal.asReadonly();

  isSelected(key: K): boolean {
    return this.selectedKeysSignal().has(key);
  }

  hasSelection(): boolean {
    return this.selectedKeysSignal().size > 0;
  }

  count(): number {
    return this.selectedKeysSignal().size;
  }

  getSelectedKeys(): K[] {
    return Array.from(this.selectedKeysSignal());
  }

  clear(): void {
    this.selectedKeysSignal.set(new Set<K>());
    this.anchorIndex = -1;
  }

  setSelection(keys: readonly K[], anchorIndex = -1): void {
    this.selectedKeysSignal.set(new Set<K>(keys));
    this.anchorIndex = anchorIndex;
  }

  /**
   * Prunes keys that no longer exist in the current list while keeping surviving selections.
   */
  reconcile(validKeys: readonly K[]): void {
    const current = this.selectedKeysSignal();
    if (current.size === 0) return;
    const validSet = new Set<K>(validKeys);
    let changed = false;
    const next = new Set<K>();
    for (const key of current) {
      if (validSet.has(key)) {
        next.add(key);
      } else {
        changed = true;
      }
    }
    if (changed) {
      this.selectedKeysSignal.set(next);
    }
  }

  /**
   * Handles left-click selection with Ctrl/Meta toggle and Shift range support.
   * Returns `true` if this click qualifies as a double-click on the same item.
   */
  handleClick(
    orderedKeys: readonly K[],
    key: K,
    index: number,
    event?: CollectionPointerEventLike,
  ): { isDoubleClick: boolean } {
    if (event && isSecondaryMouseButton(event)) {
      return { isDoubleClick: false };
    }

    const ctrl = Boolean(event?.ctrlKey || event?.metaKey);
    const shift = Boolean(event?.shiftKey);

    if (shift && this.anchorIndex >= 0 && orderedKeys.length > 0) {
      const start = Math.max(0, Math.min(this.anchorIndex, index));
      const end = Math.min(orderedKeys.length - 1, Math.max(this.anchorIndex, index));
      const next = ctrl ? new Set<K>(this.selectedKeysSignal()) : new Set<K>();
      for (let i = start; i <= end; i++) {
        next.add(orderedKeys[i]);
      }
      this.selectedKeysSignal.set(next);
    } else if (ctrl) {
      const next = new Set<K>(this.selectedKeysSignal());
      if (next.has(key)) {
        next.delete(key);
      } else {
        next.add(key);
      }
      this.selectedKeysSignal.set(next);
      this.anchorIndex = index;
    } else {
      this.selectedKeysSignal.set(new Set<K>([key]));
      this.anchorIndex = index;
    }

    const now = Date.now();
    const isDoubleClick =
      !ctrl &&
      !shift &&
      (event?.detail === 2 || (this.lastTapKey === key && now - this.lastTapTimestamp <= 400));

    this.lastTapKey = isDoubleClick ? null : key;
    this.lastTapTimestamp = isDoubleClick ? 0 : now;

    return { isDoubleClick };
  }

  /**
   * Ensures a right-clicked item is selected without discarding an existing multi-selection
   * that already includes the target item.
   */
  ensureSelectedForContextMenu(key: K, index: number): void {
    if (!this.selectedKeysSignal().has(key)) {
      this.selectedKeysSignal.set(new Set<K>([key]));
      this.anchorIndex = index;
    }
  }
}

/**
 * Computes the semantic zoom header character ('#' or 'a'..'z') for a display label
 * after stripping configured sort prefixes and accents.
 */
export function getSemanticHeader(text: string): string {
  const cleaned = (text ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase();
  if (!cleaned) return '#';
  const ch = cleaned[0];
  return ch >= 'a' && ch <= 'z' ? ch : '#';
}
