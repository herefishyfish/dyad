import { describe, expect, it, vi } from 'vitest';
import { DpModalService } from '../overlays/dp-modal.service';
import {
  DpContextMenuItem,
  DpContextMenuService,
  clampMenuPosition,
} from '../overlays/dp-context-menu.service';

describe('DpModalService', () => {
  it('opens modals onto a stack and resolves afterClosed with result', async () => {
    const service = new DpModalService();
    expect(service.hasOpenModal()).toBe(false);

    const ref1 = service.open<string>({ title: 'First', message: 'Hello' });
    const ref2 = service.open<number>({ title: 'Second', closeOnEscape: false });

    expect(service.modals()).toHaveLength(2);
    expect(service.activeModal()?.id).toBe(ref2.id);

    // Escape should NOT dismiss ref2 because closeOnEscape is false
    expect(service.handleEscapeKey()).toBe(false);
    expect(service.modals()).toHaveLength(2);

    ref2.close(42);
    expect(await ref2.afterClosed).toBe(42);
    expect(service.activeModal()?.id).toBe(ref1.id);

    // Escape dismisses ref1
    expect(service.handleEscapeKey()).toBe(true);
    expect(await ref1.afterClosed).toBeUndefined();
    expect(service.hasOpenModal()).toBe(false);
  });

  it('supports confirm() helper resolving boolean', async () => {
    const service = new DpModalService();
    const promise = service.confirm({ title: 'Delete', message: 'Are you sure?' });

    const active = service.activeModal();
    expect(active?.config.actions).toHaveLength(2);

    service.closeTop(true);
    expect(await promise).toBe(true);
  });

  it('closes all stacked modals cleanly on closeAll()', async () => {
    const service = new DpModalService();
    const r1 = service.open({ title: 'A' });
    const r2 = service.open({ title: 'B' });

    service.closeAll();
    expect(service.hasOpenModal()).toBe(false);
    expect(await r1.afterClosed).toBeUndefined();
    expect(await r2.afterClosed).toBeUndefined();
  });
});

describe('DpContextMenuService', () => {
  it('clamps menu coordinates inside viewport bounds', () => {
    const clamped = clampMenuPosition(950, 620, 220, 180, 1000, 650, 8);
    expect(clamped.x).toBe(1000 - 220 - 8);
    expect(clamped.y).toBe(650 - 180 - 8);

    const neg = clampMenuPosition(-20, -10, 220, 180, 1000, 650, 8);
    expect(neg).toEqual({ x: 8, y: 8 });
  });

  it('opens only on secondary button (button === 2) via openFromRightClick', () => {
    const service = new DpContextMenuService();
    const items: DpContextMenuItem[] = [{ id: 'play', label: 'Play now' }];

    expect(service.openFromRightClick({ button: 0, clientX: 50, clientY: 50 }, items)).toBe(false);
    expect(service.isOpen()).toBe(false);

    const preventDefault = vi.fn();
    expect(
      service.openFromRightClick(
        { button: 2, clientX: 120, clientY: 200, preventDefault },
        items,
        { width: 1000, height: 650 },
      ),
    ).toBe(true);
    expect(preventDefault).toHaveBeenCalledOnce();
    expect(service.isOpen()).toBe(true);
    expect(service.menu()?.x).toBe(120);
    expect(service.menu()?.y).toBe(200);
  });

  it('handles submenus, dividers, disabled items, action execution, and Escape dismissal', () => {
    const service = new DpContextMenuService();
    const onPlay = vi.fn();
    const onAddToPlaylist = vi.fn();

    const items: DpContextMenuItem[] = [
      { id: 'play', label: 'Play', action: onPlay },
      { id: 'div-1', divider: true },
      { id: 'disabled', label: 'Disabled', disabled: true, action: onPlay },
      {
        id: 'playlists',
        label: 'Add to playlist',
        submenu: [{ id: 'pl-1', label: 'Favorites', action: onAddToPlaylist }],
      },
    ];

    service.open({ x: 850, y: 100, items, viewportWidth: 1000, viewportHeight: 650 });

    // Divider and disabled items are ignored
    expect(service.selectItem(items[1])).toBe(false);
    expect(service.selectItem(items[2])).toBe(false);
    expect(onPlay).not.toHaveBeenCalled();

    // Selecting submenu parent opens submenu (flipped left near right edge)
    expect(service.selectItem(items[3], 3)).toBe(false);
    expect(service.submenu()?.parentItemId).toBe('playlists');
    expect(service.submenu()!.x).toBeLessThan(service.menu()!.x);

    // First Escape closes submenu only, second Escape closes main menu
    expect(service.handleEscapeKey()).toBe(true);
    expect(service.submenu()).toBeNull();
    expect(service.isOpen()).toBe(true);

    // Selecting leaf action closes menu and invokes callback
    expect(service.selectItem(items[0], 0)).toBe(true);
    expect(onPlay).toHaveBeenCalledOnce();
    expect(service.isOpen()).toBe(false);
  });
});
