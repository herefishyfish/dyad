import { Application, isAndroid } from '@nativescript/core';

const OPEN_DOCUMENT_TREE_REQUEST_CODE = 4109;

/**
 * Maps an Android Storage Access Framework (SAF) `ACTION_OPEN_DOCUMENT_TREE` content URI
 * into a direct filesystem path on `/storage/emulated/0/...` (or `/storage/<volume>/...`)
 * so Dyad's shared Rust/SQLite indexer can walk it directly.
 */
export function resolveAndroidTreeUriToPath(uriString: string | null | undefined): string | null {
  if (!uriString) return null;
  const trimmed = uriString.trim();
  if (!trimmed) return null;

  if (trimmed.startsWith('/')) {
    return trimmed.replace(/\/+$/, '') || '/';
  }

  let decoded = trimmed;
  try {
    decoded = decodeURIComponent(trimmed);
  } catch {
    decoded = trimmed;
  }

  const treeMarker = '/tree/';
  const treeIdx = decoded.indexOf(treeMarker);
  if (treeIdx < 0) {
    return null;
  }

  let docPart = decoded.slice(treeIdx + treeMarker.length);
  const documentIdx = docPart.indexOf('/document/');
  if (documentIdx >= 0) {
    docPart = docPart.slice(0, documentIdx);
  }

  const colonIdx = docPart.indexOf(':');
  if (colonIdx < 0) {
    return null;
  }

  const volumeId = docPart.slice(0, colonIdx).trim();
  const relPath = docPart
    .slice(colonIdx + 1)
    .replace(/^\/+/, '')
    .replace(/\/+$/, '');

  if (!volumeId) {
    return null;
  }

  if (volumeId.toLowerCase() === 'primary') {
    return relPath ? `/storage/emulated/0/${relPath}` : '/storage/emulated/0';
  }

  if (volumeId.toLowerCase() === 'home') {
    return relPath ? `/storage/emulated/0/Documents/${relPath}` : '/storage/emulated/0/Documents';
  }

  // External SD card or USB storage volume (e.g. 1A2B-3C4D:Music)
  return relPath ? `/storage/${volumeId}/${relPath}` : `/storage/${volumeId}`;
}

/**
 * Opens Android's native `ACTION_OPEN_DOCUMENT_TREE` folder picker and resolves
 * the selected folder URI to a local device path when possible.
 * Returns `{ status: 'selected', path }`, `{ status: 'cancelled' }`, or `{ status: 'unsupported', rawUri? }`.
 */
export async function pickAndroidFolderAsync(): Promise<
  | { status: 'selected'; path: string }
  | { status: 'cancelled' }
  | { status: 'unsupported'; rawUri?: string }
> {
  if (!isAndroid || !Application.android) {
    return { status: 'unsupported' };
  }

  const activity = Application.android.foregroundActivity || Application.android.startActivity;
  if (!activity || typeof activity.startActivityForResult !== 'function') {
    return { status: 'unsupported' };
  }

  return new Promise((resolve) => {
    let settled = false;
    const finish = (
      result:
        | { status: 'selected'; path: string }
        | { status: 'cancelled' }
        | { status: 'unsupported'; rawUri?: string }
    ) => {
      if (settled) return;
      settled = true;
      try {
        Application.android.off(Application.android.activityResultEvent, onResult);
      } catch {
        // Ignore listener cleanup errors
      }
      resolve(result);
    };

    const onResult = (args: any) => {
      if (Number(args?.requestCode) !== OPEN_DOCUMENT_TREE_REQUEST_CODE) {
        return;
      }
      try {
        const resultOk = android.app.Activity.RESULT_OK;
        if (Number(args?.resultCode) !== resultOk) {
          finish({ status: 'cancelled' });
          return;
        }
        const uri = args?.intent?.getData?.();
        const uriStr = uri ? String(uri.toString()) : '';
        const resolved = resolveAndroidTreeUriToPath(uriStr);
        if (resolved) {
          finish({ status: 'selected', path: resolved });
        } else {
          finish({ status: 'unsupported', rawUri: uriStr });
        }
      } catch {
        finish({ status: 'unsupported' });
      }
    };

    try {
      Application.android.on(Application.android.activityResultEvent, onResult);
      const intent = new android.content.Intent(android.content.Intent.ACTION_OPEN_DOCUMENT_TREE);
      intent.addFlags(android.content.Intent.FLAG_GRANT_READ_URI_PERMISSION);
      activity.startActivityForResult(intent, OPEN_DOCUMENT_TREE_REQUEST_CODE);
    } catch {
      finish({ status: 'unsupported' });
    }
  });
}
