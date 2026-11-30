// Builds the UI into one self-contained HTML file that LR_Pick_Flagger_webview.py loads.
// Usage: pnpm build   (from ui/)
import * as esbuild from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const out = path.join(here, '..', 'LR Pick Flagger (standalone).html');

const js = await esbuild.build({
  entryPoints: [path.join(here, 'src/main.tsx')],
  bundle: true,
  minify: true,
  format: 'iife',
  target: ['safari15'], // WKWebView on macOS 12+
  jsx: 'automatic',
  define: { 'process.env.NODE_ENV': '"production"' },
  write: false,
  legalComments: 'none',
});
const css = await esbuild.transform(fs.readFileSync(path.join(here, 'src/styles.css'), 'utf8'), {
  loader: 'css', minify: true, target: ['safari15'],
});

const jsText = js.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
const template = fs.readFileSync(path.join(here, 'src/index.html'), 'utf8');
if (template.split('<body>').length !== 2) {
  throw new Error('index.html must contain exactly one literal <body> tag (the Python loader injects the bridge after it)');
}
const html = template
  .replace('/*__CSS__*/', () => css.code)
  .replace('/*__JS__*/', () => jsText);
fs.writeFileSync(out, html);
console.log(`wrote ${path.relative(process.cwd(), out)} (${(Buffer.byteLength(html) / 1024).toFixed(1)} KB)`);
