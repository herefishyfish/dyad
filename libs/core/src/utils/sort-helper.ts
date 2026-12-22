import { Album, Artist, Genre, Playlist, TrackModel } from '../models/domain.models';
import { ArtistSplitter } from './artist-splitter';
import { SearchHelper } from './search-helper';

export class SortHelper {
  static stripSortPrefix(text: string, prefixesRaw: string): string {
    const trimmed = (text ?? '').trim();
    if (!trimmed) return '';
    const prefixes = ArtistSplitter.parseBracketedList(prefixesRaw);
    const lower = trimmed.toLowerCase();
    for (const prefix of prefixes) {
      const pLower = prefix.toLowerCase();
      if (lower.startsWith(`${pLower} `)) {
        return trimmed.slice(prefix.length + 1).trim();
      }
    }
    return trimmed;
  }

  static normalizeForSort(text: string, prefixesRaw = ''): string {
    const stripped = prefixesRaw ? SortHelper.stripSortPrefix(text, prefixesRaw) : (text ?? '').trim();
    return SearchHelper.removeAccents(stripped).toLowerCase();
  }

  static compareStrings(a: string, b: string, prefixesRaw = '', descending = false): number {
    const na = SortHelper.normalizeForSort(a, prefixesRaw);
    const nb = SortHelper.normalizeForSort(b, prefixesRaw);
    const cmp = na.localeCompare(nb);
    return descending ? -cmp : cmp;
  }

  static sortArtists(artists: readonly Artist[], prefixesRaw: string, descending = false): Artist[] {
    return [...artists].sort((a, b) => {
      if (a.isPinned && !b.isPinned) return -1;
      if (!a.isPinned && b.isPinned) return 1;
      return SortHelper.compareStrings(a.displayName, b.displayName, prefixesRaw, descending);
    });
  }

  static sortGenres(genres: readonly Genre[], prefixesRaw: string, descending = false): Genre[] {
    return [...genres].sort((a, b) => SortHelper.compareStrings(a.displayName, b.displayName, prefixesRaw, descending));
  }

  static sortPlaylists(playlists: readonly Playlist[], descending = false): Playlist[] {
    return [...playlists].sort((a, b) => SortHelper.compareStrings(a.name, b.name, '', descending));
  }

  static sortAlbums(
    albums: readonly Album[],
    order: string,
    prefixesRaw: string
  ): Album[] {
    const list = [...albums];
    switch (order) {
      case 'byAlbumTitleDescending':
        return list.sort((a, b) => SortHelper.compareStrings(a.albumTitle, b.albumTitle, prefixesRaw, true));
      case 'byDateAdded':
        return list.sort((a, b) => b.dateAdded - a.dateAdded);
      case 'byDateCreated':
        return list.sort((a, b) => b.dateFileCreated - a.dateFileCreated);
      case 'byAlbumArtist':
        return list.sort((a, b) =>
          SortHelper.compareStrings(a.albumArtists[0] ?? '', b.albumArtists[0] ?? '', prefixesRaw, false) ||
          SortHelper.compareStrings(a.albumTitle, b.albumTitle, prefixesRaw, false)
        );
      case 'byYearAscending':
        return list.sort((a, b) => a.year - b.year || SortHelper.compareStrings(a.albumTitle, b.albumTitle, prefixesRaw));
      case 'byYearDescending':
        return list.sort((a, b) => b.year - a.year || SortHelper.compareStrings(a.albumTitle, b.albumTitle, prefixesRaw));
      case 'byLastPlayed':
        return list.sort((a, b) => b.dateLastPlayed - a.dateLastPlayed);
      case 'random':
        for (let i = list.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          [list[i], list[j]] = [list[j], list[i]];
        }
        return list;
      case 'byAlbumTitleAscending':
      default:
        return list.sort((a, b) => SortHelper.compareStrings(a.albumTitle, b.albumTitle, prefixesRaw, false));
    }
  }

  static sortTracksByAlbum(tracks: readonly TrackModel[], prefixesRaw = ''): TrackModel[] {
    return [...tracks].sort((a, b) => {
      const albumCmp = SortHelper.compareStrings(a.albumTitle, b.albumTitle, prefixesRaw);
      if (albumCmp !== 0) return albumCmp;
      if (a.discNumber !== b.discNumber) return a.discNumber - b.discNumber;
      if (a.trackNumber !== b.trackNumber) return a.trackNumber - b.trackNumber;
      return SortHelper.compareStrings(a.title, b.title);
    });
  }

  static sortTracks(tracks: readonly TrackModel[], order: string, prefixesRaw = ''): TrackModel[] {
    switch (order) {
      case 'byTrackTitleAscending':
        return [...tracks].sort((a, b) => SortHelper.compareStrings(a.title, b.title, prefixesRaw, false));
      case 'byTrackTitleDescending':
        return [...tracks].sort((a, b) => SortHelper.compareStrings(a.title, b.title, prefixesRaw, true));
      case 'byRating':
        return [...tracks].sort((a, b) => b.rating - a.rating || SortHelper.compareStrings(a.title, b.title, prefixesRaw));
      case 'none':
        return [...tracks];
      case 'byAlbum':
      default:
        return SortHelper.sortTracksByAlbum(tracks, prefixesRaw);
    }
  }
}
