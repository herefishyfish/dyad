import { IMetadataService, TrackMetadata, TrackMetadataPatch } from '@dyad/core';
import { getDyadNative, NativeMetadataBridge, toUint8Array } from './native-bridge.types';

export class WindowsMetadataAdapter implements IMetadataService {
  private readonly bridgeOverride?: NativeMetadataBridge;

  constructor(bridge?: NativeMetadataBridge) {
    this.bridgeOverride = bridge;
  }

  private get bridge(): NativeMetadataBridge {
    const b = this.bridgeOverride ?? getDyadNative()?.DyadMetadataBridge;
    if (!b) {
      throw new Error('DyadMetadataBridge is not available in the current runtime.');
    }
    return b;
  }

  async readMetadataAsync(filePath: string, options?: { skipPicture?: boolean }): Promise<TrackMetadata> {
    // Always skip base64 picture inside JSON and fetch binary cover directly as Uint8Array when requested
    const rawJson = await this.bridge.ReadJsonAsync(filePath, true);
    const parsed = JSON.parse(rawJson) as TrackMetadata & { pictureBase64?: string };
    delete parsed.pictureBase64;

    if (!options?.skipPicture) {
      const picBytes = await this.bridge.ReadPictureAsync(filePath);
      if (picBytes && picBytes.length > 0) {
        parsed.picture = toUint8Array(picBytes);
      }
    }

    return {
      path: parsed.path || filePath,
      bitRate: Number(parsed.bitRate ?? 0),
      sampleRate: Number(parsed.sampleRate ?? 0),
      durationInMilliseconds: Number(parsed.durationInMilliseconds ?? 0),
      mimeType: parsed.mimeType ?? 'application/octet-stream',
      title: parsed.title ?? '',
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

  async writeMetadataAsync(filePath: string, patch: TrackMetadataPatch): Promise<void> {
    const { picture, ...jsonPatch } = patch;
    let pictureMode = 0; // unchanged
    let pictureBytes: Uint8Array | null = null;

    if (picture === null) {
      pictureMode = 2; // remove
    } else if (picture instanceof Uint8Array) {
      pictureMode = 1; // set
      pictureBytes = picture;
    }

    await this.bridge.WriteJsonAsync(filePath, JSON.stringify(jsonPatch), pictureMode, pictureBytes);
  }
}
