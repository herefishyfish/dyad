import { IMetadataService, TrackMetadata, TrackMetadataPatch } from '@dyad/core';
import {
  AndroidDyadCoreJni,
  fromJavaByteArray,
  getAndroidRustJni,
  readLastJniError,
  toJavaByteArray,
} from './mobile-rust-jni';

function parseTrackFraction(raw: string | null | undefined): [number, number] {
  if (!raw) return [0, 0];
  const parts = String(raw).split('/');
  const first = parseInt(parts[0], 10);
  const second = parts.length > 1 ? parseInt(parts[1], 10) : 0;
  return [Number.isFinite(first) ? first : 0, Number.isFinite(second) ? second : 0];
}

function parseFallbackFromPath(filePath: string): { title: string; artist: string; album: string } {
  const norm = (filePath ?? '').replace(/\\/g, '/');
  const segments = norm.split('/').filter(Boolean);
  const fileName = segments[segments.length - 1] ?? 'Unknown Track';
  const dot = fileName.lastIndexOf('.');
  const stem = dot > 0 ? fileName.slice(0, dot) : fileName;
  const parentDir = segments.length >= 2 ? segments[segments.length - 2] : '';

  const dashSplit = stem.split(' - ');
  if (dashSplit.length >= 2) {
    return {
      artist: dashSplit[0].trim(),
      title: dashSplit.slice(1).join(' - ').trim(),
      album: parentDir,
    };
  }
  return { title: stem, artist: '', album: parentDir };
}

/**
 * Mobile audio metadata adapter:
 * - Android (primary): Shared Rust `lofty` via JNI for full multi-format tag read & write
 *   (ID3v1/v2, Vorbis/FLAC, Opus, MP4/M4A, WAV, AIFF + POPM rating + ReplayGain + embedded cover art).
 * - Fallback: `android.media.MediaMetadataRetriever` or filename/directory parsing.
 */
export class MobileMetadataAdapter implements IMetadataService {
  private readonly jniOverride?: AndroidDyadCoreJni;

  constructor(jni?: AndroidDyadCoreJni) {
    this.jniOverride = jni;
  }

  private get rustJni(): AndroidDyadCoreJni | null {
    return getAndroidRustJni(this.jniOverride);
  }

  async readMetadataAsync(filePath: string, options?: { skipPicture?: boolean }): Promise<TrackMetadata> {
    const jni = this.rustJni;
    if (jni) {
      const rawJson = jni.nativeMetaReadJson(filePath, true);
      if (rawJson) {
        const parsed = JSON.parse(String(rawJson)) as TrackMetadata & { pictureBase64?: string };
        delete parsed.pictureBase64;

        if (!options?.skipPicture) {
          const picRaw = jni.nativeMetaReadPicture(filePath);
          if (picRaw && picRaw.length > 0) {
            parsed.picture = fromJavaByteArray(picRaw);
          }
        }

        const fallback = parseFallbackFromPath(filePath);
        return {
          path: parsed.path || filePath,
          bitRate: Number(parsed.bitRate ?? 0),
          sampleRate: Number(parsed.sampleRate ?? 0),
          durationInMilliseconds: Number(parsed.durationInMilliseconds ?? 0),
          mimeType: parsed.mimeType ?? 'application/octet-stream',
          title: parsed.title || fallback.title,
          album: parsed.album ?? '',
          albumArtists: Array.isArray(parsed.albumArtists) ? parsed.albumArtists : [],
          artists: Array.isArray(parsed.artists) ? parsed.artists : [],
          genres: Array.isArray(parsed.genres) ? parsed.genres : [],
          comment: parsed.comment ?? '',
          grouping: parsed.grouping ?? '',
          year: Number(parsed.year ?? 0),
          trackNumber: Number(parsed.trackNumber ?? 0),
          trackCount: Number(parsed.trackCount ?? 0),
          discNumber: Number(parsed.discNumber ?? 0),
          discCount: Number(parsed.discCount ?? 0),
          lyrics: parsed.lyrics ?? '',
          rating: Number(parsed.rating ?? 0),
          composers: Array.isArray(parsed.composers) ? parsed.composers : [],
          conductor: parsed.conductor ?? '',
          beatsPerMinute: Number(parsed.beatsPerMinute ?? 0),
          replayGainTrackGain: Number(parsed.replayGainTrackGain ?? 0),
          replayGainTrackPeak: Number(parsed.replayGainTrackPeak ?? 0),
          replayGainAlbumGain: Number(parsed.replayGainAlbumGain ?? 0),
          replayGainAlbumPeak: Number(parsed.replayGainAlbumPeak ?? 0),
          picture: parsed.picture,
        };
      }
    }

    const fallback = parseFallbackFromPath(filePath);
    const meta: TrackMetadata = {
      path: filePath,
      bitRate: 0,
      sampleRate: 0,
      durationInMilliseconds: 0,
      mimeType: '',
      title: fallback.title,
      album: fallback.album,
      albumArtists: fallback.artist ? [fallback.artist] : [],
      artists: fallback.artist ? [fallback.artist] : [],
      genres: [],
      comment: '',
      grouping: '',
      year: 0,
      trackNumber: 0,
      trackCount: 0,
      discNumber: 0,
      discCount: 0,
      lyrics: '',
      rating: 0,
      composers: [],
      conductor: '',
      beatsPerMinute: 0,
      replayGainTrackGain: 0,
      replayGainTrackPeak: 0,
      replayGainAlbumGain: 0,
      replayGainAlbumPeak: 0,
    };

    if (
      typeof __ANDROID__ !== 'undefined' &&
      __ANDROID__ &&
      typeof android !== 'undefined' &&
      android?.media?.MediaMetadataRetriever
    ) {
      const mmr = new android.media.MediaMetadataRetriever();
      try {
        mmr.setDataSource(filePath);
        const R = android.media.MediaMetadataRetriever;

        const title = mmr.extractMetadata(R.METADATA_KEY_TITLE);
        const artist = mmr.extractMetadata(R.METADATA_KEY_ARTIST);
        const album = mmr.extractMetadata(R.METADATA_KEY_ALBUM);
        const albumArtist = mmr.extractMetadata(R.METADATA_KEY_ALBUMARTIST);
        const genre = mmr.extractMetadata(R.METADATA_KEY_GENRE);
        const composer = mmr.extractMetadata(R.METADATA_KEY_COMPOSER);
        const yearStr = mmr.extractMetadata(R.METADATA_KEY_YEAR);
        const trackStr = mmr.extractMetadata(R.METADATA_KEY_CD_TRACK_NUMBER);
        const discStr = mmr.extractMetadata(R.METADATA_KEY_DISC_NUMBER);
        const durationStr = mmr.extractMetadata(R.METADATA_KEY_DURATION);
        const bitrateStr = mmr.extractMetadata(R.METADATA_KEY_BITRATE);
        const mime = mmr.extractMetadata(R.METADATA_KEY_MIMETYPE);

        if (title) meta.title = String(title);
        if (artist) meta.artists = [String(artist)];
        if (album) meta.album = String(album);
        if (albumArtist) meta.albumArtists = [String(albumArtist)];
        if (genre) meta.genres = [String(genre)];
        if (composer) meta.composers = [String(composer)];
        if (mime) meta.mimeType = String(mime);

        const year = parseInt(String(yearStr ?? ''), 10);
        if (Number.isFinite(year) && year > 0) meta.year = year;

        const [trackNum, trackCount] = parseTrackFraction(trackStr);
        meta.trackNumber = trackNum;
        meta.trackCount = trackCount;

        const [discNum, discCount] = parseTrackFraction(discStr);
        meta.discNumber = discNum;
        meta.discCount = discCount;

        const durationMs = parseInt(String(durationStr ?? ''), 10);
        if (Number.isFinite(durationMs) && durationMs > 0) meta.durationInMilliseconds = durationMs;

        const bitrateBps = parseInt(String(bitrateStr ?? ''), 10);
        if (Number.isFinite(bitrateBps) && bitrateBps > 0) meta.bitRate = Math.round(bitrateBps / 1000);

        if (!options?.skipPicture) {
          const pic = mmr.getEmbeddedPicture();
          if (pic && pic.length > 0) {
            meta.picture = fromJavaByteArray(pic);
          }
        }
      } catch {
        // Keep parsed filename fallback
      } finally {
        try {
          mmr.release();
        } catch {
          // Ignore
        }
      }
    }

    return meta;
  }

  async writeMetadataAsync(filePath: string, patch: TrackMetadataPatch): Promise<void> {
    const jni = this.rustJni;
    if (!jni) {
      return;
    }

    const { picture, ...jsonPatch } = patch;
    let pictureMode = 0; // unchanged
    let pictureBytes: unknown | null = null;

    if (picture === null) {
      pictureMode = 2; // remove
    } else if (picture instanceof Uint8Array) {
      pictureMode = 1; // set
      pictureBytes = toJavaByteArray(picture);
    }

    const rc = jni.nativeMetaWriteJson(filePath, JSON.stringify(jsonPatch), pictureMode, pictureBytes);
    if (rc !== 0) {
      throw new Error(readLastJniError(jni, `Failed to write metadata to ${filePath}`));
    }
  }
}
