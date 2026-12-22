import {
  ChangeDetectionStrategy,
  Component,
  NO_ERRORS_SCHEMA,
  inject,
} from '@angular/core';
import { DpIconComponent } from '../icons/dp-icon.component';
import { DpContextMenuItem, DpContextMenuService } from './dp-context-menu.service';

/**
 * Positioned popup context menu overlay replacing Angular Material `MatMenu`.
 * Supports submenus, dividers, checkmarks, icons, shortcuts, and click-outside dismiss.
 */
@Component({
  selector: 'dp-context-menu-host',
  standalone: true,
  imports: [DpIconComponent],
  schemas: [NO_ERRORS_SCHEMA],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (menuService.menu(); as menu) {
      <div
        class="dp-context-menu-backdrop"
        (pointerdown)="onBackdropPointerDown($event)"
      >
        <div
          class="dp-context-menu"
          [style.left.px]="menu.x"
          [style.top.px]="menu.y"
          [style.width.px]="menu.width"
          (pointerdown)="stopPropagation($event)"
        >
          @for (item of menu.items; track item.id; let idx = $index) {
            @if (item.divider) {
              <div class="dp-context-menu-divider"></div>
            } @else {
              <div
                class="dp-btn dp-context-menu-item"
                [class.dp-context-menu-item-disabled]="item.disabled"
                [class.dp-context-menu-item-danger]="item.danger"
                (pointerenter)="onItemHover(item, idx)"
                (tap)="menuService.selectItem(item, idx)"
              >
                <div class="dp-context-menu-leading">
                  @if (item.checked) {
                    <dp-icon name="las la-check" [size]="14" />
                  } @else if (item.icon) {
                    <dp-icon [name]="item.icon" [size]="14" />
                  }
                </div>
                <span class="dp-context-menu-label">{{ item.label }}</span>
                @if (item.shortcut) {
                  <span class="dp-context-menu-shortcut">{{ item.shortcut }}</span>
                }
                @if (item.submenu && item.submenu.length > 0) {
                  <dp-icon name="las la-angle-right" [size]="12" />
                }
              </div>
            }
          }
        </div>

        @if (menuService.submenu(); as sub) {
          <div
            class="dp-context-menu dp-context-submenu"
            [style.left.px]="sub.x"
            [style.top.px]="sub.y"
            [style.width.px]="sub.width"
            (pointerdown)="stopPropagation($event)"
          >
            @for (subItem of sub.items; track subItem.id; let subIdx = $index) {
              @if (subItem.divider) {
                <div class="dp-context-menu-divider"></div>
              } @else {
                <div
                  class="dp-btn dp-context-menu-item"
                  [class.dp-context-menu-item-disabled]="subItem.disabled"
                  [class.dp-context-menu-item-danger]="subItem.danger"
                  (tap)="menuService.selectItem(subItem, subIdx)"
                >
                  <div class="dp-context-menu-leading">
                    @if (subItem.checked) {
                      <dp-icon name="las la-check" [size]="14" />
                    } @else if (subItem.icon) {
                      <dp-icon [name]="subItem.icon" [size]="14" />
                    }
                  </div>
                  <span class="dp-context-menu-label">{{ subItem.label }}</span>
                  @if (subItem.shortcut) {
                    <span class="dp-context-menu-shortcut">{{ subItem.shortcut }}</span>
                  }
                </div>
              }
            }
          </div>
        }
      </div>
    }
  `,
})
export class DpContextMenuHostComponent {
  readonly menuService = inject(DpContextMenuService);

  onBackdropPointerDown(event: any): void {
    event?.stopPropagation?.();
    this.menuService.close();
  }

  onItemHover(item: DpContextMenuItem, index: number): void {
    if (item.submenu && item.submenu.length > 0) {
      this.menuService.openSubmenu(item, index);
    } else {
      this.menuService.closeSubmenu();
    }
  }

  stopPropagation(event: any): void {
    event?.stopPropagation?.();
  }
}
