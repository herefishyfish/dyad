const {
  MASON_WEB_BORDER_WIDTH_SIDE,
  MASON_WEB_LENGTH_PROPERTIES,
  normalizeMasonCssValue,
  transformMasonCssForWeb,
  transformMasonInlineStyleForWeb,
} = require('@nativescript/core/mason-v2/web');

/**
 * PostCSS plugin & shared helpers backed by `@nativescript/core/mason-v2/web` that adapt
 * NativeScript/Mason v2 unitless DIP lengths (e.g. `padding: 6 12; width: 24; border-bottom-width: 1;`)
 * to valid browser CSS `px` without modifying any shared NativeScript stylesheets.
 *
 * Explicitly preserves unitless CSS properties such as `line-height`, `opacity`, `z-index`,
 * `flex`, `flex-grow`, `flex-shrink`, `font-weight`, `order`, `grid-column`, `grid-row`.
 */
const LENGTH_PROPS = MASON_WEB_LENGTH_PROPERTIES;
const BORDER_WIDTH_SIDE = MASON_WEB_BORDER_WIDTH_SIDE;

function addPxToUnitlessNumbers(value) {
  return normalizeMasonCssValue('padding', value);
}

function normalizeStylePropertyValue(propName, rawValue) {
  return normalizeMasonCssValue(propName, rawValue);
}

function postcssNsToWeb() {
  return {
    postcssPlugin: 'postcss-ns-to-web',
    Declaration(decl) {
      const prop = decl.prop.toLowerCase();
      const nextValue = normalizeMasonCssValue(prop, decl.value);
      if (nextValue !== decl.value) {
        decl.value = nextValue;
      }

      const styleProp = BORDER_WIDTH_SIDE[prop];
      if (styleProp && decl.parent) {
        const hasStyle = decl.parent.some(
          (node) => node.type === 'decl' && (node.prop === styleProp || node.prop === 'border-style')
        );
        const hasPositiveBorder =
          parseFloat(decl.value) > 0 || decl.value.includes('--dp-border-width');
        if (!hasStyle && hasPositiveBorder) {
          decl.cloneAfter({ prop: styleProp, value: 'solid' });
        }
      }
    },
  };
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
