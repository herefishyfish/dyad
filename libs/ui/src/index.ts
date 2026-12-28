// Shell navigation & starter shell (kept compiling for apps/desktop)
export * from './shell-nav';
export * from './components/dyad-shell.component';

// Shared helpers
export * from './lib/utils/mason-helpers';

// 1. Icon system
export * from './lib/icons/icon-registry';
export * from './lib/icons/dp-icon.component';

// 2. Virtualized scrolling
export * from './lib/virtual-scroll/virtual-scroll.math';
export * from './lib/virtual-scroll/dp-virtual-list.component';
export * from './lib/virtual-scroll/dp-virtual-grid.component';

// 3. Interactive split pane
export * from './lib/split-pane/split-pane.math';
export * from './lib/split-pane/dp-split-pane.component';

// 4. Playback & slider controls
export * from './lib/playback/slider.math';
export * from './lib/playback/dp-slider.component';
export * from './lib/playback/wave-progress.math';
export * from './lib/playback/dp-wave-progress.component';
export * from './lib/playback/visualizer.math';
export * from './lib/playback/dp-visualizer.component';
export * from './lib/playback/dp-playback-indicator.component';
export * from './lib/playback/rating-love.math';
export * from './lib/playback/dp-love.component';

// 5. Overlays & chrome primitives
export * from './lib/overlays/dp-modal.service';
export * from './lib/overlays/dp-modal-host.component';
export * from './lib/overlays/dp-context-menu.service';
export * from './lib/overlays/dp-context-menu-host.component';
export * from './lib/overlays/dp-drawer.component';
export * from './lib/overlays/dp-notification-bar.component';

// 6. Dyad standard controls
export * from './lib/controls/dp-accent-button.component';
export * from './lib/controls/dp-transparent-button.component';
export * from './lib/controls/dp-icon-button.component';
export * from './lib/controls/dp-icon-text-button.component';
export * from './lib/controls/dp-toggle-switch.component';
export * from './lib/controls/dp-search-box.component';
export * from './lib/controls/dp-step-indicator.component';
export * from './lib/controls/dp-semantic-zoom.component';
export * from './lib/controls/dp-window-controls.component';

// 7. Theme definitions, design tokens & runtime token utilities
export * from './lib/theme/dyad-theme-tokens';
export * from './lib/theme/dyad-design-tokens';

// 8. Unified cross-platform motion system
export * from './lib/motion/dyad-motion';
