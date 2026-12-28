const postcss = require('postcss');

/**
 * PostCSS plugin & shared helpers that adapt NativeScript/MasonKit unitless DIP lengths
 * (e.g. `padding: 6 12; width: 24; border-bottom-width: 1;`) to valid browser CSS `px`
 * without modifying any shared NativeScript stylesheets.
 *
 * Explicitly preserves unitless CSS properties such as `line-height`, `opacity`, `z-index`,
 * `flex`, `flex-grow`, `flex-shrink`, `font-weight`, `order`, `grid-column`, `grid-row`.
 */
const LENGTH_PROPS = new Set([
  'width',
  'height',
  'min-width',
  'max-width',
  'min-height',
  'max-height',
  'padding',
  'padding-top',
  'padding-right',
  'padding-bottom',
  'padding-left',
  'margin',
  'margin-top',
  'margin-right',
  'margin-bottom',
  'margin-left',
  'gap',
  'row-gap',
  'column-gap',
  'font-size',
  'border-radius',
  'border-top-left-radius',
  'border-top-right-radius',
  'border-bottom-left-radius',
  'border-bottom-right-radius',
  'border-width',
  'border-top-width',
  'border-right-width',
  'border-bottom-width',
  'border-left-width',
  'top',
  'right',
  'bottom',
  'left',
  'letter-spacing',
]);

const BORDER_WIDTH_SIDE = {
  'border-width': 'border-style',
  'border-top-width': 'border-top-style',
  'border-right-width': 'border-right-style',
  'border-bottom-width': 'border-bottom-style',
  'border-left-width': 'border-left-style',
};

function addPxToUnitlessNumbers(value) {
  return String(value).replace(/(^|\s)(-?\d+(?:\.\d+)?)(?=\s|$)/g, (match, prefix, num) => {
    if (Number(num) === 0) return match;
    return `${prefix}${num}px`;
  });
}

function normalizeStylePropertyValue(propName, rawValue) {
  const prop = String(propName).toLowerCase().trim();
  const val = String(rawValue);
  if (prop === '--fontsize' && /^\d+(?:\.\d+)?$/.test(val.trim())) {
    return `${val.trim()}px`;
  }
  if (!LENGTH_PROPS.has(prop)) {
    return val;
  }
  if (val.includes('var(') || val.includes('calc(')) {
    return val;
  }
  return addPxToUnitlessNumbers(val);
}

function postcssNsToWeb() {
  return {
    postcssPlugin: 'postcss-ns-to-web',
    Declaration(decl) {
      const prop = decl.prop.toLowerCase();
      const nextValue = normalizeStylePropertyValue(prop, decl.value);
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
  try {
    return postcss([postcssNsToWeb()]).process(cssText, { from: undefined }).css;
  } catch {
    return cssText;
  }
}

function transformInlineStyleString(styleAttrValue) {
  if (!styleAttrValue || typeof styleAttrValue !== 'string') return styleAttrValue;
  const wrapped = `.x{${styleAttrValue}}`;
  const processed = transformCssText(wrapped);
  const match = processed.match(/^\.x\{([\s\S]*)\}$/);
  return match ? match[1] : styleAttrValue;
}

module.exports = postcssNsToWeb;
module.exports.LENGTH_PROPS = LENGTH_PROPS;
module.exports.BORDER_WIDTH_SIDE = BORDER_WIDTH_SIDE;
module.exports.addPxToUnitlessNumbers = addPxToUnitlessNumbers;
module.exports.normalizeStylePropertyValue = normalizeStylePropertyValue;
module.exports.transformCssText = transformCssText;
module.exports.transformInlineStyleString = transformInlineStyleString;
