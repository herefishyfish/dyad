import { ChangeDetectionStrategy, Component } from '@angular/core';
import { Routes } from '@angular/router';
import { LoadingComponent } from './features/chrome';
import { InformationComponent } from './features/information';
import { ManageCollectionComponent } from './features/manage-collection';
import { CoverPlayerComponent, HighlightsComponent, NowPlayingComponent } from './features/player';
import { SettingsComponent } from './features/settings';
import { WelcomeComponent } from './features/welcome';

/**
 * Lightweight zero-node route anchor for `/collection`.
 * `AppComponent` keeps `CollectionPageComponent` persistently mounted in Layer 0
 * so returning from `/nowplaying`, `/settings`, `/highlights`, `/managecollection`,
 * or `/information` is instant without detaching/corrupting MasonKit WinUI trees.
 */
@Component({
  selector: 'dp-collection-route-anchor',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: '',
})
export class CollectionRouteAnchorComponent {}

export const routes: Routes = [
  { path: '', redirectTo: '/loading', pathMatch: 'full' },
  { path: 'loading', component: LoadingComponent },
  { path: 'welcome', component: WelcomeComponent },
  { path: 'collection', component: CollectionRouteAnchorComponent },
  { path: 'nowplaying', component: NowPlayingComponent },
  { path: 'highlights', component: HighlightsComponent },
  { path: 'coverplayer', component: CoverPlayerComponent },
  { path: 'managecollection', component: ManageCollectionComponent },
  { path: 'settings', component: SettingsComponent },
  { path: 'information', component: InformationComponent },
  { path: '**', redirectTo: '/collection' },
];
