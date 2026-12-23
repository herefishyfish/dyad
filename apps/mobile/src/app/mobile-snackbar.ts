import { Application, isAndroid, isIOS } from '@nativescript/core';

export interface MobileSnackbarOptions {
  backgroundColor?: string;
  textColor?: string;
  actionText?: string;
  actionTextColor?: string;
  hideDelay?: number;
}

/**
 * Displays a native Material 3 Snackbar (Android) / SwiftUI toast (iOS).
 * Returns `true` when presented natively, or `false` on non-native runtimes (Node/Vitest)
 * or before the root view mounts so callers can fall back safely.
 */
export async function showMobileSnackbar(
  message: string,
  options: MobileSnackbarOptions = {}
): Promise<boolean> {
  if (!isAndroid && !isIOS) {
    return false;
  }
  const rootView = Application.getRootView();
  if (!rootView) {
    return false;
  }
  try {
    const { showSnack } = await import('@nativescript-community/ui-snackbar');
    await Promise.resolve(
      showSnack({
        message,
        view: rootView,
        backgroundColor: options.backgroundColor ?? '#1e2230',
        textColor: options.textColor ?? '#f4f6fb',
        actionText: options.actionText,
        actionTextColor: options.actionTextColor ?? '#a78bfa',
        hideDelay: options.hideDelay ?? 3000,
        maxLines: 2,
      })
    );
    return true;
  } catch {
    return false;
  }
}
