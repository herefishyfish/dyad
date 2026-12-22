export type RepeatMode = 'off' | 'all' | 'one';

export type PlaybackStatus = 'stopped' | 'playing' | 'paused';

export interface TrackSummary {
  id: string;
  title: string;
  artist: string;
  album: string;
  durationSeconds: number;
  accentHex?: string;
}

export interface PlaybackSnapshot {
  status: PlaybackStatus;
  currentTrack: TrackSummary | null;
  positionSeconds: number;
  volume: number;
  muted: boolean;
  shuffle: boolean;
  repeat: RepeatMode;
}

export function formatDuration(seconds: number): string {
  const clamped = Math.max(0, Math.floor(Number.isFinite(seconds) ? seconds : 0));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}
