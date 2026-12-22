import { IMetadataService, TrackMetadata, TrackMetadataPatch } from '@dyad/core';
import { WebFileSystemAdapter } from './web-file-system.adapter';

function readSyncSafeInt(bytes: Uint8Array, offset: number): number {
  return (
    ((bytes[offset] & 0x7f) << 21) |
    ((bytes[offset + 1] & 0x7f) << 14) |
    ((bytes[offset + 2] & 0x7f) << 7) |
    (bytes[offset + 3] & 0x7f)
  );
}

function readUint32BE(bytes: Uint8Array, offset: number): number {
  return (
    ((bytes[offset] << 24) |
      (bytes[offset + 1] << 16) |
      (bytes[offset + 2] << 8) |
      bytes[offset + 3]) >>>
    0
  );
}

function decodeId3Text(payload: Uint8Array): string {
  if (payload.length <= 1) return '';
  const encoding = payload[0];
  const body = payload.subarray(1);
  try {
    if (encoding === 1 || encoding === 2) {
      const decoder = new TextDecoder(encoding === 2 ? 'utf-16be' : 'utf-16');
      return decoder.decode(body).replace(/\0+$/g, '').trim();
    }
    if (encoding === 3) {
      return new TextDecoder('utf-8').decode(body).replace(/\0+$/g, '').trim();
    }
    return new TextDecoder('latin1').decode(body).replace(/\0+$/g, '').trim();
  } catch {
    return new TextDecoder('utf-8').decode(body).replace(/\0+$/g, '').trim();
  }
}

function extractApicBytes(payload: Uint8Array): Uint8Array | undefined {
  if (payload.length < 6) return undefined;
  const encoding = payload[0];
  let idx = 1;
  while (idx < payload.length && payload[idx] !== 0) idx++;
  idx += 2; // skip null terminator + picture type byte
  if (encoding === 1 || encoding === 2) {
    while (idx + 1 < payload.length && !(payload[idx] === 0 && payload[idx + 1] === 0)) idx += 2;
    idx += 2;
  } else {
    while (idx < payload.length && payload[idx] !== 0) idx++;
    idx += 1;
  }
  if (idx >= payload.length) return undefined;
  return payload.slice(idx);
}

function parseFallback(filePath: string): { title: string; artist: string; album: string } {
  const norm = (filePath ?? '').replace(/\\/g, '/');
  const parts = norm.split('/').filter(Boolean);
  const fileName = parts[parts.length - 1] ?? 'Unknown Track';
  const dot = fileName.lastIndexOf('.');
  const stem = dot > 0 ? fileName.slice(0, dot) : fileName;
  const parent = parts.length >= 2 ? parts[parts.length - 2] : '';
  const split = stem.split(' - ');
  if (split.length >= 2) {
    return { artist: split[0].trim(), title: split.slice(1).join(' - ').trim(), album: parent };
  }
  return { title: stem, artist: '', album: parent };
}

/**
 * Browser audio metadata reader supporting ID3v2.3/2.4 tags + APIC embedded artwork,
 * `HTMLAudioElement` duration probing, and clean filename/directory fallbacks.
 */
export class WebMetadataAdapter implements IMetadataService {
  constructor(private readonly fs: WebFileSystemAdapter) {}

  async readMetadataAsync(filePath: string, options?: { skipPicture?: boolean }): Promise<TrackMetadata> {
    const fb = parseFallback(filePath);
    const meta: TrackMetadata = {
      path: filePath,
      bitRate: 0,
      sampleRate: 44100,
      durationInMilliseconds: 0,
      mimeType: this.fs.getBrowserFile(filePath)?.type ?? '',
      title: fb.title,
      album: fb.album,
      albumArtists: fb.artist ? [fb.artist] : [],
      artists: fb.artist ? [fb.artist] : [],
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

    try {
      const file = this.fs.getBrowserFile(filePath);
      if (file) {
        const headerSlice = new Uint8Array(await file.slice(0, 10).arrayBuffer());
        if (headerSlice.length >= 10 && headerSlice[0] === 0x49 && headerSlice[1] === 0x44 && headerSlice[2] === 0x33) {
          const major = headerSlice[3];
          const tagSize = readSyncSafeInt(headerSlice, 6);
          const tagBytes = new Uint8Array(await file.slice(10, Math.min(file.size, 10 + tagSize)).arrayBuffer());
          this.parseId3v2Frames(tagBytes, major, meta, Boolean(options?.skipPicture));
        }

        const durationSec = await this.probeAudioDurationSecondsAsync(filePath);
        if (durationSec > 0) {
          meta.durationInMilliseconds = Math.round(durationSec * 1000);
        }
      }
    } catch {
      // Keep fallback metadata
    }

    return meta;
  }

  async writeMetadataAsync(_filePath: string, _patch: TrackMetadataPatch): Promise<void> {
    // Browser sandbox cannot mutate arbitrary local audio files directly without a FileSystemWritableFileStream.
  }

  private parseId3v2Frames(bytes: Uint8Array, major: number, meta: TrackMetadata, skipPicture: boolean): void {
    if (major < 3) return;
    let offset = 0;
    while (offset + 10 <= bytes.length) {
      if (bytes[offset] === 0) break;
      const frameId = String.fromCharCode(
        bytes[offset],
        bytes[offset + 1],
        bytes[offset + 2],
        bytes[offset + 3]
      );
      const frameSize = major === 4 ? readSyncSafeInt(bytes, offset + 4) : readUint32BE(bytes, offset + 4);
      if (frameSize <= 0 || offset + 10 + frameSize > bytes.length) break;

      const payload = bytes.subarray(offset + 10, offset + 10 + frameSize);
      offset += 10 + frameSize;

      switch (frameId) {
        case 'TIT2': {
          const v = decodeId3Text(payload);
          if (v) meta.title = v;
          break;
        }
        case 'TPE1': {
          const v = decodeId3Text(payload);
          if (v) meta.artists = [v];
          break;
        }
        case 'TPE2': {
          const v = decodeId3Text(payload);
          if (v) meta.albumArtists = [v];
          break;
        }
        case 'TALB': {
          const v = decodeId3Text(payload);
          if (v) meta.album = v;
          break;
        }
        case 'TCON': {
          const v = decodeId3Text(payload);
          if (v) meta.genres = [v];
          break;
        }
        case 'TYER':
        case 'TDRC': {
          const y = parseInt(decodeId3Text(payload).slice(0, 4), 10);
          if (Number.isFinite(y) && y > 0) meta.year = y;
          break;
        }
        case 'TRCK': {
          const parts = decodeId3Text(payload).split('/');
          const n = parseInt(parts[0], 10);
          const total = parseInt(parts[1] ?? '0', 10);
          if (Number.isFinite(n)) meta.trackNumber = n;
          if (Number.isFinite(total)) meta.trackCount = total;
          break;
        }
        case 'TPOS': {
          const parts = decodeId3Text(payload).split('/');
          const n = parseInt(parts[0], 10);
          const total = parseInt(parts[1] ?? '0', 10);
          if (Number.isFinite(n)) meta.discNumber = n;
          if (Number.isFinite(total)) meta.discCount = total;
          break;
        }
        case 'TBPM': {
          const bpm = parseInt(decodeId3Text(payload), 10);
          if (Number.isFinite(bpm)) meta.beatsPerMinute = bpm;
          break;
        }
        case 'APIC': {
          if (!skipPicture && !meta.picture) {
            meta.picture = extractApicBytes(payload);
          }
          break;
        }
      }
    }
  }

  private probeAudioDurationSecondsAsync(filePath: string): Promise<number> {
    if (typeof Audio === 'undefined') return Promise.resolve(0);
    return new Promise<number>((resolve) => {
      const audio = new Audio();
      const timeout = setTimeout(() => resolve(0), 1500);
      audio.preload = 'metadata';
      audio.onloadedmetadata = () => {
        clearTimeout(timeout);
        resolve(Number.isFinite(audio.duration) ? audio.duration : 0);
      };
      audio.onerror = () => {
        clearTimeout(timeout);
        resolve(0);
      };
      audio.src = this.fs.getObjectUrl(filePath);
    });
  }
}
