import { Component, NO_ERRORS_SCHEMA } from '@angular/core';
import { Page } from '@nativescript/core';
import { MobileShellComponent } from './mobile-shell.component';

@Component({
  selector: 'dyad-mobile-home',
  standalone: true,
  imports: [MobileShellComponent],
  schemas: [NO_ERRORS_SCHEMA],
  template: `<dp-mobile-shell></dp-mobile-shell>`,
})
export class HomeComponent {
  constructor(page: Page) {
    page.actionBarHidden = true;
  }
}
