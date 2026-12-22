const ts = require('typescript');
const {
  BORDER_WIDTH_SIDE,
  normalizeStylePropertyValue,
  transformCssText,
  transformInlineStyleString,
} = require('./postcss-ns-to-web.cjs');

/**
 * Transforms an Angular Ivy `consts` attribute array entry containing `AttributeMarker.Styles` (2).
 * Example input elements:
 *   [1, "dp-btn", 2, "padding", "8 12", "border-radius", "6", "border-width", "1", 3, "tap"]
 * Output elements:
 *   [1, "dp-btn", 2, "padding", "8px 12px", "border-radius", "6px", "border-width", "1px", "border-style", "solid", 3, "tap"]
 */
function transformIvyConstArrayNode(arrNode, sourceText) {
  const elems = arrNode.elements;
  if (!elems || elems.length < 3) return null;

  let hasStyleMarker = false;
  for (let i = 0; i < elems.length; i++) {
    if (ts.isNumericLiteral(elems[i]) && elems[i].text === '2') {
      hasStyleMarker = true;
      break;
    }
  }
  if (!hasStyleMarker) return null;

  const outTokens = [];
  let changed = false;
  let i = 0;

  while (i < elems.length) {
    const node = elems[i];
    if (ts.isNumericLiteral(node) && node.text === '2') {
      outTokens.push('2');
      i += 1;

      // Collect (prop, val) pairs until the next numeric AttributeMarker or end of array
      const pairs = [];
      const presentProps = new Set();
      while (i + 1 < elems.length && ts.isStringLiteral(elems[i]) && ts.isStringLiteral(elems[i + 1])) {
        const prop = elems[i].text;
        const val = elems[i + 1].text;
        pairs.push([prop, val]);
        presentProps.add(prop.toLowerCase());
        i += 2;
      }

      for (const [prop, val] of pairs) {
        const normalized = normalizeStylePropertyValue(prop, val);
        if (normalized !== val) {
          changed = true;
        }
        outTokens.push(JSON.stringify(prop), JSON.stringify(normalized));

        const styleProp = BORDER_WIDTH_SIDE[prop.toLowerCase()];
        if (
          styleProp &&
          parseFloat(normalized) > 0 &&
          !presentProps.has(styleProp) &&
          !presentProps.has('border-style')
        ) {
          outTokens.push(JSON.stringify(styleProp), '"solid"');
          presentProps.add(styleProp);
          changed = true;
        }
      }
      continue;
    }

    outTokens.push(sourceText.slice(node.getStart(), node.getEnd()));
    i += 1;
  }

  if (!changed) return null;
  return `[${outTokens.join(',')}]`;
}

function isStringOrNoSubTemplate(node) {
  return ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node);
}

function getPropertyNameText(nameNode) {
  if (!nameNode) return '';
  if (ts.isIdentifier(nameNode) || ts.isStringLiteral(nameNode)) {
    return nameNode.text;
  }
  return '';
}

function transformTemplateHtmlString(html) {
  if (!html || !html.includes('style=')) return html;
  return html.replace(/(\bstyle=)(["'])([\s\S]*?)\2/g, (full, prefix, quote, styleContent) => {
    // Skip dynamic Angular expressions if any were ever present inside a literal
    if (styleContent.includes('{{')) return full;
    const next = transformInlineStyleString(styleContent);
    return `${prefix}${quote}${next}${quote}`;
  });
}

/**
 * Deterministic AST-based converter for NativeScript/MasonKit unitless DIP CSS inside:
 * 1. Compiled Angular Ivy `defineComponent({ styles: [...], consts: [[..., 2, ...]] })`
 * 2. Exported `*.styles.ts` CSS string constants (e.g. `COLLECTION_STYLES`)
 * 3. Raw `@Component({ styles: [...], template: '<div style="...">' })` TS sources
 */
function transformNsInlineCssForWeb(source, resourcePath = '') {
  if (!source || typeof source !== 'string') return source;

  const isStylesFile = /\.styles\.[cm]?[jt]sx?$/i.test(resourcePath);
  const mayHaveAngularStyles =
    isStylesFile ||
    source.includes('styles') ||
    source.includes('consts') ||
    source.includes('style=');

  if (!mayHaveAngularStyles) return source;

  const scriptKind = /\.tsx?$/i.test(resourcePath) ? ts.ScriptKind.TS : ts.ScriptKind.JS;
  const sf = ts.createSourceFile(resourcePath || 'module.js', source, ts.ScriptTarget.Latest, true, scriptKind);

  const edits = [];

  function recordReplacement(node, replacementText) {
    edits.push({
      start: node.getStart(sf),
      end: node.getEnd(),
      text: replacementText,
    });
  }

  function visit(node) {
    // 1. Exported CSS constants in *.styles.ts (e.g., `export const COLLECTION_STYLES = `...`;`)
    if (isStylesFile && ts.isVariableDeclaration(node) && node.initializer && isStringOrNoSubTemplate(node.initializer)) {
      const originalCss = node.initializer.text;
      const convertedCss = transformCssText(originalCss);
      if (convertedCss !== originalCss) {
        recordReplacement(node.initializer, JSON.stringify(convertedCss));
      }
      return;
    }

    if (ts.isPropertyAssignment(node)) {
      const propName = getPropertyNameText(node.name);

      // 2. `@Component({ styles: [...] })` or compiled Ivy `defineComponent({ styles: [...] })`
      if (propName === 'styles' && ts.isArrayLiteralExpression(node.initializer)) {
        for (const elem of node.initializer.elements) {
          if (isStringOrNoSubTemplate(elem)) {
            const originalCss = elem.text;
            const convertedCss = transformCssText(originalCss);
            if (convertedCss !== originalCss) {
              recordReplacement(elem, JSON.stringify(convertedCss));
            }
          }
        }
        return;
      }

      // 3. Raw `@Component({ template: `...` })` inline style="..." attributes
      if (propName === 'template' && isStringOrNoSubTemplate(node.initializer)) {
        const originalHtml = node.initializer.text;
        const convertedHtml = transformTemplateHtmlString(originalHtml);
        if (convertedHtml !== originalHtml) {
          recordReplacement(node.initializer, JSON.stringify(convertedHtml));
        }
        return;
      }

      // 4. Compiled Ivy `consts: [[..., 2, "padding", "8 12", ...]]`
      if (propName === 'consts' && ts.isArrayLiteralExpression(node.initializer)) {
        for (const elem of node.initializer.elements) {
          if (ts.isArrayLiteralExpression(elem)) {
            const replaced = transformIvyConstArrayNode(elem, source);
            if (replaced !== null) {
              recordReplacement(elem, replaced);
            }
          }
        }
        return;
      }
    }

    ts.forEachChild(node, visit);
  }

  visit(sf);

  if (edits.length === 0) return source;

  // Apply non-overlapping edits from back to front so offsets remain exact.
  edits.sort((a, b) => b.start - a.start);
  let output = source;
  let lastStart = Infinity;
  for (const edit of edits) {
    if (edit.end > lastStart) continue;
    output = output.slice(0, edit.start) + edit.text + output.slice(edit.end);
    lastStart = edit.start;
  }

  return output;
}

function nsInlineCssToWebLoader(source) {
  const resourcePath = this.resourcePath || '';
  return transformNsInlineCssForWeb(source, resourcePath);
}

module.exports = nsInlineCssToWebLoader;
module.exports.transformNsInlineCssForWeb = transformNsInlineCssForWeb;
