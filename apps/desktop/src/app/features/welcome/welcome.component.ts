import {
  ChangeDetectionStrategy,
  Component,
  Inject,
  NO_ERRORS_SCHEMA,
  Optional,
  inject,
  signal,
} from '@angular/core';
import { Router } from '@angular/router';
import {
  APP_INFO,
  CollectionIndexer,
  DYAD_SYSTEM_INTEGRATION,
  Folder,
  FolderRepository,
  ISystemIntegration,
  SettingsService,
  ThemeTokenService,
  TranslatorService,
} from '@dyad/core';
import {
  DpAccentButtonComponent,
  DpIconButtonComponent,
  DpIconComponent,
  DpIconTextButtonComponent,
  DpStepIndicatorComponent,
  DpToggleSwitchComponent,
  DpTransparentButtonComponent,
} from '@dyad/ui';
import { TitleBarComponent } from '../chrome/title-bar.component';

export type WelcomeStepId =
  | 'greeting'
  | 'language'
  | 'appearance'
  | 'music'
  | 'online'
  | 'donate'
  | 'done';

const WELCOME_STEPS: readonly WelcomeStepId[] = [
  'greeting',
  'language',
  'appearance',
  'music',
  'online',
  'donate',
  'done',
];

/**
 * 7-step Dyad Welcome onboarding wizard (`/welcome`):
 * greeting -> language (25 languages live) -> appearance (12 themes + light/dark) ->
 * music (native folder picker) -> online -> donate -> done.
 */
@Component({
  selector: 'dp-welcome-page',
  standalone: true,
  imports: [
    TitleBarComponent,
    DpIconComponent,
    DpIconButtonComponent,
    DpIconTextButtonComponent,
    DpAccentButtonComponent,
    DpTransparentButtonComponent,
    DpToggleSwitchComponent,
    DpStepIndicatorComponent,
  ],
  schemas: [NO_ERRORS_SCHEMA],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="dp-bg-main" style="display: flex; flex-direction: column; width: 100%; height: 100%;">
      <dp-title-bar [showBackButton]="false" [showMainMenu]="false" [showSwitchPlayer]="false" />

      <div style="display: flex; flex-direction: column; flex-grow: 1; padding: 28 40; min-height: 0; align-items: center;">
        <div style="display: flex; flex-direction: column; flex-grow: 1; width: 100%; max-width: 680; gap: 18; min-height: 0;">
          @switch (currentStepId()) {
            @case ('greeting') {
              <div style="display: flex; flex-direction: column; align-items: center; justify-content: center; flex-grow: 1; gap: 16;">
                <img [src]="brandLogoSrc" style="width: 72; height: 72; border-radius: 16;" />
                <span class="dp-font-brand" style="font-size: 32; color: var(--theme-primary-text);">Hi!</span>
                <span style="font-size: 16; color: var(--theme-primary-text);">Welcome to Dyad {{ appVersion }}</span>
                <span style="font-size: 13; color: var(--theme-secondary-text);">
                  Let's quickly set up your language, appearance, music folders, and online preferences.
                </span>
              </div>
            }

            @case ('language') {
              <span style="font-size: 22; font-weight: 600; color: var(--theme-primary-text);">Choose your language</span>
              <scroll style="flex-grow: 1;">
                <div style="display: flex; flex-direction: row; flex-wrap: wrap; gap: 8;">
                  @for (lang of translator.languages(); track lang.code) {
                    <div
                      class="dp-btn"
                      style="padding: 8 12; border-radius: 6; border-width: 1; background-color: transparent;"
                      [style.borderColor]="translator.currentLanguage().code === lang.code ? 'var(--theme-accent-color)' : 'var(--theme-button-border)'"
                      [style.backgroundColor]="translator.currentLanguage().code === lang.code ? 'var(--theme-selected-item-background)' : 'transparent'"
                      (tap)="translator.applyLanguage(lang.code)"
                    >
                      <span style="font-size: 13; color: var(--theme-primary-text);">
                        {{ lang.localizedName }}{{ lang.showEnglishName ? ' (' + lang.englishName + ')' : '' }}
                      </span>
                    </div>
                  }
                </div>
              </scroll>
            }

            @case ('appearance') {
              <span style="font-size: 22; font-weight: 600; color: var(--theme-primary-text);">Pick your look</span>
              <div style="display: flex; flex-direction: row; gap: 20;">
                <dp-toggle-switch
                  label="Use light theme"
                  [checked]="settings.settings().useLightBackgroundTheme"
                  (checkedChange)="themes.setUseLightBackgroundTheme($event)"
                />
                <dp-toggle-switch
                  label="Follow Windows theme"
                  [checked]="settings.settings().followSystemTheme"
                  (checkedChange)="themes.setFollowSystemTheme($event)"
                />
              </div>
              <scroll style="flex-grow: 1;">
                <div style="display: flex; flex-direction: row; flex-wrap: wrap; gap: 10;">
                  @for (theme of themes.themes(); track theme.name) {
                    <div
                      class="dp-btn"
                      style="display: flex; flex-direction: column; align-items: center; gap: 6; width: 100; padding: 10; border-radius: 6; border-width: 2; background-color: transparent;"
                      [style.borderColor]="themes.selectedTheme().name === theme.name ? 'var(--theme-accent-color)' : 'var(--theme-button-border)'"
                      (tap)="themes.selectThemeByName(theme.name)"
                    >
                      <div style="display: flex; flex-direction: row; width: 64; height: 26; border-radius: 4; overflow: hidden;">
                        <div style="flex-grow: 1; height: 26;" [style.backgroundColor]="theme.coreColors.primaryColor"></div>
                        <div style="flex-grow: 1; height: 26;" [style.backgroundColor]="theme.coreColors.accentColor"></div>
                        <div style="flex-grow: 1; height: 26;" [style.backgroundColor]="theme.coreColors.secondaryColor"></div>
                      </div>
                      <span style="font-size: 12; color: var(--theme-primary-text);">{{ theme.name }}</span>
                    </div>
                  }
                </div>
              </scroll>
            }

            @case ('music') {
              <span style="font-size: 22; font-weight: 600; color: var(--theme-primary-text);">Add your music folders</span>
              <span style="font-size: 13; color: var(--theme-secondary-text);">
                Select folders containing your audio library (MP3, FLAC, M4A, OGG, Opus, WAV, AIFF, AAC, WMA).
              </span>
              <div>
                <dp-icon-text-button icon="las la-plus" (pressed)="addFolderAsync()">Add folder...</dp-icon-text-button>
              </div>
              <scroll style="flex-grow: 1;">
                <div style="display: flex; flex-direction: column; gap: 6;">
                  @for (folder of folders(); track folder.folderId) {
                    <div
                      style="display: flex; flex-direction: row; align-items: center; justify-content: space-between; padding: 8 12; border-radius: 6; background-color: var(--theme-side-pane-background);"
                    >
                      <div style="display: flex; flex-direction: row; align-items: center; gap: 8;">
                        <dp-icon name="las la-folder" [size]="16" />
                        <span style="font-size: 13; color: var(--theme-primary-text);">{{ folder.path }}</span>
                      </div>
                      <dp-icon-button icon="las la-trash" [size]="15" [buttonSize]="28" (pressed)="removeFolder(folder)" />
                    </div>
                  }
                  @if (folders().length === 0) {
                    <span style="font-size: 13; color: var(--theme-secondary-text);">No folders added yet. You can also add them later in Manage Collection.</span>
                  }
                </div>
              </scroll>
            }

            @case ('online') {
              <span style="font-size: 22; font-weight: 600; color: var(--theme-primary-text);">Online features</span>
              <div style="display: flex; flex-direction: column; gap: 10;">
                <dp-toggle-switch
                  label="Check for updates automatically"
                  [checked]="settings.settings().checkForUpdates"
                  (checkedChange)="settings.set('checkForUpdates', $event)"
                />
                <dp-toggle-switch
                  label="Download lyrics online"
                  [checked]="settings.settings().downloadLyricsOnline"
                  (checkedChange)="settings.set('downloadLyricsOnline', $event)"
                />
                <dp-toggle-switch
                  label="Download artist information from Last.fm"
                  [checked]="settings.settings().downloadArtistInformationFromLastFm"
                  (checkedChange)="settings.set('downloadArtistInformationFromLastFm', $event)"
                />
                <dp-toggle-switch
                  label="Enable Discord Rich Presence"
                  [checked]="settings.settings().enableDiscordRichPresence"
                  (checkedChange)="settings.set('enableDiscordRichPresence', $event)"
                />
              </div>
            }

            @case ('donate') {
              <div style="display: flex; flex-direction: column; align-items: center; justify-content: center; flex-grow: 1; gap: 14;">
                <img [src]="brandLogoSrc" style="width: 56; height: 56; border-radius: 14;" />
                <span style="font-size: 22; font-weight: 600; color: var(--theme-primary-text);">Open-Source & MIT Licensed</span>
                <span style="font-size: 13; color: var(--theme-secondary-text);">
                  Dyad is free, MIT-licensed open-source software powered by Angular, NativeScript, MasonKit, and Rust.
                </span>
                <dp-accent-button (pressed)="openWebsite()">View on GitHub</dp-accent-button>
              </div>
            }

            @case ('done') {
              <div style="display: flex; flex-direction: column; align-items: center; justify-content: center; flex-grow: 1; gap: 14;">
                <dp-icon name="las la-check" [size]="48" color="var(--theme-accent-color)" />
                <span style="font-size: 24; font-weight: 600; color: var(--theme-primary-text);">All set!</span>
                <span style="font-size: 13; color: var(--theme-secondary-text);">
                  Click Finish to open your music collection.
                </span>
              </div>
            }
          }
        </div>

        <!-- Bottom wizard footer -->
        <div style="display: flex; flex-direction: row; align-items: center; justify-content: space-between; flex-shrink: 0; width: 100%; max-width: 680; padding-top: 16;">
          <dp-transparent-button [disabled]="stepIndex() === 0" (pressed)="previousStep()">Back</dp-transparent-button>

          <dp-step-indicator [totalSteps]="steps.length" [currentStep]="stepIndex()" [interactive]="true" (stepSelect)="stepIndex.set($event)" />

          @if (stepIndex() < steps.length - 1) {
            <dp-accent-button (pressed)="nextStep()">Next</dp-accent-button>
          } @else {
            <dp-accent-button (pressed)="finish()">Finish</dp-accent-button>
          }
        </div>
      </div>
    </div>
  `,
})
export class WelcomeComponent {
  readonly settings = inject(SettingsService);
  readonly themes = inject(ThemeTokenService);
  readonly translator = inject(TranslatorService);
  private readonly folderRepo = inject(FolderRepository, { optional: true });
  private readonly indexer = inject(CollectionIndexer, { optional: true });
  private readonly router = inject(Router, { optional: true });

  readonly appVersion = APP_INFO.version;
  readonly steps = WELCOME_STEPS;
  readonly stepIndex = signal<number>(0);
  readonly folders = signal<Folder[]>(this.folderRepo?.getFolders() ?? []);
  readonly brandLogoSrc: string;

  constructor(
    @Optional() @Inject(DYAD_SYSTEM_INTEGRATION) private readonly system?: ISystemIntegration,
  ) {
    const base = this.system?.getBundledAssetsDirectory() ?? '/assets';
    const sep = base.includes('\\') ? '\\' : '/';
    this.brandLogoSrc = `${base.replace(/[\\/]+$/, '')}${sep}images${sep}icon.png`;
  }

  currentStepId(): WelcomeStepId {
    return this.steps[this.stepIndex()] ?? 'greeting';
  }

  previousStep(): void {
    this.stepIndex.update((i) => Math.max(0, i - 1));
  }

  nextStep(): void {
    this.stepIndex.update((i) => Math.min(this.steps.length - 1, i + 1));
  }

  async addFolderAsync(): Promise<void> {
    if (!this.system || !this.folderRepo) return;
    const picked = await this.system.showSelectFolderDialogAsync('Select a music folder');
    if (!picked) return;
    if (!this.folderRepo.getFolderByPath(picked)) {
      this.folderRepo.addFolder(picked, 1);
      this.folders.set(this.folderRepo.getFolders());
    }
  }

  removeFolder(folder: Folder): void {
    if (!this.folderRepo) return;
    this.folderRepo.deleteFolder(folder.folderId);
    this.folders.set(this.folderRepo.getFolders());
  }

  openWebsite(): void {
    void this.system?.openExternalUrlAsync(APP_INFO.websiteUrl);
  }

  finish(): void {
    this.settings.set('showWelcome', false);
    if (this.folders().length > 0 && this.indexer) {
      void this.indexer.indexCollectionAsync(false);
    }
    void this.router?.navigateByUrl('/collection');
  }
}
