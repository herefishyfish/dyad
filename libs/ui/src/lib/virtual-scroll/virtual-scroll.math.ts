export interface VirtualListRangeInput {
  itemCount: number;
  itemHeight: number;
  scrollTop: number;
  viewportHeight: number;
  overscan?: number;
}

export interface VirtualListRange {
  startIndex: number;
  endIndex: number;
  visibleCount: number;
  topSpacer: number;
  bottomSpacer: number;
  totalHeight: number;
}

export interface VirtualGridRangeInput {
  itemCount: number;
  itemWidth: number;
  itemHeight: number;
  gap?: number;
  scrollTop: number;
  viewportHeight: number;
  viewportWidth: number;
  overscanRows?: number;
}

export interface VirtualGridRange {
  columns: number;
  totalRows: number;
  startRow: number;
  endRow: number;
  startIndex: number;
  endIndex: number;
  rowHeight: number;
  topSpacer: number;
  bottomSpacer: number;
  totalHeight: number;
}

export type VirtualScrollAlign = 'start' | 'center' | 'end' | 'nearest';

/**
 * Computes the visible + overscan window for a fixed-height virtual list.
 * `endIndex` is exclusive (`items.slice(startIndex, endIndex)`).
 */
export function computeVirtualListRange(input: VirtualListRangeInput): VirtualListRange {
  const itemCount = Math.max(0, Math.floor(input.itemCount));
  const itemHeight = Math.max(1, input.itemHeight);
  const overscan = Math.max(0, Math.floor(input.overscan ?? 5));
  const viewportHeight = Math.max(0, input.viewportHeight);
  const totalHeight = itemCount * itemHeight;

  if (itemCount === 0) {
    return {
      startIndex: 0,
      endIndex: 0,
      visibleCount: 0,
      topSpacer: 0,
      bottomSpacer: 0,
      totalHeight: 0,
    };
  }

  const maxScroll = Math.max(0, totalHeight - viewportHeight);
  const clampedScrollTop = Math.max(0, Math.min(input.scrollTop, maxScroll));

  const firstVisible = Math.floor(clampedScrollTop / itemHeight);
  const visibleCount = viewportHeight > 0 ? Math.ceil(viewportHeight / itemHeight) + 1 : 1;

  const startIndex = Math.max(0, firstVisible - overscan);
  const endIndex = Math.min(itemCount, firstVisible + visibleCount + overscan);

  const topSpacer = startIndex * itemHeight;
  const renderedHeight = (endIndex - startIndex) * itemHeight;
  const bottomSpacer = Math.max(0, totalHeight - topSpacer - renderedHeight);

  return {
    startIndex,
    endIndex,
    visibleCount,
    topSpacer,
    bottomSpacer,
    totalHeight,
  };
}

/**
 * Computes the visible + overscan row/item window for a fixed-tile virtual grid
 * (used for Albums, Artists with covers, Playlists, etc.).
 */
export function computeVirtualGridRange(input: VirtualGridRangeInput): VirtualGridRange {
  const itemCount = Math.max(0, Math.floor(input.itemCount));
  const itemWidth = Math.max(1, input.itemWidth);
  const itemHeight = Math.max(1, input.itemHeight);
  const gap = Math.max(0, input.gap ?? 0);
  const viewportWidth = Math.max(itemWidth, input.viewportWidth);
  const viewportHeight = Math.max(0, input.viewportHeight);
  const overscanRows = Math.max(0, Math.floor(input.overscanRows ?? 2));

  const columns = Math.max(1, Math.floor((viewportWidth + gap) / (itemWidth + gap)));
  const totalRows = itemCount === 0 ? 0 : Math.ceil(itemCount / columns);
  const rowHeight = itemHeight + gap;
  const totalHeight = totalRows === 0 ? 0 : totalRows * rowHeight - gap;

  if (itemCount === 0) {
    return {
      columns,
      totalRows: 0,
      startRow: 0,
      endRow: 0,
      startIndex: 0,
      endIndex: 0,
      rowHeight,
      topSpacer: 0,
      bottomSpacer: 0,
      totalHeight: 0,
    };
  }

  const maxScroll = Math.max(0, totalHeight - viewportHeight);
  const clampedScrollTop = Math.max(0, Math.min(input.scrollTop, maxScroll));

  const firstVisibleRow = Math.floor(clampedScrollTop / rowHeight);
  const visibleRows = viewportHeight > 0 ? Math.ceil(viewportHeight / rowHeight) + 1 : 1;

  const startRow = Math.max(0, firstVisibleRow - overscanRows);
  const endRow = Math.min(totalRows, firstVisibleRow + visibleRows + overscanRows);

  const startIndex = startRow * columns;
  const endIndex = Math.min(itemCount, endRow * columns);

  const topSpacer = startRow * rowHeight;
  const remainingRows = totalRows - endRow;
  const bottomSpacer = remainingRows > 0 ? remainingRows * rowHeight : 0;

  return {
    columns,
    totalRows,
    startRow,
    endRow,
    startIndex,
    endIndex,
    rowHeight,
    topSpacer,
    bottomSpacer,
    totalHeight,
  };
}

/**
 * Computes the target `scrollTop` to bring `index` into view in a virtual list.
 */
export function computeScrollOffsetForIndex(
  index: number,
  itemCount: number,
  itemHeight: number,
  viewportHeight: number,
  align: VirtualScrollAlign = 'start',
  currentScrollTop = 0,
): number {
  if (itemCount <= 0) {
    return 0;
  }

  const clampedIndex = Math.max(0, Math.min(Math.floor(index), itemCount - 1));
  const safeItemHeight = Math.max(1, itemHeight);
  const totalHeight = itemCount * safeItemHeight;
  const maxScroll = Math.max(0, totalHeight - Math.max(0, viewportHeight));

  const itemTop = clampedIndex * safeItemHeight;
  const itemBottom = itemTop + safeItemHeight;

  let target = currentScrollTop;

  switch (align) {
    case 'start':
      target = itemTop;
      break;
    case 'center':
      target = itemTop - (viewportHeight - safeItemHeight) / 2;
      break;
    case 'end':
      target = itemBottom - viewportHeight;
      break;
    case 'nearest':
      if (itemTop < currentScrollTop) {
        target = itemTop;
      } else if (itemBottom > currentScrollTop + viewportHeight) {
        target = itemBottom - viewportHeight;
      }
      break;
  }

  return Math.max(0, Math.min(target, maxScroll));
}

/**
 * Computes the target `scrollTop` to bring item `index` into view in a virtual grid.
 */
export function computeGridScrollOffsetForIndex(
  index: number,
  itemCount: number,
  columns: number,
  itemHeight: number,
  gap: number,
  viewportHeight: number,
  align: VirtualScrollAlign = 'start',
  currentScrollTop = 0,
): number {
  if (itemCount <= 0) {
    return 0;
  }

  const safeCols = Math.max(1, Math.floor(columns));
  const totalRows = Math.ceil(itemCount / safeCols);
  const clampedIndex = Math.max(0, Math.min(Math.floor(index), itemCount - 1));
  const targetRow = Math.floor(clampedIndex / safeCols);
  const rowStride = Math.max(1, itemHeight) + Math.max(0, gap);

  return computeScrollOffsetForIndex(
    targetRow,
    totalRows,
    rowStride,
    viewportHeight,
    align,
    currentScrollTop,
  );
}
