import { DOCUMENT } from '@angular/common';
import { Inject, Injectable } from '@angular/core';
import { EventManagerPlugin } from '@angular/platform-browser';

/**
 * Bridges NativeScript/MasonKit template event bindings to standard browser DOM events:
 * - `(tap)` -> standard DOM `click`
 * - `(layoutChanged)` -> `ResizeObserver` notification
 */
@Injectable()
export class WebTapEventPlugin extends EventManagerPlugin {
  constructor(@Inject(DOCUMENT) doc: Document) {
    super(doc);
  }

  override supports(eventName: string): boolean {
    return eventName === 'tap' || eventName === 'layoutChanged';
  }

  override addEventListener(element: HTMLElement, eventName: string, handler: Function): Function {
    if (eventName === 'tap') {
      const listener = (event: MouseEvent): void => {
        handler(event);
      };
      element.addEventListener('click', listener);
      return () => element.removeEventListener('click', listener);
    }

    if (eventName === 'layoutChanged') {
      if (typeof ResizeObserver !== 'undefined') {
        const observer = new ResizeObserver(() => {
          handler({ target: element, currentTarget: element });
        });
        observer.observe(element);
        return () => observer.disconnect();
      }
      const listener = (): void => handler({ target: element, currentTarget: element });
      window.addEventListener('resize', listener);
      return () => window.removeEventListener('resize', listener);
    }

    return () => {
      // Unreachable because supports() filters event names
    };
  }
}
