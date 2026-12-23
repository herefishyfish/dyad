import { Album, Artist, Genre, Playlist, TrackModel } from '../models/domain.models';
import { ArtistSplitter } from './artist-splitter';
import { SearchHelper } from './search-helper';

const NON_ASCII_RE = /[^\u0000-\u007f]/;
const parsedPrefixCache = new Map<string, readonly string[]>();

function getLowerPrefixesWithSpace(prefixesRaw: string): readonly string[] {
  if (!prefixesRaw) return [];
  let cached = parsedPrefixCache.get(prefixesRaw);
  if (!cached) {
    cached = ArtistSplitter.parseBracketedList(prefixesRaw)
      .map((p) => `${p.toLowerCase()} `)
      .filter((p) => p.length > 1);
    if (parsedPrefixCache.size > 64) {
      parsedPrefixCache.clear();
    }
    parsedPrefixCache.set(prefixesRaw, cached);
  }
  return cached;
}

function cmpAsc(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

export class SortHelper {
  static stripSortPrefix(text: string, prefixesRaw: string): string {
    const trimmed = (text ?? '').trim();
    if (!trimmed) return '';
    const prefixes = getLowerPrefixesWithSpace(prefixesRaw);
    if (prefixes.length === 0) return trimmed;
    const lower = trimmed.toLowerCase();
    for (let i = 0; i < prefixes.length; i++) {
      const pSpace = prefixes[i];
      if (lower.startsWith(pSpace)) {
        return trimmed.slice(pSpace.length).trim();
      }
    }
    return trimmed;
  }

  static normalizeForSort(text: string, prefixesRaw = ''): string {
    const stripped = prefixesRaw ? SortHelper.stripSortPrefix(text, prefixesRaw) : (text ?? '').trim();
    if (!stripped) return '';
    if (!NON_ASCII_RE.test(stripped)) {
      return stripped.toLowerCase();
    }
    return SearchHelper.removeAccents(stripped).toLowerCase();
  }

  static compareStrings(a: string, b: string, prefixesRaw = '', descending = false): number {
    const na = SortHelper.normalizeForSort(a, prefixesRaw);
    const nb = SortHelper.normalizeForSort(b, prefixesRaw);
    const cmp = cmpAsc(na, nb);
    return descending ? -cmp : cmp;
  }

  static sortArtists(artists: readonly Artist[], prefixesRaw: string, descending = false): Artist[] {
    const dir = descending ? -1 : 1;
    const keyed = artists.map((item) => ({
      item,
      pinned: item.isPinned ? 0 : 1,
      key: SortHelper.normalizeForSort(item.displayName, prefixesRaw),
    }));
    keyed.sort((a, b) => a.pinned - b.pinned || cmpAsc(a.key, b.key) * dir);
    return keyed.map((e) => e.item);
  }

  static sortGenres(genres: readonly Genre[], prefixesRaw: string, descending = false): Genre[] {
    const dir = descending ? -1 : 1;
    const keyed = genres.map((item) => ({
      item,
      key: SortHelper.normalizeForSort(item.displayName, prefixesRaw),
    }));
    keyed.sort((a, b) => cmpAsc(a.key, b.key) * dir);
    return keyed.map((e) => e.item);
  }

  static sortPlaylists(playlists: readonly Playlist[], descending = false): Playlist[] {
    const dir = descending ? -1 : 1;
    const keyed = playlists.map((item) => ({
      item,
      key: SortHelper.normalizeForSort(item.name, ''),
    }));
    keyed.sort((a, b) => cmpAsc(a.key, b.key) * dir);
    return keyed.map((e) => e.item);
  }

  static sortAlbums(
    albums: readonly Album[],
    order: string,
    prefixesRaw: string
  ): Album[] {
    switch (order) {
      case 'byDateAdded':
        return [...albums].sort((a, b) => b.dateAdded - a.dateAdded);
      case 'byDateCreated':
        return [...albums].sort((a, b) => b.dateFileCreated - a.dateFileCreated);
      case 'byLastPlayed':
        return [...albums].sort((a, b) => b.dateLastPlayed - a.dateLastPlayed);
      case 'random': {
        const list = [...albums];
        for (let i = list.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          [list[i], list[j]] = [list[j], list[i]];
        }
        return list;
      }
      case 'byAlbumArtist': {
        const keyed = albums.map((item) => ({
          item,
          artistKey: SortHelper.normalizeForSort(item.albumArtists[0] ?? '', prefixesRaw),
          titleKey: SortHelper.normalizeForSort(item.albumTitle, prefixesRaw),
        }));
        keyed.sort((a, b) => cmpAsc(a.artistKey, b.artistKey) || cmpAsc(a.titleKey, b.titleKey));
        return keyed.map((e) => e.item);
      }
      case 'byYearAscending': {
        const keyed = albums.map((item) => ({
          item,
          titleKey: SortHelper.normalizeForSort(item.albumTitle, prefixesRaw),
        }));
        keyed.sort((a, b) => a.item.year - b.item.year || cmpAsc(a.titleKey, b.titleKey));
        return keyed.map((e) => e.item);
      }
      case 'byYearDescending': {
        const keyed = albums.map((item) => ({
          item,
          titleKey: SortHelper.normalizeForSort(item.albumTitle, prefixesRaw),
        }));
        keyed.sort((a, b) => b.item.year - a.item.year || cmpAsc(a.titleKey, b.titleKey));
        return keyed.map((e) => e.item);
      }
      case 'byAlbumTitleDescending': {
        const keyed = albums.map((item) => ({
          item,
          titleKey: SortHelper.normalizeForSort(item.albumTitle, prefixesRaw),
        }));
        keyed.sort((a, b) => -cmpAsc(a.titleKey, b.titleKey));
        return keyed.map((e) => e.item);
      }
      case 'byAlbumTitleAscending':
      default: {
        const keyed = albums.map((item) => ({
          item,
          titleKey: SortHelper.normalizeForSort(item.albumTitle, prefixesRaw),
        }));
        keyed.sort((a, b) => cmpAsc(a.titleKey, b.titleKey));
        return keyed.map((e) => e.item);
      }
    }
  }

  static sortTracksByAlbum(tracks: readonly TrackModel[], prefixesRaw = ''): TrackModel[] {
    const keyed = tracks.map((item) => ({
      item,
      albumKey: SortHelper.normalizeForSort(item.albumTitle, prefixesRaw),
      titleKey: SortHelper.normalizeForSort(item.title, ''),
    }));
    keyed.sort(
      (a, b) =>
        cmpAsc(a.albumKey, b.albumKey) ||
        a.item.discNumber - b.item.discNumber ||
        a.item.trackNumber - b.item.trackNumber ||
        cmpAsc(a.titleKey, b.titleKey)
    );
    return keyed.map((e) => e.item);
  }

  static sortTracks(tracks: readonly TrackModel[], order: string, prefixesRaw = ''): TrackModel[] {
    switch (order) {
      case 'byTrackTitleAscending': {
        const keyed = tracks.map((item) => ({
          item,
          key: SortHelper.normalizeForSort(item.title, prefixesRaw),
        }));
        keyed.sort((a, b) => cmpAsc(a.key, b.key));
        return keyed.map((e) => e.item);
      }
      case 'byTrackTitleDescending': {
        const keyed = tracks.map((item) => ({
          item,
          key: SortHelper.normalizeForSort(item.title, prefixesRaw),
        }));
        keyed.sort((a, b) => -cmpAsc(a.key, b.key));
        return keyed.map((e) => e.item);
      }
      case 'byRating': {
        const keyed = tracks.map((item) => ({
          item,
          key: SortHelper.normalizeForSort(item.title, prefixesRaw),
        }));
        keyed.sort((a, b) => b.item.rating - a.item.rating || cmpAsc(a.key, b.key));
        return keyed.map((e) => e.item);
      }
      case 'none':
        return [...tracks];
      case 'byAlbum':
      default:
        return SortHelper.sortTracksByAlbum(tracks, prefixesRaw);
    }
  }
}
