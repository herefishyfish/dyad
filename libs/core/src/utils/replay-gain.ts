import { ReplayGainMode, TrackModel } from '../models/domain.models';

export interface ReplayGainSettings {
  enabled: boolean;
  mode: ReplayGainMode;
  preAmpDb: number;
  preventClipping: boolean;
}

export interface ReplayGainResult {
  mode: ReplayGainMode;
  gainDb: number;
  peak: number;
  preAmpDb: number;
  clippingEnabled: boolean;
  clippingCap?: number;
  multiplierBeforeClipping: number;
  multiplier: number;
  reason: string;
}

export class ReplayGainCalculator {
  /**
   * Computes ReplayGain linear multiplier per ReplayGain 1.0/2.0 spec,
   * matching upstream PlaybackService.computeReplayGain verbatim.
   */
  static compute(track: Pick<
    TrackModel,
    'replayGainTrackGain' | 'replayGainTrackPeak' | 'replayGainAlbumGain' | 'replayGainAlbumPeak'
  > | undefined, settings: ReplayGainSettings): ReplayGainResult {
    const mode: ReplayGainMode = settings.mode === 'album' ? 'album' : 'track';
    const preAmpDb = Math.max(-15, Math.min(15, Number.isFinite(settings.preAmpDb) ? settings.preAmpDb : 0));

    if (!track) {
      return {
        mode,
        gainDb: 0,
        peak: 0,
        preAmpDb,
        clippingEnabled: settings.preventClipping,
        multiplierBeforeClipping: 1,
        multiplier: 1,
        reason: 'no-track',
      };
    }

    if (!settings.enabled) {
      return {
        mode,
        gainDb: mode === 'album' ? track.replayGainAlbumGain : track.replayGainTrackGain,
        peak: mode === 'album' ? track.replayGainAlbumPeak : track.replayGainTrackPeak,
        preAmpDb,
        clippingEnabled: settings.preventClipping,
        multiplierBeforeClipping: 1,
        multiplier: 1,
        reason: 'normalization-disabled',
      };
    }

    const primaryGain = mode === 'album' ? track.replayGainAlbumGain : track.replayGainTrackGain;
    const primaryPeak = mode === 'album' ? track.replayGainAlbumPeak : track.replayGainTrackPeak;
    const fallbackGain = mode === 'album' ? track.replayGainTrackGain : track.replayGainAlbumGain;
    const fallbackPeak = mode === 'album' ? track.replayGainTrackPeak : track.replayGainAlbumPeak;

    let gainDb: number;
    let peak: number;
    let reason = 'applied';

    if (primaryGain !== 0 || primaryPeak !== 0) {
      gainDb = primaryGain;
      peak = primaryPeak;
    } else if (fallbackGain !== 0 || fallbackPeak !== 0) {
      gainDb = fallbackGain;
      peak = fallbackPeak;
      reason = 'applied-fallback';
    } else {
      return {
        mode,
        gainDb: 0,
        peak: 0,
        preAmpDb,
        clippingEnabled: settings.preventClipping,
        multiplierBeforeClipping: 1,
        multiplier: 1,
        reason: 'no-replaygain-tag',
      };
    }

    if (peak === 0) {
      peak = 1;
    }

    const multiplierBeforeClipping = Math.pow(10, (gainDb + preAmpDb) / 20);
    let multiplier = multiplierBeforeClipping;
    let clippingCap: number | undefined;

    if (settings.preventClipping && peak > 0) {
      clippingCap = 1 / peak;
      multiplier = Math.min(multiplier, clippingCap);
      if (multiplier < multiplierBeforeClipping) {
        reason = reason === 'applied-fallback' ? 'applied-fallback-with-clipping-cap' : 'applied-with-clipping-cap';
      }
    }

    return {
      mode,
      gainDb,
      peak,
      preAmpDb,
      clippingEnabled: settings.preventClipping,
      clippingCap,
      multiplierBeforeClipping,
      multiplier,
      reason,
    };
  }

  /**
   * Maps linear UI slider [0..1] to perceptual logarithmic volume gain [0..1]
   * (matches Dyad's MathExtensions.linearToLogarithmic: (exp(v * ln(100)) - 1) / 99, or v=0 -> 0).
   */
  static linearToLogarithmicVolume(linearVolume: number): number {
    const clamped = Math.max(0, Math.min(1, Number.isFinite(linearVolume) ? linearVolume : 0));
    if (clamped === 0) return 0;
    if (clamped === 1) return 1;
    return (Math.pow(100, clamped) - 1) / 99;
  }
}
