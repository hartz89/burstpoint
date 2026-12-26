import { build } from 'esbuild';
import { createRequire } from 'node:module';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { RECORDER } from './breakpoints.ts';

/** Compile one spec file, the engine and the user's own React into a single page. */
export async function bundle(file: string, srcDir: string): Promise<{ html: string; bytes: number }> {
  const from = path.dirname(file), user = createRequire(file);
  const res = await build({
    stdin: {
      contents: `
        import * as mod from ${JSON.stringify(file)};
        import { Engine } from ${JSON.stringify(path.join(srcDir, 'engine.tsx'))};
        import { serve } from ${JSON.stringify(path.join(srcDir, 'specimen.ts'))};
        const specs = Object.values(mod).flat().filter((s) => s && s.__burstpoint);
        import { Sweeper } from ${JSON.stringify(path.join(srcDir, 'sweep.ts'))};
        const engine = window.engine = new Engine(specs);
        window.sweeper = new Sweeper(engine);
        if (location.hash !== '#run') serve(engine);`,
      resolveDir: from, loader: 'ts',
    },
    bundle: true, write: false, outdir: '/out', format: 'esm', platform: 'browser', target: 'chrome120', jsx: 'automatic', minify: true, legalComments: 'none', logLevel: 'silent',
    define: { 'process.env.NODE_ENV': '"production"' },
    loader: { '.svg': 'dataurl', '.png': 'dataurl', '.jpg': 'dataurl', '.webp': 'dataurl', '.woff2': 'dataurl', '.woff': 'dataurl', '.ttf': 'dataurl' },
    tsconfigRaw: existsSync(path.join(from, 'tsconfig.json')) ? undefined : { compilerOptions: { jsx: 'react-jsx' } },
    plugins: [{
      name: 'burstpoint',
      setup(b) {
        b.onResolve({ filter: /^burstpoint$/ }, () => ({ path: path.join(srcDir, 'index.ts') }));
        // The engine must share the component's copy of React, or hooks fail.
        b.onResolve({ filter: /^react(-dom)?(\/.*)?$/ }, (a) => (a.importer.startsWith(srcDir) ? { path: user.resolve(a.path) } : undefined));
      },
    }],
  });
  const js = res.outputFiles.find((f) => f.path.endsWith('.js'))!.text.replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\!--');
  const css = res.outputFiles.find((f) => f.path.endsWith('.css'))?.text.replace(/<\/style/gi, '<\\/style') ?? '';
  const html = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Specimen</title><script>${RECORDER}</script>
<style>${css}</style><style>html,body{margin:0!important;padding:0!important;min-width:0!important;background:#fff;color-scheme:light}body{overflow:visible}
*,*::before,*::after{transition:none!important;animation-duration:0s!important;animation-delay:0s!important}</style></head><body><script type="module">${js}</script></body></html>`;
  return { html, bytes: html.length };
}
