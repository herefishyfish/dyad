import { Routes } from '@angular/router';
import { LoadingComponent } from './features/chrome';
import { CollectionPageComponent } from './features/collection/collection-page.component';
import { InformationComponent } from './features/information';
import { ManageCollectionComponent } from './features/manage-collection';
import { CoverPlayerComponent, HighlightsComponent, NowPlayingComponent } from './features/player';
import { SettingsComponent } from './features/settings';
import { WelcomeComponent } from './features/welcome';

export const routes: Routes = [
  { path: '', redirectTo: '/loading', pathMatch: 'full' },
  { path: 'loading', component: LoadingComponent },
  { path: 'welcome', component: WelcomeComponent },
  { path: 'collection', component: CollectionPageComponent },
  { path: 'nowplaying', component: NowPlayingComponent },
  { path: 'highlights', component: HighlightsComponent },
  { path: 'coverplayer', component: CoverPlayerComponent },
  { path: 'managecollection', component: ManageCollectionComponent },
  { path: 'settings', component: SettingsComponent },
  { path: 'information', component: InformationComponent },
  { path: '**', redirectTo: '/collection' },
];
