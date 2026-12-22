import { Injectable, inject } from '@angular/core';
import { Album, Artist, Playlist, TrackModel } from '@dyad/core';
import { DpModalService } from '@dyad/ui';
import { ConfirmationDialogComponent } from './confirmation-dialog.component';
import { EditAlbumDialogComponent } from './edit-album-dialog.component';
import { EditArtistDialogComponent } from './edit-artist-dialog.component';
import { EditColumnsDialogComponent } from './edit-columns-dialog.component';
import { EditPlaylistDialogComponent } from './edit-playlist-dialog.component';
import { EditSmartPlaylistDialogComponent } from './edit-smart-playlist-dialog.component';
import { EditTracksDialogComponent } from './edit-tracks-dialog.component';
import { EqualizerDialogComponent } from './equalizer-dialog.component';
import { ErrorDialogComponent } from './error-dialog.component';
import { InfoDialogComponent } from './info-dialog.component';
import { InputDialogComponent } from './input-dialog.component';
import { LicenseDialogComponent } from './license-dialog.component';

/**
 * Facade over `DpModalService` exposing all 12 Dyad modal dialogs with typed results.
 */
@Injectable({ providedIn: 'root' })
export class DyadDialogService {
  private readonly modal = inject(DpModalService);

  showConfirmationDialogAsync(
    title: string,
    message: string,
    options?: { confirmLabel?: string; cancelLabel?: string },
  ): Promise<boolean> {
    let refId = '';
    const ref = this.modal.open<boolean>({
      title,
      width: 440,
      component: ConfirmationDialogComponent,
      componentInputs: {
        message,
        confirmLabel: options?.confirmLabel ?? 'Yes',
        cancelLabel: options?.cancelLabel ?? 'No',
        onClose: (result: boolean) => this.modal.close(refId, result),
      },
    });
    refId = ref.id;
    return ref.afterClosed.then((res) => res === true);
  }

  showInputDialogAsync(
    title: string,
    options?: { message?: string; initialValue?: string; placeholder?: string; confirmLabel?: string; cancelLabel?: string },
  ): Promise<string | undefined> {
    let refId = '';
    const ref = this.modal.open<string>({
      title,
      width: 440,
      component: InputDialogComponent,
      componentInputs: {
        message: options?.message ?? '',
        initialValue: options?.initialValue ?? '',
        placeholder: options?.placeholder ?? '',
        confirmLabel: options?.confirmLabel ?? 'OK',
        cancelLabel: options?.cancelLabel ?? 'Cancel',
        onClose: (value: string | undefined) => this.modal.close(refId, value),
      },
    });
    refId = ref.id;
    return ref.afterClosed;
  }

  showErrorDialogAsync(message: string, options?: { title?: string; details?: string; showViewLog?: boolean }): Promise<void> {
    let refId = '';
    const ref = this.modal.open<void>({
      title: options?.title ?? 'Error',
      width: 460,
      component: ErrorDialogComponent,
      componentInputs: {
        message,
        details: options?.details ?? '',
        showViewLog: options?.showViewLog ?? true,
        onClose: () => this.modal.close(refId),
      },
    });
    refId = ref.id;
    return ref.afterClosed.then(() => undefined);
  }

  showInfoDialogAsync(message: string, title = 'Information'): Promise<void> {
    let refId = '';
    const ref = this.modal.open<void>({
      title,
      width: 440,
      component: InfoDialogComponent,
      componentInputs: {
        message,
        onClose: () => this.modal.close(refId),
      },
    });
    refId = ref.id;
    return ref.afterClosed.then(() => undefined);
  }

  showLicenseDialogAsync(): Promise<void> {
    let refId = '';
    const ref = this.modal.open<void>({
      title: 'License (MIT)',
      width: 560,
      component: LicenseDialogComponent,
      componentInputs: {
        onClose: () => this.modal.close(refId),
      },
    });
    refId = ref.id;
    return ref.afterClosed.then(() => undefined);
  }

  showEditTracksDialogAsync(tracks: readonly TrackModel[]): Promise<boolean> {
    let refId = '';
    const ref = this.modal.open<boolean>({
      title: tracks.length === 1 ? 'Edit track' : `Edit ${tracks.length} tracks`,
      width: 560,
      component: EditTracksDialogComponent,
      componentInputs: {
        tracks,
        onClose: (saved: boolean) => this.modal.close(refId, saved),
      },
    });
    refId = ref.id;
    return ref.afterClosed.then((r) => r === true);
  }

  showEditAlbumDialogAsync(album: Album): Promise<boolean> {
    let refId = '';
    const ref = this.modal.open<boolean>({
      title: 'Edit album',
      width: 480,
      component: EditAlbumDialogComponent,
      componentInputs: {
        album,
        onClose: (changed: boolean) => this.modal.close(refId, changed),
      },
    });
    refId = ref.id;
    return ref.afterClosed.then((r) => r === true);
  }

  showEditArtistDialogAsync(artist: Artist): Promise<boolean> {
    let refId = '';
    const ref = this.modal.open<boolean>({
      title: 'Edit artist',
      width: 460,
      component: EditArtistDialogComponent,
      componentInputs: {
        artist,
        onClose: (changed: boolean) => this.modal.close(refId, changed),
      },
    });
    refId = ref.id;
    return ref.afterClosed.then((r) => r === true);
  }

  showEditColumnsDialogAsync(): Promise<boolean> {
    let refId = '';
    const ref = this.modal.open<boolean>({
      title: 'Edit columns',
      width: 420,
      component: EditColumnsDialogComponent,
      componentInputs: {
        onClose: (saved: boolean) => this.modal.close(refId, saved),
      },
    });
    refId = ref.id;
    return ref.afterClosed.then((r) => r === true);
  }

  showEditPlaylistDialogAsync(playlist?: Playlist, initialFolderPath = ''): Promise<Playlist | undefined> {
    let refId = '';
    const ref = this.modal.open<Playlist>({
      title: playlist ? 'Edit playlist' : 'New playlist',
      width: 480,
      component: EditPlaylistDialogComponent,
      componentInputs: {
        playlist,
        initialFolderPath,
        onClose: (saved: Playlist | undefined) => this.modal.close(refId, saved),
      },
    });
    refId = ref.id;
    return ref.afterClosed;
  }

  showEditSmartPlaylistDialogAsync(playlist?: Playlist, initialFolderPath = ''): Promise<Playlist | undefined> {
    let refId = '';
    const ref = this.modal.open<Playlist>({
      title: playlist ? 'Edit smart playlist' : 'New smart playlist',
      width: 600,
      component: EditSmartPlaylistDialogComponent,
      componentInputs: {
        playlist,
        initialFolderPath,
        onClose: (saved: Playlist | undefined) => this.modal.close(refId, saved),
      },
    });
    refId = ref.id;
    return ref.afterClosed;
  }

  showEqualizerDialogAsync(): Promise<void> {
    let refId = '';
    const ref = this.modal.open<void>({
      title: 'Equalizer',
      width: 620,
      component: EqualizerDialogComponent,
      componentInputs: {
        onClose: () => this.modal.close(refId),
      },
    });
    refId = ref.id;
    return ref.afterClosed.then(() => undefined);
  }
}
