// The demo page: the sample app from demo/, with the overlay switched on, as static files.
import { build } from 'esbuild';
import { RECORDER } from '../src/breakpoints.ts';
import { copyFileSync, mkdirSync, writeFileSync } from 'node:fs';
const out = process.argv[2] ?? 'site/dist';
mkdirSync(out, { recursive: true });
await build({
  stdin: { contents: `import './demo/src/main.tsx'; import { start } from './src/live/overlay.ts'; setTimeout(() => start({ open: true, axe: 'axe.min.js' }), 50);`, resolveDir: '.', loader: 'ts' },
  bundle: true, outfile: `${out}/app.js`, format: 'iife', keepNames: true, jsx: 'automatic', define: { 'process.env.NODE_ENV': '"production"' }, target: 'chrome120', legalComments: 'none',
});
writeFileSync(`${out}/app.html`, `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Sample app</title><script>${RECORDER}</script><link rel="stylesheet" href="app.css"></head><body><div id="root"></div><script src="app.js"></script></body></html>`);
copyFileSync('site/index.html', `${out}/index.html`);
copyFileSync('node_modules/axe-core/axe.min.js', `${out}/axe.min.js`);
