const {
  MASON_WEB_BORDER_WIDTH_SIDE,
  MASON_WEB_LENGTH_PROPERTIES,
  createMasonWebPostcssPlugin,
  normalizeMasonCssValue,
  transformMasonCssForWeb,
  transformMasonInlineStyleForWeb,
} = require('@nativescript/core/mason-v2/web');

/**
 * PostCSS plugin & shared helpers delegating directly to `@nativescript/core/mason-v2/web`
 * so NativeScript/Mason v2 unitless DIP lengths (e.g. `padding: 6 12; width: 24; border-bottom-width: 1;`)
 * adapt cleanly to valid browser CSS `px` without modifying shared NativeScript stylesheets.
 */
const LENGTH_PROPS = MASON_WEB_LENGTH_PROPERTIES;
const BORDER_WIDTH_SIDE = MASON_WEB_BORDER_WIDTH_SIDE;

function addPxToUnitlessNumbers(value) {
  return normalizeMasonCssValue('padding', value);
}

function normalizeStylePropertyValue(propName, rawValue) {
  return normalizeMasonCssValue(propName, rawValue);
}

function postcssNsToWeb(options) {
  return createMasonWebPostcssPlugin(options);
}

postcssNsToWeb.postcss = true;

function transformCssText(cssText) {
  if (!cssText || typeof cssText !== 'string') return cssText;
  return transformMasonCssForWeb(cssText);
}

function transformInlineStyleString(styleAttrValue) {
  if (!styleAttrValue || typeof styleAttrValue !== 'string') return styleAttrValue;
  return transformMasonInlineStyleForWeb(styleAttrValue);
}

module.exports = postcssNsToWeb;
module.exports.LENGTH_PROPS = LENGTH_PROPS;
module.exports.BORDER_WIDTH_SIDE = BORDER_WIDTH_SIDE;
module.exports.addPxToUnitlessNumbers = addPxToUnitlessNumbers;
module.exports.normalizeStylePropertyValue = normalizeStylePropertyValue;
module.exports.transformCssText = transformCssText;
module.exports.transformInlineStyleString = transformInlineStyleString;
