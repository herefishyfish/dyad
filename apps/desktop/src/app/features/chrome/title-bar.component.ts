import {
  ChangeDetectionStrategy,
  Component,
  EventEmitter,
  Inject,
  Input,
  NO_ERRORS_SCHEMA,
  OnDestroy,
  Optional,
  Output,
  inject,
  signal,
} from '@angular/core';
import { Router } from '@angular/router';
import { Subscription } from 'rxjs';
import {
  DYAD_CONSTANTS,
  DYAD_DESKTOP_WINDOW,
  DYAD_SYSTEM_INTEGRATION,
  IDesktopWindow,
  ISystemIntegration,
  SettingsService,
  TranslatorService,
} from '@dyad/core';
import {
  DpContextMenuItem,
  DpContextMenuService,
  DpIconButtonComponent,
  DpIconComponent,
  DpWindowControlsComponent,
  MasonPointerEventLike,
  getPointerClientPoint,
} from '@dyad/ui';
import { DyadDialogService } from '../dialogs/dyad-dialog.service';
import { isWebPlatform } from './runtime-capabilities.util';
import { DpWindowDragRegionDirective } from './window-drag-region.directive';

/**
 * Custom frameless Dyad titlebar (`46px` height, `flex-shrink: 0`) with:
 * - Optional Back button or Dyad brand mark
 * - Projected center navigation / tab slot
 * - Draggable empty space (`DpWindowDragRegionDirective` -> native WinUI `SetDragRectangles`)
 * - Switch Player button & Main Menu button (`DpContextMenuService`)
 * - Custom `<dp-window-controls>` (hidden when `useSystemTitleBar` is enabled)
 */
@Component({
  selector: 'dp-title-bar',
  standalone: true,
  imports: [DpIconComponent, DpIconButtonComponent, DpWindowControlsComponent, DpWindowDragRegionDirective],
  schemas: [NO_ERRORS_SCHEMA],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="dp-titlebar">
      <!-- Left: Back button or Brand -->
      <div class="dp-titlebar-left">
        @if (showBackButtonSignal()) {
          <dp-icon-button
            icon="las la-arrow-left"
            ariaLabel="Back"
            [size]="17"
            [buttonSize]="32"
            (pressed)="onBackPressed()"
          />
          @if (titleSignal()) {
            <span class="dp-titlebar-page-title">{{ titleSignal() }}</span>
          }
        } @else if (showBrandSignal()) {
          <div class="dp-titlebar-brand-wrap">
            <img
              [src]="brandMarkSrc"
              class="dp-titlebar-brand-icon"
            />
            <span class="dp-titlebar-brand-name">Dyad</span>
          </div>
        }
      </div>

      <!-- Center projected tabs/nav slot -->
      <div class="dp-titlebar-nav">
        <ng-content />
      </div>

      <!-- Draggable empty window titlebar area -->
      <div
        dpWindowDragRegion
        [dpDragHasMaximize]="showMaximizeSignal()"
        [dpDragDisabled]="dragDisabledSignal()"
        class="dp-titlebar-drag"
      ></div>

      <!-- Right actions: Switch player, Main menu, Window controls -->
      <div class="dp-titlebar-actions">
        @if (showSwitchPlayerSignal()) {
          <div
            class="dp-btn dp-titlebar-action-btn"
            role="button"
            aria-label="Switch to Cover Player"
            (tap)="switchToCoverPlayer()"
          >
            <dp-icon name="las la-compress-arrows-alt" [size]="15" />
          </div>
        }

        @if (showMainMenuSignal()) {
          <div
            class="dp-btn dp-titlebar-action-btn"
            role="button"
            aria-label="Open main menu"
            (tap)="openMainMenu($event)"
          >
            <dp-icon name="las la-bars" [size]="17" />
          </div>
        }

        @if (!settings.settings().useSystemTitleBar) {
          <dp-window-controls
            [showMaximize]="showMaximizeSignal()"
            [isMaximized]="isMaximized()"
            [highContrast]="highContrastSignal()"
            (minimizeClick)="desktopWindow?.minimize()"
            (maximizeRestoreClick)="desktopWindow?.toggleMaximize()"
            (closeClick)="desktopWindow?.close()"
          />
        }
      </div>
    </div>
  `,
})
export class TitleBarComponent implements OnDestroy {
  readonly settings = inject(SettingsService);
  private readonly translator = inject(TranslatorService);
  private readonly contextMenu = inject(DpContextMenuService);
  private readonly dialogs = inject(DyadDialogService);
  private readonly router = inject(Router, { optional: true });

  readonly showBackButtonSignal = signal<boolean>(false);
  readonly showBrandSignal = signal<boolean>(true);
  readonly showMainMenuSignal = signal<boolean>(true);
  readonly showSwitchPlayerSignal = signal<boolean>(true);
  readonly showMaximizeSignal = signal<boolean>(true);
  readonly highContrastSignal = signal<boolean>(false);
  readonly dragDisabledSignal = signal<boolean>(false);
  readonly titleSignal = signal<string>('');
  readonly isMaximized = signal<boolean>(false);
  readonly brandMarkSrc: string;

  private readonly sub = new Subscription();

  constructor(
    @Optional() @Inject(DYAD_DESKTOP_WINDOW) readonly desktopWindow?: IDesktopWindow,
    @Optional() @Inject(DYAD_SYSTEM_INTEGRATION) system?: ISystemIntegration,
  ) {
    const base = system?.getBundledAssetsDirectory() ?? '/assets';
    const sep = base.includes('\\') ? '\\' : '/';
    this.brandMarkSrc = `${base.replace(/[\\/]+$/, '')}${sep}images${sep}mark-64.png`;
    if (this.desktopWindow) {
      this.sub.add(
        this.desktopWindow.isMaximized$.subscribe((max) => this.isMaximized.set(max)),
      );
    }
  }

  @Input() set showBackButton(v: boolean) {
    this.showBackButtonSignal.set(Boolean(v));
  }
  @Input() set showBrand(v: boolean) {
    this.showBrandSignal.set(Boolean(v));
  }
  @Input() set showMainMenu(v: boolean) {
    this.showMainMenuSignal.set(Boolean(v));
  }
  @Input() set showSwitchPlayer(v: boolean) {
    this.showSwitchPlayerSignal.set(Boolean(v));
  }
  @Input() set showMaximize(v: boolean) {
    this.showMaximizeSignal.set(Boolean(v));
  }
  @Input() set highContrast(v: boolean) {
    this.highContrastSignal.set(Boolean(v));
  }
  @Input() set dragDisabled(v: boolean) {
    this.dragDisabledSignal.set(Boolean(v));
  }
  @Input() set title(v: string) {
    this.titleSignal.set(v ?? '');
  }

  @Output() readonly backClick = new EventEmitter<void>();
  @Output() readonly navigateRequested = new EventEmitter<string>();

  ngOnDestroy(): void {
    this.sub.unsubscribe();
  }

  onBackPressed(): void {
    this.backClick.emit();
    if (this.backClick.observed) {
      return;
    }
    this.navigateTo('/collection');
  }

  switchToCoverPlayer(): void {
    this.settings.set('playerType', 'cover');
    const [xRaw, yRaw] = (this.settings.get('coverPlayerPosition') || '50;50').split(';');
    this.desktopWindow?.setPlayerMode(
      'cover',
      {
        x: Number(xRaw) || 50,
        y: Number(yRaw) || 50,
        width: DYAD_CONSTANTS.coverPlayerWidth,
        height: DYAD_CONSTANTS.coverPlayerHeight,
        isMaximized: false,
      },
      this.settings.get('miniPlayerAlwaysOnTop'),
    );
    this.navigateTo('/coverplayer');
  }

  openMainMenu(event?: MasonPointerEventLike): void {
    const winSize = this.desktopWindow?.getWindowSize() ?? { width: 1000, height: 650 };
    const pt = getPointerClientPoint(event);
    const x = pt.x > 0 ? pt.x - 190 : winSize.width - 240;
    const y = pt.y > 0 ? pt.y + 12 : DYAD_CONSTANTS.titlebarHeightPx;

    const items: DpContextMenuItem[] = [
      {
        id: 'manage-collection',
        label: this.translator.get('manage-collection') || 'Manage collection',
        icon: 'las la-database',
        action: () => this.navigateTo('/managecollection'),
      },
      {
        id: 'highlights',
        label: this.translator.get('highlights') || 'Highlights',
        icon: 'las la-chart-pie',
        action: () => this.navigateTo('/highlights'),
      },
      {
        id: 'settings',
        label: this.translator.get('settings') || 'Settings',
        icon: 'las la-cog',
        action: () => this.navigateTo('/settings'),
      },
      {
        id: 'information',
        label: this.translator.get('information') || 'Information',
        icon: 'las la-info-circle',
        action: () => this.navigateTo('/information'),
      },
      { id: 'div-1', divider: true },
      {
        id: 'equalizer',
        label: this.translator.get('equalizer') || 'Equalizer',
        icon: 'las la-sliders-h',
        action: () => void this.dialogs.showEqualizerDialogAsync(),
      },
      {
        id: 'switch-player',
        label: 'Switch to Cover Player',
        icon: 'las la-compress-arrows-alt',
        action: () => this.switchToCoverPlayer(),
      },
      ...(isWebPlatform(this.desktopWindow)
        ? []
        : [
            { id: 'div-2', divider: true } as DpContextMenuItem,
            {
              id: 'exit',
              label: this.translator.get('exit') || 'Exit',
              icon: 'las la-times',
              danger: true,
              action: () => this.desktopWindow?.close(),
            } as DpContextMenuItem,
          ]),
    ];

    this.contextMenu.open({
      x,
      y,
      items,
      viewportWidth: winSize.width,
      viewportHeight: winSize.height,
    });
  }

  private navigateTo(route: string): void {
    this.navigateRequested.emit(route);
    void this.router?.navigateByUrl(route);
  }
}
