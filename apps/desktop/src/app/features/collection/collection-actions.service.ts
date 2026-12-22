import { Inject, Injectable, Optional } from '@angular/core';
import { Observable, Subject } from 'rxjs';
import {
  Album,
  Artist,
  CollectionIndexer,
  DYAD_FILE_SYSTEM,
  DYAD_SYSTEM_INTEGRATION,
  FolderRepository,
  IFileSystem,
  ISystemIntegration,
  NotificationService,
  Playlist,
  PlaylistFolder,
  PlaylistService,
  SearchHelper,
  TrackModel,
  TranslatorService,
} from '@dyad/core';
import { DpModalService } from '@dyad/ui';

export interface CollectionActionHandlers {
  onAddFolders?: () => void | Promise<void>;
  onEditTracks?: (tracks: TrackModel[]) => void | Promise<void>;
  onEditAlbum?: (album: Album) => void | Promise<void>;
  onEditArtist?: (artist: Artist) => void | Promise<void>;
  onEditColumns?: () => void | Promise<void>;
  onCreatePlaylist?: (folder: PlaylistFolder) => void | Promise<void>;
  onEditPlaylist?: (playlist: Playlist) => void | Promise<void>;
  onCreateSmartPlaylist?: (folder: PlaylistFolder) => void | Promise<void>;
  onEditSmartPlaylist?: (playlist: Playlist) => void | Promise<void>;
  onCreatePlaylistFolder?: () => void | Promise<void>;
  onRenamePlaylistFolder?: (folder: PlaylistFolder) => void | Promise<void>;
}

/**
 * Decoupled bridge between the Collection feature and shell-level dialogs/routes
 * (EditTracks, EditAlbum, EditArtist, EditColumns, EditPlaylist, EditSmartPlaylist,
 * ManageCollection/AddFolders) so `apps/desktop` wires dialogs cleanly with zero circular imports.
 */
@Injectable({ providedIn: 'root' })
export class CollectionActionsService {
  private handlers: CollectionActionHandlers = {};

  private readonly addFoldersSubject = new Subject<void>();
  private readonly editTracksSubject = new Subject<TrackModel[]>();
  private readonly editAlbumSubject = new Subject<Album>();
  private readonly editArtistSubject = new Subject<Artist>();
  private readonly editColumnsSubject = new Subject<void>();
  private readonly createPlaylistSubject = new Subject<PlaylistFolder>();
  private readonly editPlaylistSubject = new Subject<Playlist>();
  private readonly createSmartPlaylistSubject = new Subject<PlaylistFolder>();
  private readonly editSmartPlaylistSubject = new Subject<Playlist>();
  private readonly createPlaylistFolderSubject = new Subject<void>();
  private readonly renamePlaylistFolderSubject = new Subject<PlaylistFolder>();
  private readonly collectionUpdatedSubject = new Subject<void>();
  private readonly playlistsUpdatedSubject = new Subject<void>();

  readonly addFoldersRequested$: Observable<void> = this.addFoldersSubject.asObservable();
  readonly editTracksRequested$: Observable<TrackModel[]> = this.editTracksSubject.asObservable();
  readonly editAlbumRequested$: Observable<Album> = this.editAlbumSubject.asObservable();
  readonly editArtistRequested$: Observable<Artist> = this.editArtistSubject.asObservable();
  readonly editColumnsRequested$: Observable<void> = this.editColumnsSubject.asObservable();
  readonly createPlaylistRequested$: Observable<PlaylistFolder> = this.createPlaylistSubject.asObservable();
  readonly editPlaylistRequested$: Observable<Playlist> = this.editPlaylistSubject.asObservable();
  readonly createSmartPlaylistRequested$: Observable<PlaylistFolder> = this.createSmartPlaylistSubject.asObservable();
  readonly editSmartPlaylistRequested$: Observable<Playlist> = this.editSmartPlaylistSubject.asObservable();
  readonly createPlaylistFolderRequested$: Observable<void> = this.createPlaylistFolderSubject.asObservable();
  readonly renamePlaylistFolderRequested$: Observable<PlaylistFolder> = this.renamePlaylistFolderSubject.asObservable();
  readonly collectionUpdated$: Observable<void> = this.collectionUpdatedSubject.asObservable();
  readonly playlistsUpdated$: Observable<void> = this.playlistsUpdatedSubject.asObservable();

  constructor(
    private readonly folderRepository: FolderRepository,
    private readonly collectionIndexer: CollectionIndexer,
    private readonly playlistService: PlaylistService,
    private readonly translator: TranslatorService,
    private readonly notifications: NotificationService,
    private readonly modalService: DpModalService,
    @Optional() @Inject(DYAD_FILE_SYSTEM) private readonly fs?: IFileSystem,
    @Optional() @Inject(DYAD_SYSTEM_INTEGRATION) private readonly system?: ISystemIntegration,
  ) {}

  /**
   * Registers desktop shell dialog handlers without creating circular imports.
   */
  registerHandlers(handlers: Partial<CollectionActionHandlers>): void {
    this.handlers = { ...this.handlers, ...handlers };
  }

  /**
   * Clears registered handlers (useful in tests or teardown).
   */
  clearHandlers(): void {
    this.handlers = {};
  }

  notifyCollectionUpdated(): void {
    this.collectionUpdatedSubject.next();
  }

  notifyPlaylistsUpdated(): void {
    this.playlistsUpdatedSubject.next();
  }

  async requestAddFoldersAsync(): Promise<void> {
    this.addFoldersSubject.next();
    if (this.handlers.onAddFolders) {
      await this.handlers.onAddFolders();
      return;
    }

    // Built-in fallback: open native Windows FolderPicker directly and index immediately
    if (!this.system) {
      return;
    }
    const chosen = await this.system.showSelectFolderDialogAsync(
      this.translator.get('select-folder'),
    );
    if (!chosen || !chosen.trim()) {
      return;
    }
    const existing = this.folderRepository.getFolderByPath(chosen);
    if (existing) {
      this.notifications.show(this.translator.get('folder-already-added'), {
        severity: 'warning',
        autoDismissMs: 3000,
      });
      return;
    }
    this.folderRepository.addFolder(chosen, 1);
    this.notifyCollectionUpdated();
    await this.collectionIndexer.indexCollectionAsync(false);
    this.notifyCollectionUpdated();
  }

  async requestEditTracksAsync(tracks: readonly TrackModel[]): Promise<void> {
    if (tracks.length === 0) return;
    const list = [...tracks];
    this.editTracksSubject.next(list);
    if (this.handlers.onEditTracks) {
      await this.handlers.onEditTracks(list);
    }
  }

  async requestEditAlbumAsync(album: Album): Promise<void> {
    this.editAlbumSubject.next(album);
    if (this.handlers.onEditAlbum) {
      await this.handlers.onEditAlbum(album);
    }
  }

  async requestEditArtistAsync(artist: Artist): Promise<void> {
    this.editArtistSubject.next(artist);
    if (this.handlers.onEditArtist) {
      await this.handlers.onEditArtist(artist);
    }
  }

  async requestEditColumnsAsync(): Promise<void> {
    this.editColumnsSubject.next();
    if (this.handlers.onEditColumns) {
      await this.handlers.onEditColumns();
    }
  }

  async requestCreatePlaylistAsync(folder: PlaylistFolder): Promise<void> {
    this.createPlaylistSubject.next(folder);
    if (this.handlers.onCreatePlaylist) {
      await this.handlers.onCreatePlaylist(folder);
      return;
    }
    // Fallback creates a new numbered playlist when dialog isn't wired yet
    const name = `Playlist ${new Date().toISOString().slice(11, 19).replace(/:/g, '-')}`;
    await this.playlistService.createStaticPlaylistAsync(folder.path, name, []);
    this.notifyPlaylistsUpdated();
  }

  async requestEditPlaylistAsync(playlist: Playlist): Promise<void> {
    if (playlist.isSmartPlaylist) {
      await this.requestEditSmartPlaylistAsync(playlist);
      return;
    }
    this.editPlaylistSubject.next(playlist);
    if (this.handlers.onEditPlaylist) {
      await this.handlers.onEditPlaylist(playlist);
    }
  }

  async requestCreateSmartPlaylistAsync(folder: PlaylistFolder): Promise<void> {
    this.createSmartPlaylistSubject.next(folder);
    if (this.handlers.onCreateSmartPlaylist) {
      await this.handlers.onCreateSmartPlaylist(folder);
      return;
    }
    // Fallback creates a starter smart playlist (.dspl)
    const name = `Smart Playlist ${new Date().toISOString().slice(11, 19).replace(/:/g, '-')}`;
    await this.playlistService.createOrUpdateSmartPlaylistAsync(folder.path, {
      name,
      match: 'all',
      rules: [{ field: 'rating', operator: 'greaterthan', value: '0' }],
    });
    this.notifyPlaylistsUpdated();
  }

  async requestEditSmartPlaylistAsync(playlist: Playlist): Promise<void> {
    this.editSmartPlaylistSubject.next(playlist);
    if (this.handlers.onEditSmartPlaylist) {
      await this.handlers.onEditSmartPlaylist(playlist);
    }
  }

  async requestCreatePlaylistFolderAsync(nameOverride?: string): Promise<void> {
    this.createPlaylistFolderSubject.next();
    if (this.handlers.onCreatePlaylistFolder && !nameOverride) {
      await this.handlers.onCreatePlaylistFolder();
      return;
    }
    if (!this.fs) return;
    const rawName = (nameOverride ?? '').trim();
    if (!rawName) return;
    const safeName = SearchHelper.sanitizeFileName(rawName);
    if (!safeName) return;
    const targetPath = this.fs.combinePath([
      this.playlistService.getPlaylistsParentFolderPath(),
      safeName,
    ]);
    this.fs.ensureDir(targetPath);
    this.notifyPlaylistsUpdated();
  }

  async requestRenamePlaylistFolderAsync(folder: PlaylistFolder, newNameOverride?: string): Promise<void> {
    if (!folder.isModifiable) return;
    this.renamePlaylistFolderSubject.next(folder);
    if (this.handlers.onRenamePlaylistFolder && !newNameOverride) {
      await this.handlers.onRenamePlaylistFolder(folder);
      return;
    }
    if (!this.fs || !newNameOverride) return;
    const safeName = SearchHelper.sanitizeFileName(newNameOverride);
    if (!safeName || safeName === folder.name) return;
    const parent = this.fs.getDirectoryPath(folder.path);
    const nextPath = this.fs.combinePath([parent, safeName]);
    if (this.fs.exists(nextPath)) {
      await this.modalService.alert({
        title: this.translator.get('error'),
        message: this.translator.get('rename-playlist-folder-error'),
      });
      return;
    }
    this.fs.rename(folder.path, nextPath);
    this.notifyPlaylistsUpdated();
  }
}
