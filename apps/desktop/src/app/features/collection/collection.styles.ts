/**
 * Shared Collection CSS rules now live once globally in `apps/desktop/src/app.css`
 * (also imported by `apps/web/src/styles.css`) so the 8 collection components do not
 * duplicate styles via Angular EmulatedRenderer or bump `applicationCssVersion` on first tab visit.
 *
 * Kept as an empty export for barrel compatibility.
 */
export const COLLECTION_STYLES = '';
