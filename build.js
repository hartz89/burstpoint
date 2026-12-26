import { build } from 'esbuild';
const node = { bundle: true, packages: 'external', platform: 'node', format: 'esm', target: 'node22', outdir: 'dist', loader: { '.html': 'text' } };
const web = { bundle: true, platform: 'browser', target: 'chrome120', legalComments: 'none' };
// The command line runs from dist. The engine stays in src, and is compiled together with each component.
await Promise.all([
  build({ ...node, entryPoints: ['src/cli.ts', 'src/vite.ts'] }),
  build({ ...web, entryPoints: { live: 'src/live/index.ts', 'live-auto': 'src/live/auto.ts' }, format: 'esm', outdir: 'dist' }),
  build({ ...web, entryPoints: { inject: 'src/live/inject.ts' }, format: 'iife', minify: true, outdir: 'dist' }),
]);
