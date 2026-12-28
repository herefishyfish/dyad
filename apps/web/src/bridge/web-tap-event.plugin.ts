import { DOCUMENT } from '@angular/common';
import { Inject, Injectable } from '@angular/core';
import { EventManagerPlugin } from '@angular/platform-browser';

const NON_FOCUSABLE_BACKDROP_CLASSES = [
  'dp-modal-backdrop',
  'dp-modal-card',
  'dp-drawer-overlay',
  'dp-drawer-panel',
  'dp-context-menu-backdrop',
  'dp-cpp-speed-backdrop',
  'dp-cpp-speed-popover',
  'dp-nps-overlay',
  'dp-nps-overlay-frame',
  'dp-semantic-zoom-backdrop',
  'dp-semantic-zoom-grid',
];

const NATIVE_INTERACTIVE_TAGS = new Set(['BUTTON', 'A', 'INPUT', 'SELECT', 'TEXTAREA']);

function isElementInteractiveButtonCandidate(element: HTMLElement): boolean {
  const tag = element?.tagName?.toUpperCase() ?? '';
  if (!tag || NATIVE_INTERACTIVE_TAGS.has(tag)) {
    return false;
  }
  const classList = element.classList;
  if (!classList) {
    return false;
  }
  for (const cls of NON_FOCUSABLE_BACKDROP_CLASSES) {
    if (classList.contains(cls)) {
      return false;
    }
  }
  return true;
}

function isElementDisabled(element: HTMLElement): boolean {
  if (!element) return false;
  if (element.getAttribute?.('aria-disabled') === 'true') return true;
  return Boolean(
    element.classList?.contains('dp-btn-disabled') ||
      element.classList?.contains('dp-toggle-disabled') ||
      element.classList?.contains('dp-context-menu-item-disabled') ||
      element.classList?.contains('dp-semantic-zoom-btn-disabled'),
  );
}

/**
 * Bridges NativeScript/MasonKit template event bindings to standard browser DOM events:
 * - `(tap)` -> standard DOM `click` + accessible keyboard `Enter`/`Space` activation
 *   and `tabindex="0"` / `role="button"` on interactive non-native button divs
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
      const clickListener = (event: MouseEvent): void => {
        handler(event);
      };
      element.addEventListener('click', clickListener);

      let keydownListener: ((event: KeyboardEvent) => void) | null = null;
      if (isElementInteractiveButtonCandidate(element)) {
        if (!element.hasAttribute?.('tabindex')) {
          element.setAttribute?.('tabindex', '0');
        }
        if (!element.hasAttribute?.('role')) {
          element.setAttribute?.('role', 'button');
        }
        keydownListener = (event: KeyboardEvent): void => {
          if (event.key !== 'Enter' && event.key !== ' ' && event.code !== 'Space') {
            return;
          }
          if (isElementDisabled(element)) {
            return;
          }
          event.preventDefault();
          event.stopPropagation();
          handler(event);
        };
        element.addEventListener('keydown', keydownListener);
      }

      return () => {
        element.removeEventListener('click', clickListener);
        if (keydownListener) {
          element.removeEventListener('keydown', keydownListener);
        }
      };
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
