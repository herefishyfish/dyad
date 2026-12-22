import { Inject, Injectable, Optional, signal } from '@angular/core';
import { DYAD_AUDIO_ENGINE, IAudioEngine } from '../adapters/platform-adapters';
import { EQUALIZER_FREQUENCIES, EQUALIZER_MANUAL_PRESET, EQUALIZER_PRESETS } from '../models/constants';
import { EqualizerPreset } from '../models/domain.models';
import { SettingsService } from '../settings/settings.service';

@Injectable({ providedIn: 'root' })
export class EqualizerService {
  readonly frequencies = EQUALIZER_FREQUENCIES;
  readonly presets: readonly EqualizerPreset[] = EQUALIZER_PRESETS;

  private readonly enabledSignal = signal<boolean>(false);
  private readonly presetIdSignal = signal<string>('flat');
  private readonly gainsSignal = signal<number[]>([0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);

  readonly isEnabled = this.enabledSignal.asReadonly();
  readonly selectedPresetId = this.presetIdSignal.asReadonly();
  readonly gains = this.gainsSignal.asReadonly();

  constructor(
    private readonly settings: SettingsService,
    @Optional() @Inject(DYAD_AUDIO_ENGINE) private readonly audioEngine?: IAudioEngine
  ) {
    this.loadFromSettings();
  }

  private loadFromSettings(): void {
    const enabled = this.settings.get('audioEqualizerEnabled');
    const preset = this.settings.get('audioEqualizerPreset') || 'flat';
    const gains = this.parseGains(this.settings.get('audioEqualizerGains'));
    this.enabledSignal.set(enabled);
    this.presetIdSignal.set(preset);
    this.gainsSignal.set(gains);
    this.pushToEngine();
  }

  setEnabled(enabled: boolean): void {
    this.enabledSignal.set(enabled);
    this.settings.set('audioEqualizerEnabled', enabled);
    this.pushToEngine();
  }

  selectPreset(presetId: string): void {
    const found = this.presets.find((p) => p.id === presetId);
    if (!found) {
      this.presetIdSignal.set(EQUALIZER_MANUAL_PRESET);
      this.settings.set('audioEqualizerPreset', EQUALIZER_MANUAL_PRESET);
      return;
    }
    const gains = [...found.gains];
    this.presetIdSignal.set(found.id);
    this.gainsSignal.set(gains);
    this.settings.set('audioEqualizerPreset', found.id);
    this.settings.set('audioEqualizerGains', gains.join(';'));
    this.pushToEngine();
  }

  setBandGain(bandIndex: number, gainDb: number): void {
    if (bandIndex < 0 || bandIndex >= EQUALIZER_FREQUENCIES.length) return;
    const clamped = Math.max(-12, Math.min(12, Math.round(gainDb * 10) / 10));
    const next = [...this.gainsSignal()];
    next[bandIndex] = clamped;
    this.gainsSignal.set(next);
    this.presetIdSignal.set(EQUALIZER_MANUAL_PRESET);
    this.settings.set('audioEqualizerPreset', EQUALIZER_MANUAL_PRESET);
    this.settings.set('audioEqualizerGains', next.join(';'));
    this.pushToEngine();
  }

  reset(): void {
    this.selectPreset('flat');
  }

  private parseGains(raw: string): number[] {
    const parts = (raw ?? '').split(';').map((s) => Number(s));
    const result: number[] = [];
    for (let i = 0; i < EQUALIZER_FREQUENCIES.length; i++) {
      const v = parts[i];
      result.push(Number.isFinite(v) ? Math.max(-12, Math.min(12, v)) : 0);
    }
    return result;
  }

  private pushToEngine(): void {
    if (!this.audioEngine) return;
    this.audioEngine.setEqualizerEnabled(this.enabledSignal());
    this.audioEngine.setEqualizerGains(this.gainsSignal());
  }
}
