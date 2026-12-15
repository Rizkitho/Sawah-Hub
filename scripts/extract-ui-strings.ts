// Lists English UI text found in the source, for the Arabic dictionary (src/lib/ar-dict.ts).
// Run: npx tsx scripts/extract-ui-strings.ts [--missing]
import ts from 'typescript';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

export type Found = { text: string; file: string; kind: 'jsx' | 'attr' | 'string' | 'template' };
const SKIP_ATTR = new Set(['className', 'href', 'name', 'type', 'id', 'key', 'action', 'method', 'src', 'rel', 'target', 'role', 'dir', 'lang', 'accept', 'autoComplete', 'encType', 'value', 'defaultValue', 'htmlFor', 'form', 'pattern', 'step', 'min', 'max', 'inputMode', 'd', 'viewBox', 'fill', 'stroke', 'strokeWidth', 'xmlns', 'textAnchor', 'dominantBaseline', 'fontSize', 'translate']);
const SKIP_CALL = /\.(from|select|eq|neq|in|order|rpc|get|set|has|startsWith|includes|split|join|replace|test|getAll|append|delete|is|not|gte|lte|gt|lt|ilike|like|match|update|insert|upsert|channel|on|setHeader|redirect|revalidatePath|error|warn|log|query|env|or|getAttribute|setAttribute|add|remove|createElement|toLocaleString|toLocaleDateString|toLocaleTimeString)$|^(redirect|revalidatePath|require|fetch|Error|RegExp|encodeURIComponent|cookies|headers|Intl\.DateTimeFormat)$/;
const looksText = (s: string) => /[A-Za-z]/.test(s) && !/^[a-z0-9_./:@#?=&%*,-]+$/.test(s) && !/^[A-Z_]+$/.test(s) && !/^(https?:|\/|bg-|text-|flex|grid|rounded|px-|py-|mt-|mb-|p-|w-|h-|border|font-|whitespace|field|!)/.test(s) && !/[{}<>]|\bselect\b/.test(s) && !/^[a-z]+(-[a-z]+)+$/.test(s);
const decode = (s: string) => s.replace(/&apos;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/&nbsp;/g, ' ');

export function extract(dir = 'src'): Found[] {
  const files: string[] = [];
  const walk = (d: string) => { for (const f of readdirSync(d)) { const p = join(d, f); if (statSync(p).isDirectory()) walk(p); else if (/\.tsx?$/.test(f)) files.push(p); } };
  walk(dir);
  const out = new Map<string, Found>();
  const add = (raw: string, file: string, kind: Found['kind']) => {
    const s = decode(raw).replace(/\s+/g, ' ').trim();
    if (s.length > 1 && looksText(kind === 'template' ? s.replace(/\{\d\}/g, '') : s) && !out.has(s)) out.set(s, { text: s, file, kind });
  };
  for (const f of files) {
    if (/ar-dict|\/i18n\.ts|ArabicDom/.test(f)) continue;
    const src = ts.createSourceFile(f, readFileSync(f, 'utf8'), ts.ScriptTarget.Latest, true, f.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
    const attrOf = (n: ts.Node) => { const p = n.parent; if (ts.isJsxAttribute(p)) return p; if (ts.isJsxExpression(p) && ts.isJsxAttribute(p.parent)) return p.parent; return null; };
    const visit = (n: ts.Node) => {
      if (ts.isJsxText(n)) add(n.text, f, 'jsx');
      else if (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n)) {
        const p = n.parent, a = attrOf(n);
        if (a) { if (!SKIP_ATTR.has(a.name.getText())) add(n.text, f, 'attr'); }
        else if (ts.isImportDeclaration(p) || ts.isExportDeclaration(p) || ts.isExpressionStatement(p) || ts.isLiteralTypeNode(p) || ts.isElementAccessExpression(p)) {/* skip */}
        else if (ts.isPropertyAssignment(p) && p.name === n) {/* object key */}
        else if (ts.isCallExpression(p) && SKIP_CALL.test(p.expression.getText().replace(/^.*?(\.\w+)$/, '$1'))) {/* skip */}
        else add(n.text, f, 'string');
      } else if (ts.isTemplateExpression(n)) {
        const a = attrOf(n);
        if (!(a && SKIP_ATTR.has(a.name.getText()))) {
          let s = n.head.text; n.templateSpans.forEach((sp, i) => { s += `{${i}}` + sp.literal.text; });
          if (/[A-Za-z]{3}/.test(s.replace(/\{\d\}/g, ''))) add(s, f, 'template');
        }
      }
      ts.forEachChild(n, visit);
    };
    visit(src);
  }
  return [...out.values()];
}

if (process.argv[1]?.includes('extract-ui-strings')) {
  const missing = process.argv.includes('--missing');
  const { toArabic } = require('../src/lib/ar-dict');
  const all = extract();
  for (const f of all) if (!missing || toArabic(f.text.replace(/\{\d\}/g, 'X')) === null) console.log(`${JSON.stringify(f.text)}  // ${f.kind} ${f.file}`);
  console.error(all.length + ' strings');
}
