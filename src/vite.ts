import { createReadStream } from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { RECORDER } from './breakpoints.ts';

/** plugins: [react(), burstpoint()]. Adds the overlay to the dev server, and nothing to builds. */
export default function burstpoint(options: { open?: boolean } = {}) {
  const live = path.resolve(path.dirname(fileURLToPath(import.meta.url)), 'live.js'), id = '/@burstpoint';
  const axe = createRequire(import.meta.url).resolve('axe-core/axe.min.js'), served = '/@burstpoint-axe.js';
  return {
    name: 'burstpoint',
    apply: 'serve' as const,
    resolveId: (x: string) => (x === id ? id : undefined),
    load: (x: string) => (x === id ? `import { start } from ${JSON.stringify('/@fs' + (live.startsWith('/') ? '' : '/') + live.replace(/\\/g, '/'))};\nstart(${JSON.stringify({ ...options, editor: true, axe: served })});` : undefined),
    configureServer(server: any) {
      server.middlewares.use(served, (_: unknown, res: any) => { res.setHeader('content-type', 'text/javascript'); createReadStream(axe).pipe(res); });
    },
    config: () => ({ server: { fs: { allow: [process.cwd(), path.dirname(live)] } } }),
    transformIndexHtml: () => [{ tag: 'script', children: RECORDER, injectTo: 'head-prepend' as const }, { tag: 'script', attrs: { type: 'module', src: id }, injectTo: 'body' as const }],
  };
}
