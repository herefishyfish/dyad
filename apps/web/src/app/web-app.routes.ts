import { Routes } from '@angular/router';
import { LoadingComponent } from '@dyad/desktop-features/chrome';
import { CollectionPageComponent } from '@dyad/desktop-features/collection/collection-page.component';
import { InformationComponent } from '@dyad/desktop-features/information';
import { ManageCollectionComponent } from '@dyad/desktop-features/manage-collection';
import { CoverPlayerComponent, HighlightsComponent, NowPlayingComponent } from '@dyad/desktop-features/player';
import { SettingsComponent } from '@dyad/desktop-features/settings';
import { WelcomeComponent } from '@dyad/desktop-features/welcome';

export const webRoutes: Routes = [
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
