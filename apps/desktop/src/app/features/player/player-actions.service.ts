import { Injectable, signal } from '@angular/core';
import { Observable, Subject } from 'rxjs';
import { PlayerType } from '@dyad/core';

export interface PlayerActionHandlers {
  openEqualizer?: () => void;
  toggleQueueDrawer?: (isOpen: boolean) => void;
  switchPlayerMode?: (mode?: PlayerType) => void;
  navigateBack?: () => void;
  navigateToNowPlaying?: () => void;
  navigateToHighlights?: () => void;
  navigateToArtist?: (artistName: string) => void;
}

/**
 * Decoupled event & callback hub for cross-feature player actions.
 * Allows the root shell and sibling features to wire Equalizer modal,
 * Playback Queue drawer, Full/Cover mode switching, and navigation
 * without introducing circular imports.
 */
@Injectable({ providedIn: 'root' })
export class PlayerActionsService {
  private readonly handlers: PlayerActionHandlers = {};

  private readonly queueDrawerOpenSignal = signal<boolean>(false);
  readonly queueDrawerOpen = this.queueDrawerOpenSignal.asReadonly();

  private readonly speedPopoverOpenSignal = signal<boolean>(false);
  readonly speedPopoverOpen = this.speedPopoverOpenSignal.asReadonly();

  private readonly openEqualizerSubject = new Subject<void>();
  private readonly toggleQueueDrawerSubject = new Subject<boolean>();
  private readonly switchPlayerModeSubject = new Subject<PlayerType | undefined>();
  private readonly navigateBackSubject = new Subject<void>();
  private readonly navigateToNowPlayingSubject = new Subject<void>();
  private readonly navigateToHighlightsSubject = new Subject<void>();
  private readonly navigateToArtistSubject = new Subject<string>();

  readonly openEqualizer$: Observable<void> = this.openEqualizerSubject.asObservable();
  readonly toggleQueueDrawer$: Observable<boolean> = this.toggleQueueDrawerSubject.asObservable();
  readonly switchPlayerMode$: Observable<PlayerType | undefined> = this.switchPlayerModeSubject.asObservable();
  readonly navigateBack$: Observable<void> = this.navigateBackSubject.asObservable();
  readonly navigateToNowPlaying$: Observable<void> = this.navigateToNowPlayingSubject.asObservable();
  readonly navigateToHighlights$: Observable<void> = this.navigateToHighlightsSubject.asObservable();
  readonly navigateToArtist$: Observable<string> = this.navigateToArtistSubject.asObservable();

  registerHandlers(handlers: Partial<PlayerActionHandlers>): () => void {
    const keys = Object.keys(handlers) as Array<keyof PlayerActionHandlers>;
    for (const key of keys) {
      if (handlers[key] !== undefined) {
        (this.handlers as Record<string, unknown>)[key] = handlers[key];
      }
    }
    return () => {
      for (const key of keys) {
        if (this.handlers[key] === handlers[key]) {
          delete this.handlers[key];
        }
      }
    };
  }

  openEqualizer(): void {
    this.handlers.openEqualizer?.();
    this.openEqualizerSubject.next();
  }

  toggleQueueDrawer(): boolean {
    const next = !this.queueDrawerOpenSignal();
    this.setQueueDrawerOpen(next);
    return next;
  }

  openQueueDrawer(): void {
    this.setQueueDrawerOpen(true);
  }

  closeQueueDrawer(): void {
    this.setQueueDrawerOpen(false);
  }

  toggleSpeedPopover(): boolean {
    const next = !this.speedPopoverOpenSignal();
    this.speedPopoverOpenSignal.set(next);
    return next;
  }

  closeSpeedPopover(): void {
    if (this.speedPopoverOpenSignal()) {
      this.speedPopoverOpenSignal.set(false);
    }
  }

  setSpeedPopoverOpen(isOpen: boolean): void {
    this.speedPopoverOpenSignal.set(Boolean(isOpen));
  }

  setQueueDrawerOpen(isOpen: boolean): void {
    const next = Boolean(isOpen);
    if (this.queueDrawerOpenSignal() === next) {
      return;
    }
    this.queueDrawerOpenSignal.set(next);
    this.handlers.toggleQueueDrawer?.(next);
    this.toggleQueueDrawerSubject.next(next);
  }

  switchPlayerMode(targetMode?: PlayerType): void {
    this.handlers.switchPlayerMode?.(targetMode);
    this.switchPlayerModeSubject.next(targetMode);
  }

  navigateBack(): void {
    this.handlers.navigateBack?.();
    this.navigateBackSubject.next();
  }

  navigateToNowPlaying(): void {
    this.handlers.navigateToNowPlaying?.();
    this.navigateToNowPlayingSubject.next();
  }

  navigateToHighlights(): void {
    this.handlers.navigateToHighlights?.();
    this.navigateToHighlightsSubject.next();
  }

  navigateToArtist(name: string): void {
    const trimmed = (name ?? '').trim();
    if (!trimmed) {
      return;
    }
    this.handlers.navigateToArtist?.(trimmed);
    this.navigateToArtistSubject.next(trimmed);
  }
}
