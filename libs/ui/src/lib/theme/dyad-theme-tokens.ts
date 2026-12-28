import { buildDyadSurfaceTokens } from './dyad-design-tokens';

export interface DpThemeCoreColors {
  readonly primaryColor: string;
  readonly secondaryColor: string;
  readonly accentColor: string;
}

export interface DpThemeNeutralColors {
  readonly windowButtonIcon: string;
  readonly hoveredItemBackground: string;
  readonly selectedItemBackground: string;
  readonly tabText: string;
  readonly selectedTabText: string;
  readonly mainBackground: string;
  readonly headerBackground: string;
  readonly footerBackground: string;
  readonly sidePaneBackground: string;
  readonly primaryText: string;
  readonly secondaryText: string;
  readonly sliderBackground: string;
  readonly sliderThumbBackground: string;
  readonly albumCoverBackground: string;
  readonly headerSeparator: string;
  readonly paneSeparators: string;
  readonly settingsSeparators: string;
  readonly contextMenuSeparators: string;
  readonly scrollBars: string;
  readonly searchBox: string;
  readonly searchBoxText: string;
  readonly searchBoxIcon: string;
  readonly dialogBackground: string;
  readonly primaryButtonText: string;
  readonly secondaryButtonBackground: string;
  readonly secondaryButtonText: string;
  readonly tooltipText: string;
  readonly buttonBorder: string;
  readonly highlightForeground: string;
}

export interface DpThemeDefinition {
  readonly name: string;
  readonly coreColors: DpThemeCoreColors;
  readonly darkColors: DpThemeNeutralColors;
  readonly lightColors: DpThemeNeutralColors;
  readonly centerAlbumInfoText: boolean;
}

export type DpThemeTokenMap = Record<string, string>;

function defaultDarkNeutral(scrollBars: string): DpThemeNeutralColors {
  return {
    windowButtonIcon: '#808080',
    hoveredItemBackground: 'rgba(255, 255, 255, 0.05)',
    selectedItemBackground: 'rgba(255, 255, 255, 0.1)',
    tabText: '#777777',
    selectedTabText: '#ffffff',
    mainBackground: '#1b1b1b',
    headerBackground: '#121212',
    footerBackground: '#121212',
    sidePaneBackground: '#181818',
    primaryText: '#ffffff',
    secondaryText: '#7f7f7f',
    sliderBackground: '#2e2e2e',
    sliderThumbBackground: '#ffffff',
    albumCoverBackground: '#212121',
    headerSeparator: 'transparent',
    paneSeparators: 'transparent',
    settingsSeparators: '#373737',
    contextMenuSeparators: '#373737',
    scrollBars,
    searchBox: '#212121',
    searchBoxText: '#ffffff',
    searchBoxIcon: '#7f7f7f',
    dialogBackground: '#121212',
    primaryButtonText: '#ffffff',
    secondaryButtonBackground: '#373737',
    secondaryButtonText: '#ffffff',
    tooltipText: '#ffffff',
    buttonBorder: '#373737',
    highlightForeground: '#ffffff',
  };
}

function defaultLightNeutral(scrollBars: string): DpThemeNeutralColors {
  return {
    windowButtonIcon: '#828282',
    hoveredItemBackground: 'rgba(0, 0, 0, 0.05)',
    selectedItemBackground: 'rgba(0, 0, 0, 0.1)',
    tabText: '#909090',
    selectedTabText: '#000000',
    mainBackground: '#f7f7f7',
    headerBackground: '#fefefe',
    footerBackground: '#fefefe',
    sidePaneBackground: '#f0f0f0',
    primaryText: '#000000',
    secondaryText: '#838383',
    sliderBackground: '#dedede',
    sliderThumbBackground: '#333333',
    albumCoverBackground: '#cecece',
    headerSeparator: 'transparent',
    paneSeparators: 'transparent',
    settingsSeparators: '#d7d7d7',
    contextMenuSeparators: '#d7d7d7',
    scrollBars,
    searchBox: '#ededed',
    searchBoxText: '#000000',
    searchBoxIcon: '#838383',
    dialogBackground: '#fdfdfd',
    primaryButtonText: '#ffffff',
    secondaryButtonBackground: '#d7d7d7',
    secondaryButtonText: '#000000',
    tooltipText: '#ffffff',
    buttonBorder: '#d7d7d7',
    highlightForeground: '#ffffff',
  };
}

/**
 * All 12 built-in Dyad themes in both dark and light modes, matching upstream `DefaultThemesCreator`.
 */
export const DYAD_BUILTIN_THEMES: readonly DpThemeDefinition[] = [
  {
    name: 'Dyad',
    coreColors: { primaryColor: '#7c3aed', secondaryColor: '#06b6d4', accentColor: '#6366f1' },
    darkColors: {
      windowButtonIcon: '#8c95aa',
      hoveredItemBackground: 'rgba(124, 58, 237, 0.12)',
      selectedItemBackground: 'rgba(6, 182, 212, 0.16)',
      tabText: '#8c95aa',
      selectedTabText: '#ffffff',
      mainBackground: '#101218',
      headerBackground: '#161822',
      footerBackground: '#161822',
      sidePaneBackground: '#141720',
      primaryText: '#f4f6fb',
      secondaryText: '#8c95aa',
      sliderBackground: '#262b3b',
      sliderThumbBackground: '#ffffff',
      albumCoverBackground: '#1c202c',
      headerSeparator: '#222636',
      paneSeparators: '#1e2230',
      settingsSeparators: '#232838',
      contextMenuSeparators: '#232838',
      scrollBars: '#6366f1',
      searchBox: '#1c202c',
      searchBoxText: '#f4f6fb',
      searchBoxIcon: '#8c95aa',
      dialogBackground: '#161822',
      primaryButtonText: '#ffffff',
      secondaryButtonBackground: '#1c202c',
      secondaryButtonText: '#f4f6fb',
      tooltipText: '#ffffff',
      buttonBorder: '#2a3044',
      highlightForeground: '#ffffff',
    },
    lightColors: {
      windowButtonIcon: '#64708a',
      hoveredItemBackground: 'rgba(124, 58, 237, 0.08)',
      selectedItemBackground: 'rgba(6, 182, 212, 0.14)',
      tabText: '#6c768e',
      selectedTabText: '#101218',
      mainBackground: '#f6f7fb',
      headerBackground: '#ffffff',
      footerBackground: '#ffffff',
      sidePaneBackground: '#eef0f6',
      primaryText: '#101218',
      secondaryText: '#64708a',
      sliderBackground: '#d8dce8',
      sliderThumbBackground: '#161822',
      albumCoverBackground: '#e4e7f2',
      headerSeparator: '#e2e6f0',
      paneSeparators: '#e2e6f0',
      settingsSeparators: '#dce0ec',
      contextMenuSeparators: '#dce0ec',
      scrollBars: '#6366f1',
      searchBox: '#eaedf5',
      searchBoxText: '#101218',
      searchBoxIcon: '#64708a',
      dialogBackground: '#ffffff',
      primaryButtonText: '#ffffff',
      secondaryButtonBackground: '#e4e7f2',
      secondaryButtonText: '#101218',
      tooltipText: '#ffffff',
      buttonBorder: '#d3d8e6',
      highlightForeground: '#ffffff',
    },
    centerAlbumInfoText: false,
  },
  {
    name: 'Adwaita',
    coreColors: { primaryColor: '#3584e4', secondaryColor: '#5ca4ff', accentColor: '#3584e4' },
    darkColors: {
      windowButtonIcon: '#ffffff',
      hoveredItemBackground: 'rgba(255, 255, 255, 0.07)',
      selectedItemBackground: 'rgba(255, 255, 255, 0.10)',
      tabText: '#99999b',
      selectedTabText: '#ffffff',
      mainBackground: '#222226',
      headerBackground: '#2e2e32',
      footerBackground: '#2e2e32',
      sidePaneBackground: '#2e2e32',
      primaryText: '#ffffff',
      secondaryText: '#99999b',
      sliderBackground: '#4d4d51',
      sliderThumbBackground: '#ffffff',
      albumCoverBackground: '#38383b',
      headerSeparator: '#212125',
      paneSeparators: '#1d1d22',
      settingsSeparators: '#333337',
      contextMenuSeparators: '#333337',
      scrollBars: '#3584e4',
      searchBox: '#424246',
      searchBoxText: '#9c9c9e',
      searchBoxIcon: '#9c9c9e',
      dialogBackground: '#222226',
      primaryButtonText: '#ffffff',
      secondaryButtonBackground: '#4d4d51',
      secondaryButtonText: '#ffffff',
      tooltipText: '#ffffff',
      buttonBorder: '#4d4d51',
      highlightForeground: '#ffffff',
    },
    lightColors: {
      windowButtonIcon: '#2e2e33',
      hoveredItemBackground: 'rgba(46, 52, 54, 0.06)',
      selectedItemBackground: 'rgba(46, 52, 54, 0.10)',
      tabText: '#979799',
      selectedTabText: '#323237',
      mainBackground: '#fafafb',
      headerBackground: '#ffffff',
      footerBackground: '#ffffff',
      sidePaneBackground: '#ebebed',
      primaryText: '#323237',
      secondaryText: '#979799',
      sliderBackground: '#e0e0e1',
      sliderThumbBackground: '#323237',
      albumCoverBackground: '#ebebeb',
      headerSeparator: '#e2e2e3',
      paneSeparators: '#dadadc',
      settingsSeparators: '#d2d2d4',
      contextMenuSeparators: '#d2d2d4',
      scrollBars: '#3584e4',
      searchBox: '#e6e6e7',
      searchBoxText: '#818185',
      searchBoxIcon: '#868689',
      dialogBackground: '#fafafb',
      primaryButtonText: '#ffffff',
      secondaryButtonBackground: '#e0e0e1',
      secondaryButtonText: '#323237',
      tooltipText: '#ffffff',
      buttonBorder: '#e0e0e1',
      highlightForeground: '#ffffff',
    },
    centerAlbumInfoText: true,
  },
  {
    name: 'Zune',
    coreColors: { primaryColor: '#f78f1e', secondaryColor: '#ed008c', accentColor: '#f0266f' },
    darkColors: defaultDarkNeutral('#f0266f'),
    lightColors: defaultLightNeutral('#f0266f'),
    centerAlbumInfoText: false,
  },
  {
    name: 'Beats',
    coreColors: { primaryColor: '#98247f', secondaryColor: '#e21839', accentColor: '#e21839' },
    darkColors: defaultDarkNeutral('#e21839'),
    lightColors: defaultLightNeutral('#e21839'),
    centerAlbumInfoText: false,
  },
  {
    name: 'Naughty',
    coreColors: { primaryColor: '#f5004a', secondaryColor: '#9300ef', accentColor: '#f5004a' },
    darkColors: defaultDarkNeutral('#f5004a'),
    lightColors: defaultLightNeutral('#f5004a'),
    centerAlbumInfoText: false,
  },
  {
    name: 'Ubuntu',
    coreColors: { primaryColor: '#d94612', secondaryColor: '#f9622d', accentColor: '#e95420' },
    darkColors: {
      windowButtonIcon: '#ffffff',
      hoveredItemBackground: 'rgba(255, 255, 255, 0.05)',
      selectedItemBackground: 'rgba(255, 255, 255, 0.1)',
      tabText: '#7b7b7b',
      selectedTabText: '#ffffff',
      mainBackground: '#2c2c2c',
      headerBackground: '#272727',
      footerBackground: '#272727',
      sidePaneBackground: '#272727',
      primaryText: '#ffffff',
      secondaryText: '#7b7b7b',
      sliderBackground: '#3e3e3e',
      sliderThumbBackground: '#ffffff',
      albumCoverBackground: '#202020',
      headerSeparator: '#151515',
      paneSeparators: '#151515',
      settingsSeparators: '#151515',
      contextMenuSeparators: '#151515',
      scrollBars: '#7d7d7d',
      searchBox: '#373737',
      searchBoxText: '#ffffff',
      searchBoxIcon: '#ffffff',
      dialogBackground: '#272727',
      primaryButtonText: '#ffffff',
      secondaryButtonBackground: '#555555',
      secondaryButtonText: '#ffffff',
      tooltipText: '#ffffff',
      buttonBorder: '#555555',
      highlightForeground: '#ffffff',
    },
    lightColors: {
      windowButtonIcon: '#000000',
      hoveredItemBackground: 'rgba(0, 0, 0, 0.05)',
      selectedItemBackground: 'rgba(0, 0, 0, 0.1)',
      tabText: '#8c8c8c',
      selectedTabText: '#000000',
      mainBackground: '#ffffff',
      headerBackground: '#fafafa',
      footerBackground: '#fafafa',
      sidePaneBackground: '#fafafa',
      primaryText: '#000000',
      secondaryText: '#8c8c8c',
      sliderBackground: '#dcdcdc',
      sliderThumbBackground: '#000000',
      albumCoverBackground: '#cecece',
      headerSeparator: '#dadada',
      paneSeparators: '#dadada',
      settingsSeparators: '#dadada',
      contextMenuSeparators: '#dadada',
      scrollBars: '#b1b1b1',
      searchBox: '#e9e9e9',
      searchBoxText: '#000000',
      searchBoxIcon: '#000000',
      dialogBackground: '#fafafa',
      primaryButtonText: '#ffffff',
      secondaryButtonBackground: '#dadada',
      secondaryButtonText: '#000000',
      tooltipText: '#ffffff',
      buttonBorder: '#dadada',
      highlightForeground: '#ffffff',
    },
    centerAlbumInfoText: true,
  },
  {
    name: 'Manjaro',
    coreColors: { primaryColor: '#009378', secondaryColor: '#2eae92', accentColor: '#16a085' },
    darkColors: {
      windowButtonIcon: '#ffffff',
      hoveredItemBackground: 'rgba(255, 255, 255, 0.05)',
      selectedItemBackground: 'rgba(255, 255, 255, 0.1)',
      tabText: '#818181',
      selectedTabText: '#ffffff',
      mainBackground: '#2d2d2d',
      headerBackground: '#313131',
      footerBackground: '#313131',
      sidePaneBackground: '#313131',
      primaryText: '#ffffff',
      secondaryText: '#818181',
      sliderBackground: '#464646',
      sliderThumbBackground: '#ffffff',
      albumCoverBackground: '#272727',
      headerSeparator: '#1b1b1b',
      paneSeparators: '#1b1b1b',
      settingsSeparators: '#1b1b1b',
      contextMenuSeparators: '#1b1b1b',
      scrollBars: '#7a7a79',
      searchBox: '#373737',
      searchBoxText: '#ffffff',
      searchBoxIcon: '#ffffff',
      dialogBackground: '#313131',
      primaryButtonText: '#ffffff',
      secondaryButtonBackground: '#555555',
      secondaryButtonText: '#ffffff',
      tooltipText: '#ffffff',
      buttonBorder: '#555555',
      highlightForeground: '#ffffff',
    },
    lightColors: {
      windowButtonIcon: '#000000',
      hoveredItemBackground: 'rgba(0, 0, 0, 0.05)',
      selectedItemBackground: 'rgba(0, 0, 0, 0.1)',
      tabText: '#838383',
      selectedTabText: '#000000',
      mainBackground: '#ffffff',
      headerBackground: '#fafafa',
      footerBackground: '#fafafa',
      sidePaneBackground: '#fafafa',
      primaryText: '#000000',
      secondaryText: '#838383',
      sliderBackground: '#dcdcdc',
      sliderThumbBackground: '#000000',
      albumCoverBackground: '#cecece',
      headerSeparator: '#c7c7c7',
      paneSeparators: '#c7c7c7',
      settingsSeparators: '#c7c7c7',
      contextMenuSeparators: '#c7c7c7',
      scrollBars: '#abaeaf',
      searchBox: '#e7e7e7',
      searchBoxText: '#000000',
      searchBoxIcon: '#000000',
      dialogBackground: '#fafafa',
      primaryButtonText: '#ffffff',
      secondaryButtonBackground: '#c7c7c7',
      secondaryButtonText: '#000000',
      tooltipText: '#ffffff',
      buttonBorder: '#c7c7c7',
      highlightForeground: '#ffffff',
    },
    centerAlbumInfoText: true,
  },
  {
    name: 'Palenight',
    coreColors: { primaryColor: '#008884', secondaryColor: '#56c6c1', accentColor: '#00908c' },
    darkColors: {
      windowButtonIcon: '#7b83a7',
      hoveredItemBackground: 'rgba(255, 255, 255, 0.05)',
      selectedItemBackground: 'rgba(255, 255, 255, 0.1)',
      tabText: '#7b83a7',
      selectedTabText: '#fbfdfd',
      mainBackground: '#2f3447',
      headerBackground: '#272b3b',
      footerBackground: '#272b3b',
      sidePaneBackground: '#2b3042',
      primaryText: '#fbfdfd',
      secondaryText: '#7b83a7',
      sliderBackground: '#393d4a',
      sliderThumbBackground: '#ffffff',
      albumCoverBackground: '#212433',
      headerSeparator: 'transparent',
      paneSeparators: 'transparent',
      settingsSeparators: '#282c3d',
      contextMenuSeparators: '#31364a',
      scrollBars: '#00908c',
      searchBox: '#2f3447',
      searchBoxText: '#fbfdfd',
      searchBoxIcon: '#7b83a7',
      dialogBackground: '#272b3b',
      primaryButtonText: '#ffffff',
      secondaryButtonBackground: '#53586f',
      secondaryButtonText: '#ffffff',
      tooltipText: '#ffffff',
      buttonBorder: '#53586f',
      highlightForeground: '#ffffff',
    },
    lightColors: {
      windowButtonIcon: '#8087a2',
      hoveredItemBackground: 'rgba(0, 0, 0, 0.05)',
      selectedItemBackground: 'rgba(0, 0, 0, 0.1)',
      tabText: '#8087a2',
      selectedTabText: '#2f3447',
      mainBackground: '#e8eaf0',
      headerBackground: '#f0f1f5',
      footerBackground: '#f0f1f5',
      sidePaneBackground: '#dfe2ea',
      primaryText: '#2f3447',
      secondaryText: '#7b83a7',
      sliderBackground: '#c8ccda',
      sliderThumbBackground: '#333333',
      albumCoverBackground: '#cdd1de',
      headerSeparator: 'transparent',
      paneSeparators: 'transparent',
      settingsSeparators: '#d0d4e0',
      contextMenuSeparators: '#d0d4e0',
      scrollBars: '#00908c',
      searchBox: '#dfe2ea',
      searchBoxText: '#2f3447',
      searchBoxIcon: '#7b83a7',
      dialogBackground: '#f0f1f5',
      primaryButtonText: '#ffffff',
      secondaryButtonBackground: '#d0d4e0',
      secondaryButtonText: '#2f3447',
      tooltipText: '#ffffff',
      buttonBorder: '#d0d4e0',
      highlightForeground: '#ffffff',
    },
    centerAlbumInfoText: true,
  },
  {
    name: 'Catppuccin',
    coreColors: { primaryColor: '#cba6f7', secondaryColor: '#f5c2e7', accentColor: '#cba6f7' },
    darkColors: {
      windowButtonIcon: '#bac2de',
      hoveredItemBackground: 'rgba(205, 214, 244, 0.1)',
      selectedItemBackground: 'rgba(205, 214, 244, 0.2)',
      tabText: '#a6adc8',
      selectedTabText: '#cdd6f4',
      mainBackground: '#1e1e2e',
      headerBackground: '#181825',
      footerBackground: '#181825',
      sidePaneBackground: '#181825',
      primaryText: '#cdd6f4',
      secondaryText: '#a6adc8',
      sliderBackground: '#313244',
      sliderThumbBackground: '#cdd6f4',
      albumCoverBackground: '#313244',
      headerSeparator: 'transparent',
      paneSeparators: 'transparent',
      settingsSeparators: '#313244',
      contextMenuSeparators: '#313244',
      scrollBars: '#cba6f7',
      searchBox: '#313244',
      searchBoxText: '#cdd6f4',
      searchBoxIcon: '#a6adc8',
      dialogBackground: '#181825',
      primaryButtonText: '#1e1e2e',
      secondaryButtonBackground: '#313244',
      secondaryButtonText: '#cdd6f4',
      tooltipText: '#313244',
      buttonBorder: '#313244',
      highlightForeground: '#11111b',
    },
    lightColors: {
      windowButtonIcon: '#9ca0b0',
      hoveredItemBackground: 'rgba(76, 79, 105, 0.1)',
      selectedItemBackground: 'rgba(76, 79, 105, 0.2)',
      tabText: '#6c6f85',
      selectedTabText: '#4c4f69',
      mainBackground: '#eff1f5',
      headerBackground: '#e6e9ef',
      footerBackground: '#e6e9ef',
      sidePaneBackground: '#e6e9ef',
      primaryText: '#4c4f69',
      secondaryText: '#6c6f85',
      sliderBackground: '#ccd0da',
      sliderThumbBackground: '#4c4f69',
      albumCoverBackground: '#ccd0da',
      headerSeparator: 'transparent',
      paneSeparators: 'transparent',
      settingsSeparators: '#ccd0da',
      contextMenuSeparators: '#ccd0da',
      scrollBars: '#8839ef',
      searchBox: '#ccd0da',
      searchBoxText: '#4c4f69',
      searchBoxIcon: '#6c6f85',
      dialogBackground: '#e6e9ef',
      primaryButtonText: '#eff1f5',
      secondaryButtonBackground: '#acb0be',
      secondaryButtonText: '#4c4f69',
      tooltipText: '#4c4f69',
      buttonBorder: '#acb0be',
      highlightForeground: '#4c4f69',
    },
    centerAlbumInfoText: true,
  },
  {
    name: 'Dracula',
    coreColors: { primaryColor: '#bd93f9', secondaryColor: '#ff79c6', accentColor: '#bd93f9' },
    darkColors: {
      windowButtonIcon: '#6272a4',
      hoveredItemBackground: 'rgba(189, 147, 249, 0.1)',
      selectedItemBackground: 'rgba(189, 147, 249, 0.2)',
      tabText: '#6272a4',
      selectedTabText: '#f8f8f2',
      mainBackground: '#282a36',
      headerBackground: '#21222c',
      footerBackground: '#21222c',
      sidePaneBackground: '#21222c',
      primaryText: '#f8f8f2',
      secondaryText: '#6272a4',
      sliderBackground: '#44475a',
      sliderThumbBackground: '#f8f8f2',
      albumCoverBackground: '#44475a',
      headerSeparator: 'transparent',
      paneSeparators: 'transparent',
      settingsSeparators: '#44475a',
      contextMenuSeparators: '#44475a',
      scrollBars: '#bd93f9',
      searchBox: '#44475a',
      searchBoxText: '#f8f8f2',
      searchBoxIcon: '#6272a4',
      dialogBackground: '#21222c',
      primaryButtonText: '#282a36',
      secondaryButtonBackground: '#44475a',
      secondaryButtonText: '#f8f8f2',
      tooltipText: '#f8f8f2',
      buttonBorder: '#44475a',
      highlightForeground: '#f8f8f2',
    },
    lightColors: {
      windowButtonIcon: '#6272a4',
      hoveredItemBackground: 'rgba(98, 114, 164, 0.1)',
      selectedItemBackground: 'rgba(98, 114, 164, 0.2)',
      tabText: '#6272a4',
      selectedTabText: '#282a36',
      mainBackground: '#f8f8f2',
      headerBackground: '#e2e4e9',
      footerBackground: '#e2e4e9',
      sidePaneBackground: '#e2e4e9',
      primaryText: '#282a36',
      secondaryText: '#44475a',
      sliderBackground: '#e2e4e9',
      sliderThumbBackground: '#282a36',
      albumCoverBackground: '#e2e4e9',
      headerSeparator: 'transparent',
      paneSeparators: 'transparent',
      settingsSeparators: '#dcdcdc',
      contextMenuSeparators: '#dcdcdc',
      scrollBars: '#644ac9',
      searchBox: '#e2e4e9',
      searchBoxText: '#282a36',
      searchBoxIcon: '#6272a4',
      dialogBackground: '#f8f8f2',
      primaryButtonText: '#f8f8f2',
      secondaryButtonBackground: '#dcdcdc',
      secondaryButtonText: '#282a36',
      tooltipText: '#282a36',
      buttonBorder: '#dcdcdc',
      highlightForeground: '#f8f8f2',
    },
    centerAlbumInfoText: true,
  },
  {
    name: 'Kadbury',
    coreColors: { primaryColor: '#C9A84C', secondaryColor: '#E2C97E', accentColor: '#C9A84C' },
    darkColors: {
      windowButtonIcon: '#9B78C2',
      hoveredItemBackground: 'rgba(201, 168, 76, 0.08)',
      selectedItemBackground: 'rgba(201, 168, 76, 0.18)',
      tabText: '#9B78C2',
      selectedTabText: '#E2C97E',
      mainBackground: '#3B0070',
      headerBackground: '#2E0058',
      footerBackground: '#2E0058',
      sidePaneBackground: '#350064',
      primaryText: '#FFFFFF',
      secondaryText: '#C8A8E8',
      sliderBackground: '#5A1A9A',
      sliderThumbBackground: '#C9A84C',
      albumCoverBackground: '#250048',
      headerSeparator: 'transparent',
      paneSeparators: 'transparent',
      settingsSeparators: '#4A1080',
      contextMenuSeparators: '#4A1080',
      scrollBars: '#C9A84C',
      searchBox: '#3B0070',
      searchBoxText: '#FFFFFF',
      searchBoxIcon: '#9B78C2',
      dialogBackground: '#2E0058',
      primaryButtonText: '#2E0058',
      secondaryButtonBackground: '#5A1A9A',
      secondaryButtonText: '#E2C97E',
      tooltipText: '#2E0058',
      buttonBorder: '#5A1A9A',
      highlightForeground: '#2E0058',
    },
    lightColors: {
      windowButtonIcon: '#6A2AA0',
      hoveredItemBackground: 'rgba(74, 0, 130, 0.07)',
      selectedItemBackground: 'rgba(74, 0, 130, 0.15)',
      tabText: '#6A2AA0',
      selectedTabText: '#3B0070',
      mainBackground: '#F5F0FA',
      headerBackground: '#FDFAFF',
      footerBackground: '#FDFAFF',
      sidePaneBackground: '#EDE0F8',
      primaryText: '#2E0058',
      secondaryText: '#6A2AA0',
      sliderBackground: '#D4B8EE',
      sliderThumbBackground: '#C9A84C',
      albumCoverBackground: '#E2CFF5',
      headerSeparator: 'transparent',
      paneSeparators: 'transparent',
      settingsSeparators: '#D4B8EE',
      contextMenuSeparators: '#D4B8EE',
      scrollBars: '#C9A84C',
      searchBox: '#EDE0F8',
      searchBoxText: '#2E0058',
      searchBoxIcon: '#6A2AA0',
      dialogBackground: '#FDFAFF',
      primaryButtonText: '#ffffff',
      secondaryButtonBackground: '#D4B8EE',
      secondaryButtonText: '#2E0058',
      tooltipText: '#ffffff',
      buttonBorder: '#D4B8EE',
      highlightForeground: '#ffffff',
    },
    centerAlbumInfoText: true,
  },
  {
    name: 'Neon',
    coreColors: { primaryColor: '#00E5FF', secondaryColor: '#FF2BD6', accentColor: '#00E5FF' },
    darkColors: {
      windowButtonIcon: '#7B91A8',
      hoveredItemBackground: 'rgba(255, 43, 214, 0.12)',
      selectedItemBackground: 'rgba(255, 43, 214, 0.24)',
      tabText: '#9A86B8',
      selectedTabText: '#F1F7FF',
      mainBackground: '#0B0F14',
      headerBackground: '#101720',
      footerBackground: '#101720',
      sidePaneBackground: '#0E141C',
      primaryText: '#EAF6FF',
      secondaryText: '#8295A8',
      sliderBackground: '#263342',
      sliderThumbBackground: '#00E5FF',
      albumCoverBackground: '#182330',
      headerSeparator: 'rgba(0, 229, 255, 0.22)',
      paneSeparators: 'rgba(120, 160, 190, 0.16)',
      settingsSeparators: '#263342',
      contextMenuSeparators: '#263342',
      scrollBars: '#FF2BD6',
      searchBox: '#17232F',
      searchBoxText: '#EAF6FF',
      searchBoxIcon: '#FF2BD6',
      dialogBackground: '#101720',
      primaryButtonText: '#061116',
      secondaryButtonBackground: '#30243A',
      secondaryButtonText: '#EAF6FF',
      tooltipText: '#0B0F14',
      buttonBorder: 'rgba(255, 43, 214, 0.42)',
      highlightForeground: '#FFFFFF',
    },
    lightColors: {
      windowButtonIcon: '#536A80',
      hoveredItemBackground: 'rgba(210, 30, 160, 0.10)',
      selectedItemBackground: 'rgba(210, 30, 160, 0.18)',
      tabText: '#78618F',
      selectedTabText: '#101720',
      mainBackground: '#F2F7FA',
      headerBackground: '#E2EDF3',
      footerBackground: '#E2EDF3',
      sidePaneBackground: '#EAF2F6',
      primaryText: '#142330',
      secondaryText: '#536A80',
      sliderBackground: '#D5E2EA',
      sliderThumbBackground: '#008FA8',
      albumCoverBackground: '#DDE8EF',
      headerSeparator: 'rgba(0, 143, 168, 0.22)',
      paneSeparators: 'rgba(65, 95, 120, 0.16)',
      settingsSeparators: '#D0DDE5',
      contextMenuSeparators: '#D0DDE5',
      scrollBars: '#C51B9B',
      searchBox: '#D5E2EA',
      searchBoxText: '#142330',
      searchBoxIcon: '#C51B9B',
      dialogBackground: '#F7FAFC',
      primaryButtonText: '#FFFFFF',
      secondaryButtonBackground: '#EADCEB',
      secondaryButtonText: '#142330',
      tooltipText: '#142330',
      buttonBorder: 'rgba(197, 27, 155, 0.34)',
      highlightForeground: '#FFFFFF',
    },
    centerAlbumInfoText: true,
  },
];

function parseHexRgb(color: string): [number, number, number] {
  const cleaned = color.trim().replace(/^#/, '');
  if (cleaned.length === 3) {
    return [
      parseInt(cleaned[0] + cleaned[0], 16) || 0,
      parseInt(cleaned[1] + cleaned[1], 16) || 0,
      parseInt(cleaned[2] + cleaned[2], 16) || 0,
    ];
  }
  if (cleaned.length >= 6) {
    return [
      parseInt(cleaned.slice(0, 2), 16) || 0,
      parseInt(cleaned.slice(2, 4), 16) || 0,
      parseInt(cleaned.slice(4, 6), 16) || 0,
    ];
  }
  return [72, 131, 224];
}

function mixHex(hexA: string, hexB: string, weightB: number): string {
  const [r1, g1, b1] = parseHexRgb(hexA);
  const [r2, g2, b2] = parseHexRgb(hexB);
  const w = Math.max(0, Math.min(1, weightB));
  const r = Math.round(r1 + (r2 - r1) * w);
  const g = Math.round(g1 + (g2 - g1) * w);
  const b = Math.round(b1 + (b2 - b1) * w);
  return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`;
}

export function getDyadThemeByName(name: string): DpThemeDefinition {
  return (
    DYAD_BUILTIN_THEMES.find((t) => t.name.toLowerCase() === name.toLowerCase()) ??
    DYAD_BUILTIN_THEMES[0]
  );
}

/**
 * Builds the full flat map of Dyad CSS custom properties (no forward references,
 * safe for NativeScript + MasonKit `.ns-root` and inline style application).
 */
export function buildDpThemeTokens(
  theme: DpThemeDefinition,
  isLight: boolean,
  options?: { accentOverride?: string; fontSize?: number },
): DpThemeTokenMap {
  const neutral = isLight ? theme.lightColors : theme.darkColors;
  const accent = options?.accentOverride?.trim() || theme.coreColors.accentColor;
  const primary = options?.accentOverride?.trim() || theme.coreColors.primaryColor;
  const secondary = options?.accentOverride?.trim() || theme.coreColors.secondaryColor;
  const scrollBars = options?.accentOverride?.trim() || neutral.scrollBars;
  const fontSize = options?.fontSize ?? 14;

  const [ar, ag, ab] = parseHexRgb(accent);
  const [tr, tg, tb] = parseHexRgb(neutral.primaryText);

  return {
    '--fontsize': `${fontSize}`,
    '--theme-primary-color': primary,
    '--theme-secondary-color': secondary,
    '--theme-accent-color': accent,
    '--theme-rgb-accent': `${ar}, ${ag}, ${ab}`,
    '--theme-rgb-base': `${tr}, ${tg}, ${tb}`,

    // Accent palette shades (50..A700)
    '--theme-accent-color-50': mixHex(accent, '#ffffff', 0.88),
    '--theme-accent-color-100': mixHex(accent, '#ffffff', 0.7),
    '--theme-accent-color-200': mixHex(accent, '#ffffff', 0.5),
    '--theme-accent-color-300': mixHex(accent, '#ffffff', 0.3),
    '--theme-accent-color-400': mixHex(accent, '#ffffff', 0.15),
    '--theme-accent-color-500': accent,
    '--theme-accent-color-600': mixHex(accent, '#000000', 0.1),
    '--theme-accent-color-700': mixHex(accent, '#000000', 0.22),
    '--theme-accent-color-800': mixHex(accent, '#000000', 0.34),
    '--theme-accent-color-900': mixHex(accent, '#000000', 0.48),
    '--theme-accent-color-A100': mixHex(accent, '#ffffff', 0.6),
    '--theme-accent-color-A200': mixHex(accent, '#ffffff', 0.35),
    '--theme-accent-color-A400': accent,
    '--theme-accent-color-A700': mixHex(accent, '#000000', 0.18),

    // Neutral colors
    '--theme-window-button-icon': neutral.windowButtonIcon,
    '--theme-hovered-item-background': neutral.hoveredItemBackground,
    '--theme-selected-item-background': neutral.selectedItemBackground,
    '--theme-tab-text': neutral.tabText,
    '--theme-selected-tab-text': neutral.selectedTabText,
    '--theme-main-background': neutral.mainBackground,
    '--theme-header-background': neutral.headerBackground,
    '--theme-footer-background': neutral.footerBackground,
    '--theme-side-pane-background': neutral.sidePaneBackground,
    '--theme-primary-text': neutral.primaryText,
    '--theme-secondary-text': neutral.secondaryText,
    '--theme-slider-background': neutral.sliderBackground,
    '--theme-slider-thumb-background': neutral.sliderThumbBackground,
    '--theme-album-cover-background': neutral.albumCoverBackground,
    '--theme-header-separator': neutral.headerSeparator,
    '--theme-pane-separators': neutral.paneSeparators,
    '--theme-settings-separators': neutral.settingsSeparators,
    '--theme-context-menu-separators': neutral.contextMenuSeparators,
    '--theme-scroll-bars': scrollBars,
    '--theme-search-box': neutral.searchBox,
    '--theme-search-box-text': neutral.searchBoxText,
    '--theme-search-box-icon': neutral.searchBoxIcon,
    '--theme-dialog-background': neutral.dialogBackground,
    '--theme-primary-button-text': neutral.primaryButtonText,
    '--theme-secondary-button-background': neutral.secondaryButtonBackground,
    '--theme-secondary-button-text': neutral.secondaryButtonText,
    '--theme-tooltip-text': neutral.tooltipText,
    '--theme-button-border': neutral.buttonBorder,
    '--theme-highlight-foreground': neutral.highlightForeground,
    '--theme-album-info-text-align': theme.centerAlbumInfoText ? 'center' : 'left',

    // Unified Dyad Experience Layer Semantic Surface, Hairline & State Tokens
    ...buildDyadSurfaceTokens({
      mainBackground: neutral.mainBackground,
      sidePaneBackground: neutral.sidePaneBackground,
      headerBackground: neutral.headerBackground,
      albumCoverBackground: neutral.albumCoverBackground,
      dialogBackground: neutral.dialogBackground,
      primaryText: neutral.primaryText,
      secondaryText: neutral.secondaryText,
      hoveredItemBackground: neutral.hoveredItemBackground,
      selectedItemBackground: neutral.selectedItemBackground,
      accentRgbCsv: `${ar}, ${ag}, ${ab}`,
      baseRgbCsv: `${tr}, ${tg}, ${tb}`,
      accentHoverHex: mixHex(accent, '#ffffff', 0.15),
      accentPressedHex: mixHex(accent, '#000000', 0.1),
      isLight,
    }),
  };
}

export interface StyleTargetLike {
  style?: {
    setProperty?: (name: string, value: string) => void;
    setUnscopedCssVariable?: (name: string, value: string) => void;
    [key: string]: unknown;
  };
  _onCssStateChange?: () => void;
}

/**
 * Applies a token map directly onto a MasonKit / NativeScript root view or DOM element.
 * On NativeScript views, uses `setUnscopedCssVariable` + `_onCssStateChange()` so all
 * mounted descendants immediately re-evaluate `var(--theme-*)` CSS custom properties.
 */
export function applyDpThemeTokens(target: StyleTargetLike | null | undefined, tokens: DpThemeTokenMap): void {
  const style = target?.style;
  if (!style) {
    return;
  }

  if (typeof style.setUnscopedCssVariable === 'function') {
    for (const [key, value] of Object.entries(tokens)) {
      style.setUnscopedCssVariable(key, value);
    }
    target?._onCssStateChange?.();
    return;
  }

  for (const [key, value] of Object.entries(tokens)) {
    if (typeof style.setProperty === 'function') {
      style.setProperty(key, value);
    } else {
      style[key] = value;
    }
  }
}
