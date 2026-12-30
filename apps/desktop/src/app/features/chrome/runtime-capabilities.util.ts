import { IDesktopWindow } from '@dyad/core';

declare const __WEB__: boolean | undefined;

/**
 * Returns true when running inside the browser target (`apps/web`) rather than a native desktop shell.
 */
export function isWebPlatform(desktopWindow?: IDesktopWindow | null): boolean {
  if (typeof __WEB__ !== 'undefined' && Boolean(__WEB__)) {
    return true;
  }
  return desktopWindow?.isDesktop === false;
}
