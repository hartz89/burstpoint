import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer, type Server } from 'node:http';
import { spawn, spawnSync } from 'node:child_process';
import { build } from 'esbuild';
import { chromium, type Browser, type Page } from 'playwright';
import { edges, layouts, layoutName, widthsFor } from '../src/breakpoints.ts';

const reads: [string, number[]][] = [
  ['(min-width: 768px)', [768]], ['(max-width: 767px)', [768]], ['(max-width: 767.98px)', [768]], ['(min-width: 48em)', [768]],
  ['(width >= 48rem)', [768]], ['(width < 48rem)', [768]], ['(width > 767px)', [768]], ['(width <= 767px)', [768]],
  ['(400px <= width < 700px)', [400, 700]], ['screen and (min-width:600px) and (max-width:899.95px)', [600, 900]], ['not all and (min-width: 1024px)', [1024]],
  ['(min-inline-size: 30rem)', [480]], ['(768px <= width)', [768]],
  ['(prefers-color-scheme: dark)', []], ['(min-height: 600px)', []], ['(min-device-width: 600px)', []], ['(hover: hover)', []], ['print', []],
];
for (const [q, want] of reads) test(`reads ${q}`, () => assert.deepEqual(edges(q), want));
test('tests both sides of each breakpoint', () => assert.deepEqual(widthsFor([768, 1024], 360, 1000), [360, 767, 768, 1000]));
test('names layouts', () => { const l = layouts([768, 1024], 360, 1440); assert.deepEqual(l.map((x) => layoutName(x, l)), ['up to 767px', '768 to 1023px', 'from 1024px']); });

// A page whose only faults are at 700 to 759px, where nobody looks, and inside a container.
const html = `<!doctype html><html lang="en"><title>t</title><script>matchMedia('(min-width: 1200px)')</script><style>
body{margin:0;font:16px monospace}.unused{color:red}@media(min-width:500px){.unused{color:blue}}
.bar{height:24px;overflow:hidden;white-space:nowrap}@media(min-width:700px) and (max-width:759.98px){.bar{width:150px}}
@media(min-width:900px){a:hover{color:red}}@media print{.bar{width:10px}}
.box{container:side/inline-size;margin:0 50px}@container side (min-width:830px){.in{padding:1px}}
.nest{@media(width>=65rem){padding:2px}}
</style><div class="bar">Open orders</div><p><a href="#x">Link</a></p><div class="box"><div class="in">Inside</div></div><p class="nest">Nested</p></html>`;
let server: Server, url: string, browser: Browser, page: Page;
before(async () => {
  server = createServer((_, r) => { r.setHeader('content-type', 'text/html'); r.end(html); });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  url = `http://127.0.0.1:${(server.address() as any).port}/`;
  browser = await chromium.launch(); page = await browser.newPage();
  await page.goto(url);
  const js = await build({ entryPoints: ['src/breakpoints.ts'], bundle: true, write: false, format: 'iife', globalName: 'bp' });
  await page.addScriptTag({ content: js.outputFiles[0].text });
});
after(async () => { await browser.close(); server.close(); });
test('finds the breakpoints in use: nested, on hover and in containers, but not for unused classes or print', async () => {
  assert.deepEqual(await page.evaluate(() => (window as any).bp.breaks()), { media: [700, 760, 900, 1040], container: [{ at: 830, name: 'side' }], unread: 0 });
});
test('command line: finds a fault that exists only between two breakpoints', async () => {
  const p = spawn('node', ['bin/burstpoint.js', url, '--wait', '50']); let out = '';
  p.stdout.on('data', (d) => { out += d; }); p.stderr.on('data', (d) => { out += d; });
  await new Promise((r) => p.on('close', r));
  // 930: the container reaches 830px when the window is 930px. 1200 is known only to JavaScript.
  assert.match(out, /changes layout at 700, 760, 900, 930, 1040, 1200px/);
  assert.match(out, /“Open orders”\n\s+at 7(00|59)px/);
  assert.match(out, /up to 699px: fits {3}700 to 759px: \+\d+ {3}760 to 899px: fits/);
});
test('components: finds a control that is broken only in the middle layout, past the default widths', () => {
  const r = spawnSync('node', ['bin/burstpoint.js', 'test/fixtures/responsive.proof.tsx', 'test/fixtures/matchmedia.proof.tsx', '--json', '--runs', '40', '--report', '.burstpoint-test-bp'], { encoding: 'utf8', maxBuffer: 1e9 });
  spawnSync('rm', ['-rf', '.burstpoint-test-bp']);
  assert.ok(r.stdout, r.stderr);
  const by = Object.fromEntries(JSON.parse(r.stdout).results.map((x: any) => [x.name, x]));
  assert.deepEqual(by.menu.breakpoints, [800, 1000]);
  assert.deepEqual(by.menu.faults.map((f: any) => [f.rule, f.when]), [['named', 'when the component is 800px']]);
  assert.deepEqual(by.script.breakpoints, [700]);
  assert.deepEqual(by.container.breakpoints, [440]);
  assert.deepEqual(by.fixed.breakpoints, [], 'a fixed viewport never crosses a media query');
});
