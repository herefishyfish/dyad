import { describe, expect, it } from 'vitest';
import {
  computeGridScrollOffsetForIndex,
  computeScrollOffsetForIndex,
  computeVirtualGridRange,
  computeVirtualListRange,
} from '../virtual-scroll/virtual-scroll.math';
import {
  normalizePaneSizes,
  pixelsToPercentDelta,
  resizeSplitPanes,
} from '../split-pane/split-pane.math';

describe('virtual-scroll.math', () => {
  it('handles empty lists cleanly', () => {
    const r = computeVirtualListRange({
      itemCount: 0,
      itemHeight: 42,
      scrollTop: 0,
      viewportHeight: 500,
      overscan: 5,
    });
    expect(r).toEqual({
      startIndex: 0,
      endIndex: 0,
      visibleCount: 0,
      topSpacer: 0,
      bottomSpacer: 0,
      totalHeight: 0,
    });
  });

  it('windows 10,000+ tracks into a small constant slice with accurate spacers', () => {
    const itemCount = 15000;
    const itemHeight = 40;
    const viewportHeight = 400; // 10 visible items (+1 partial)
    const overscan = 5;

    const r = computeVirtualListRange({
      itemCount,
      itemHeight,
      scrollTop: 200000, // item index 5000
      viewportHeight,
      overscan,
    });

    expect(r.startIndex).toBe(4995);
    expect(r.endIndex).toBe(5016);
    expect(r.endIndex - r.startIndex).toBeLessThan(30);
    expect(r.topSpacer).toBe(4995 * 40);
    expect(r.totalHeight).toBe(itemCount * itemHeight);
    const renderedHeight = (r.endIndex - r.startIndex) * itemHeight;
    expect(r.topSpacer + renderedHeight + r.bottomSpacer).toBe(r.totalHeight);
  });

  it('clamps scrollTop past end of list', () => {
    const r = computeVirtualListRange({
      itemCount: 100,
      itemHeight: 30,
      scrollTop: 99999,
      viewportHeight: 300,
      overscan: 2,
    });
    expect(r.endIndex).toBe(100);
    expect(r.bottomSpacer).toBe(0);
    expect(r.startIndex).toBe(88);
  });

  it('computes scroll offsets for start, center, end, and nearest alignments', () => {
    expect(computeScrollOffsetForIndex(20, 100, 40, 400, 'start', 0)).toBe(800);
    expect(computeScrollOffsetForIndex(20, 100, 40, 400, 'center', 0)).toBe(620);
    expect(computeScrollOffsetForIndex(20, 100, 40, 400, 'end', 0)).toBe(440);
    // Already visible item with nearest stays put
    expect(computeScrollOffsetForIndex(5, 100, 40, 400, 'nearest', 100)).toBe(100);
    // Above viewport scrolls up to itemTop
    expect(computeScrollOffsetForIndex(1, 100, 40, 400, 'nearest', 200)).toBe(40);
    // Below viewport scrolls down to itemBottom - viewportHeight
    expect(computeScrollOffsetForIndex(20, 100, 40, 400, 'nearest', 0)).toBe(440);
  });

  it('windows a 10,000-album virtual grid with responsive columns and spacers', () => {
    const grid = computeVirtualGridRange({
      itemCount: 10000,
      itemWidth: 140,
      itemHeight: 180,
      gap: 12,
      scrollTop: 19200, // row 100 (rowHeight = 192)
      viewportHeight: 600,
      viewportWidth: 760, // floor((760+12)/(140+12)) = 5 columns
      overscanRows: 2,
    });

    expect(grid.columns).toBe(5);
    expect(grid.totalRows).toBe(2000);
    expect(grid.startRow).toBe(98);
    expect(grid.startIndex).toBe(98 * 5);
    expect(grid.endIndex - grid.startIndex).toBeLessThanOrEqual(50);
    expect(grid.topSpacer).toBe(98 * 192);
    expect(grid.bottomSpacer).toBeGreaterThan(0);
  });

  it('computes virtual grid scroll offset for an album index', () => {
    const offset = computeGridScrollOffsetForIndex(52, 500, 5, 180, 12, 600, 'start', 0);
    // index 52 in 5 cols -> row 10 -> 10 * (180 + 12) = 1920
    expect(offset).toBe(1920);
  });
});

describe('split-pane.math', () => {
  it('normalizes 2-pane and 3-pane sizes to sum to 100%', () => {
    const two = normalizePaneSizes([1, 3], [15, 25]);
    expect(two[0] + two[1]).toBeCloseTo(100, 3);
    expect(two[0]).toBeCloseTo(25, 2);
    expect(two[1]).toBeCloseTo(75, 2);

    const three = normalizePaneSizes([10, 10, 10], [20, 30, 20]);
    expect(three.reduce((a, b) => a + b, 0)).toBeCloseTo(100, 3);
    expect(three[0]).toBeGreaterThanOrEqual(20);
    expect(three[1]).toBeGreaterThanOrEqual(30);
    expect(three[2]).toBeGreaterThanOrEqual(20);
  });

  it('clamps 2-pane resize strictly within min and max bounds', () => {
    const shrunk = resizeSplitPanes([30, 70], 0, -50, [15, 30], [60, 85]);
    expect(shrunk).toEqual([15, 85]);

    const grown = resizeSplitPanes([30, 70], 0, +80, [15, 30], [60, 85]);
    expect(grown).toEqual([60, 40]);
  });

  it('resizes middle handle in 3-pane layout without altering pane 0', () => {
    const next = resizeSplitPanes([25, 50, 25], 1, 10, [15, 25, 15]);
    expect(next).toEqual([25, 60, 15]);
    expect(next.reduce((a, b) => a + b, 0)).toBeCloseTo(100, 4);
  });

  it('converts pixel deltas to percentage deltas safely', () => {
    expect(pixelsToPercentDelta(100, 1000)).toBe(10);
    expect(pixelsToPercentDelta(-50, 500)).toBe(-10);
    expect(pixelsToPercentDelta(50, 0)).toBe(0);
  });
});
