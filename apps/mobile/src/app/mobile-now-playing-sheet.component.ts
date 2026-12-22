import { ChangeDetectionStrategy, Component, NO_ERRORS_SCHEMA, computed, inject, signal } from '@angular/core';
import { LoopMode, LyricsParser, TrackModel } from '@dyad/core';
import {
  DpDrawerComponent,
  DpIconComponent,
  DpLoveComponent,
  DpPlaybackIndicatorComponent,
  DpRatingComponent,
  DpVirtualListComponent,
  DpWaveProgressComponent,
} from '@dyad/ui';
import { MobileAppStateService } from './mobile-app-state.service';

@Component({
  selector: 'dp-mobile-now-playing-sheet',
  standalone: true,
  imports: [
    DpIconComponent,
    DpWaveProgressComponent,
    DpRatingComponent,
    DpLoveComponent,
    DpDrawerComponent,
    DpVirtualListComponent,
    DpPlaybackIndicatorComponent,
  ],
  schemas: [NO_ERRORS_SCHEMA],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (state.nowPlayingOpen()) {
      <div class="m-np-overlay" [style.backgroundColor]="state.mainBg()">
        <!-- Header -->
        <div class="m-np-header">
          <div class="dp-btn m-icon-touch" (tap)="state.nowPlayingOpen.set(false)">
            <dp-icon name="las la-angle-down" [size]="22" [color]="state.primaryText()" />
          </div>
          <span class="m-np-header-title" [style.color]="state.secondaryText()">NOW PLAYING</span>
          <div class="dp-btn m-icon-touch" (tap)="state.equalizerOpen.set(true)">
            <dp-icon name="las la-sliders-h" [size]="20" [color]="state.primaryText()" />
          </div>
        </div>

        <!-- Cover Art OR Lyrics Panel -->
        <div class="m-np-stage">
          @if (!showLyrics()) {
            <div class="m-np-art" [style.backgroundColor]="coverFallbackColor()">
              @if (currentTrack()?.artworkId) {
                <img class="m-np-art-img" [src]="currentTrack()!.artworkId" />
              } @else {
                <dp-icon name="las la-music" [size]="76" color="#ffffff" />
              }
            </div>
          } @else {
            <scroll class="m-np-lyrics-scroll">
              <div class="m-np-lyrics-box">
                @if (state.lyricsLoading()) {
                  <span class="m-np-lyrics-empty" [style.color]="state.secondaryText()">Loading lyrics...</span>
                } @else if (syncedLines().length > 0) {
                  @for (line of syncedLines(); track $index) {
                    <div class="dp-btn m-lyric-line" (tap)="seekTo(line.startTimeSeconds)">
                      <span
                        class="m-lyric-text"
                        [style.color]="$index === activeLyricIndex() ? state.accentColor() : state.secondaryText()"
                      >{{ line.text }}</span>
                    </div>
                  }
                } @else if (plainLyrics()) {
                  <span class="m-np-lyrics-plain" [style.color]="state.primaryText()">{{ plainLyrics() }}</span>
                } @else {
                  <span class="m-np-lyrics-empty" [style.color]="state.secondaryText()">No lyrics available for this track.</span>
                }
              </div>
            </scroll>
          }
        </div>

        <!-- Track Info + Rating/Love -->
        <div class="m-np-meta-row">
          <div class="m-np-meta-text">
            <span class="m-np-title" [style.color]="state.primaryText()">{{ currentTrack()?.title || 'Nothing Playing' }}</span>
            <span class="m-np-artist" [style.color]="state.secondaryText()">{{ currentTrack()?.artists?.join(', ') || '' }}</span>
          </div>
          <div class="m-np-feedback">
            <dp-love
              [love]="currentTrack()?.love ?? 0"
              [size]="20"
              [accentColor]="state.accentColor()"
              (loveChange)="state.updateCurrentTrackLove($event)"
            />
          </div>
        </div>

        <div class="m-np-rating-row">
          <dp-rating
            [rating]="currentTrack()?.rating ?? 0"
            [size]="18"
            [accentColor]="state.accentColor()"
            (ratingChange)="state.updateCurrentTrackRating($event)"
          />
          <span class="m-np-album" [style.color]="state.secondaryText()">{{ currentTrack()?.albumTitle || '' }}</span>
        </div>

        <!-- Scrubber -->
        <div class="m-np-scrubber">
          <dp-wave-progress
            [progressSeconds]="playbackState().progress.progressSeconds"
            [totalSeconds]="playbackState().progress.totalSeconds"
            [isPlaying]="playbackState().canPause"
            [showWave]="state.settings.settings().showWaveProgress"
            [thick]="true"
            [accentColor]="state.accentColor()"
            (seekSeconds)="seekTo($event)"
          />
          <div class="m-np-times">
            <span class="m-time-text" [style.color]="state.secondaryText()">{{ state.formatDuration(playbackState().progress.progressSeconds) }}</span>
            <span class="m-time-text" [style.color]="state.secondaryText()">{{ state.formatDuration(playbackState().progress.totalSeconds) }}</span>
          </div>
        </div>

        <!-- Touch Transport Controls -->
        <div class="m-np-controls">
          <div class="dp-btn m-icon-touch" (tap)="state.playback.toggleIsShuffled()">
            <dp-icon name="las la-random" [size]="22" [color]="playbackState().isShuffled ? state.accentColor() : state.secondaryText()" />
          </div>
          <div class="dp-btn m-icon-touch" (tap)="state.playback.playPreviousAsync()">
            <dp-icon name="las la-step-backward" [size]="28" [color]="state.primaryText()" />
          </div>
          <div class="dp-btn m-np-play-circle" [style.backgroundColor]="state.accentColor()" (tap)="state.playback.togglePlaybackAsync()">
            <dp-icon [name]="playbackState().canPause ? 'las la-pause' : 'las la-play'" [size]="30" color="#ffffff" />
          </div>
          <div class="dp-btn m-icon-touch" (tap)="state.playback.playNextAsync()">
            <dp-icon name="las la-step-forward" [size]="28" [color]="state.primaryText()" />
          </div>
          <div class="dp-btn m-icon-touch" (tap)="state.playback.toggleLoopMode()">
            <dp-icon [name]="loopIcon()" [size]="22" [color]="playbackState().loopMode !== LoopMode.None ? state.accentColor() : state.secondaryText()" />
          </div>
        </div>

        <!-- Bottom Action Bar (Lyrics / Queue / EQ) -->
        <div class="m-np-actions">
          <div class="dp-btn m-np-action-btn" (tap)="toggleLyrics()">
            <dp-icon name="las la-microphone" [size]="18" [color]="showLyrics() ? state.accentColor() : state.secondaryText()" />
            <span class="m-np-action-label" [style.color]="showLyrics() ? state.accentColor() : state.secondaryText()">Lyrics</span>
          </div>
          <div class="dp-btn m-np-action-btn" (tap)="queueOpen.set(true)">
            <dp-icon name="las la-list-ul" [size]="18" [color]="state.secondaryText()" />
            <span class="m-np-action-label" [style.color]="state.secondaryText()">Queue ({{ playbackState().queue.length }})</span>
          </div>
          <div class="dp-btn m-np-action-btn" (tap)="state.equalizerOpen.set(true)">
            <dp-icon name="las la-sliders-h" [size]="18" [color]="state.equalizer.isEnabled() ? state.accentColor() : state.secondaryText()" />
            <span class="m-np-action-label" [style.color]="state.equalizer.isEnabled() ? state.accentColor() : state.secondaryText()">EQ</span>
          </div>
        </div>

        <!-- Queue Bottom Sheet -->
        <dp-drawer
          position="bottom"
          [size]="420"
          [title]="'Playback Queue (' + playbackState().queue.length + ')'"
          [open]="queueOpen()"
          (openChange)="queueOpen.set($event)"
        >
          <div class="m-list-fill">
            <dp-virtual-list [items]="playbackState().queue" [itemHeight]="56">
              <ng-template let-track>
                <div class="dp-btn m-track-row" (tap)="playQueued(track)">
                  @if (currentTrack()?.path === track.path) {
                    <dp-playback-indicator [isPlaying]="playbackState().canPause" [color]="state.accentColor()" />
                  } @else {
                    <dp-icon name="las la-music" [size]="16" [color]="state.secondaryText()" />
                  }
                  <div class="m-track-info">
                    <span class="m-row-title" [style.color]="currentTrack()?.path === track.path ? state.accentColor() : state.primaryText()">{{ track.title }}</span>
                    <span class="m-row-sub" [style.color]="state.secondaryText()">{{ track.artists.join(', ') }}</span>
                  </div>
                  <span class="m-row-dur" [style.color]="state.secondaryText()">{{ state.formatDuration(track.durationInSeconds) }}</span>
                </div>
              </ng-template>
            </dp-virtual-list>
          </div>
        </dp-drawer>
      </div>
    }
  `,
})
export class MobileNowPlayingSheetComponent {
  readonly state = inject(MobileAppStateService);
  readonly LoopMode = LoopMode;

  readonly showLyrics = signal<boolean>(false);
  readonly queueOpen = signal<boolean>(false);

  readonly playbackState = computed(() => this.state.playback.state());
  readonly currentTrack = computed(() => this.playbackState().currentTrack);

  readonly syncedLines = computed(() => this.state.currentLyrics()?.syncedLines ?? []);
  readonly plainLyrics = computed(() => this.state.currentLyrics()?.plainText ?? '');
  readonly activeLyricIndex = computed(() =>
    LyricsParser.getActiveLineIndex(this.syncedLines(), this.playbackState().progress.progressSeconds)
  );

  readonly coverFallbackColor = computed(() => {
    const t = this.currentTrack();
    return this.state.colorForKey(t?.albumKey || t?.title || 'dyad');
  });

  readonly loopIcon = computed(() =>
    this.playbackState().loopMode === LoopMode.One ? 'las la-redo-alt' : 'las la-sync'
  );

  toggleLyrics(): void {
    const next = !this.showLyrics();
    this.showLyrics.set(next);
    if (next) {
      void this.state.loadLyricsForTrackAsync();
    }
  }

  seekTo(seconds: number): void {
    void this.state.playback.skipToSecondsAsync(seconds);
  }

  playQueued(track: TrackModel): void {
    void this.state.playback.playQueuedTrackAsync(track);
  }
}
