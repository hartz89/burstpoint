import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { chromium, type Browser, type Page } from 'playwright';
import { createServer, type ViteDevServer } from 'vite';

let vite: ViteDevServer, browser: Browser, page: Page, url: string;
const errors: string[] = [];
type R = { id: string; text: string; holds: number; wants: number; count: number; ellipsisFrom: number | null; kind: string; file: string | null; detail?: string };
const rooms = () => page.evaluate(() => (window as any).burstpoint.rooms.map((r: any) => ({ id: r.origin.id, kind: r.origin.kind, file: r.origin.file, text: r.text, holds: r.holds, wants: r.wants, count: r.count, ellipsisFrom: r.ellipsisFrom, detail: r.fault?.detail }))) as Promise<R[]>;
const ready = () => page.waitForFunction(() => /tight|have room/.test(document.querySelector('[data-burstpoint]')?.shadowRoot?.querySelector('strong')?.textContent ?? ''));
before(async () => {
  vite = await createServer({ configFile: path.resolve('demo/vite.config.ts'), server: { port: 0, host: '127.0.0.1' }, logLevel: 'error' });
  await vite.listen();
  url = vite.resolvedUrls!.local[0];
  browser = await chromium.launch();
  page = await browser.newPage({ viewport: { width: 1200, height: 800 } });
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(url);
  await ready();
});
after(async () => { await browser.close(); await vite.close(); });

test('traces text to its component, prop and file', async () => {
  const r = (await rooms()).find((x) => x.id === 'OrderRow.order.customer.name')!;
  assert.ok(r, JSON.stringify((await rooms()).map((x) => x.id)));
  assert.equal(r.count, 5);
  assert.equal(r.kind, 'data');
  assert.match(r.file!, /src\/App\.tsx$/);
});
test('the number is right: that length fits, and one more character breaks', async () => {
  const r = await page.evaluate(() => {
    const p = (window as any).burstpoint, room = p.rooms.find((x: any) => x.origin.id === 'OrderRow.order.customer.name');
    // Judge by hand, without the tool's own checks: does the name reach the next column?
    const next = room.node.parentElement.closest('.row').querySelector('.item').getBoundingClientRect().left, was = room.node.data, range = document.createRange();
    const right = (n: number) => { room.node.data = (was + (' ' + was).repeat(9)).slice(0, n).replace(/ $/, was[0]); range.selectNodeContents(room.node); const x = range.getBoundingClientRect().right; room.node.data = was; return x; };
    return { next, fits: right(room.holds), breaks: right(room.holds + 1) };
  });
  assert.ok(r.fits <= r.next + 3, JSON.stringify(r));
  assert.ok(r.breaks > r.next, JSON.stringify(r));
});
test('an ellipsis counts as deliberate', async () => {
  const r = (await rooms()).find((x) => x.id === 'OrderRow.order.item')!;
  assert.equal(r.detail, undefined);
  assert.ok(r.ellipsisFrom);
});
test('measuring is never seen: no text painted, no React state lost, no scroll', async () => {
  const before = await page.evaluate(() => document.querySelector('#root')!.innerHTML);
  await page.evaluate(() => {
    (window as any).seen = new Set(); const watch = () => { (window as any).seen.add(document.querySelector('#root')!.textContent); requestAnimationFrame(watch); }; watch();
    dispatchEvent(new Event('resize'));
  });
  await page.evaluate(() => { for (let k = 0; k < 5; k++) (window as any).burstpoint.scan(); });
  await page.waitForTimeout(600);
  assert.equal(await page.evaluate(() => (window as any).seen.size), 1);
  assert.equal(await page.evaluate(() => document.querySelector('#root')!.innerHTML), before);
});
test('every suggested fix works when written as a stylesheet', async () => {
  const out = await page.evaluate(async () => {
    const p = (window as any).burstpoint, root = document.querySelector('[data-burstpoint]')!.shadowRoot!, bad: string[] = [];
    let fixes = 0;
    for (const room of p.rooms.filter((r: any) => r.fault)) {
      p.inspect(room);
      const all = [...root.querySelectorAll<HTMLButtonElement>('.p [aria-pressed]')];
      fixes += all.length;
      for (const b of all) { b.click(); const v = root.querySelector('.p input + p')!; if (v.className !== 'ok') bad.push(`${room.origin.id} ${b.textContent}: ${v.textContent}`); }
      root.querySelector<HTMLButtonElement>('.p .x')!.click();
    }
    return { bad, fixes };
  });
  assert.deepEqual(out.bad, []);
  assert.equal(await page.evaluate(() => document.querySelectorAll('#root [style]').length), 0, 'undone without a trace');
  assert.ok(out.fixes >= 5, `only ${out.fixes} fixes`);
});
test('offers both ways out for a name: wrap, or shorten', async () => {
  const labels = await page.evaluate(() => {
    const p = (window as any).burstpoint, root = document.querySelector('[data-burstpoint]')!.shadowRoot!;
    p.inspect(p.rooms.find((r: any) => r.origin.id === 'OrderRow.order.customer.name'));
    const out = [...root.querySelectorAll('.p [aria-pressed]')].map((b) => b.textContent);
    root.querySelector<HTMLButtonElement>('.p .x')!.click();
    return out;
  });
  assert.deepEqual(labels, ['Try: let it wrap', 'Try: shorten it']);
});
test('marks other broken invariants, and drops them once they are mended', async () => {
  await page.evaluate(() => { const b = document.createElement('div'); b.id = 'extra'; b.innerHTML = '<p style="color:#bbb;background:#fff">Faint words</p><button style="width:40px;height:40px"></button><p>Total: NaN</p>'; document.querySelector('main')!.append(b); });
  const faults = () => page.evaluate(() => (window as any).burstpoint.faults.map((f: any) => f.rule).sort().join()) as Promise<string>;
  await page.waitForFunction(() => (window as any).burstpoint.faults.length === 3, null, { timeout: 15000 }).catch(() => {});
  assert.equal(await faults(), 'contrast,leaked,named');
  await page.evaluate(() => document.querySelector('#extra')!.remove());
  await page.waitForFunction(() => !(window as any).burstpoint.faults.length, null, { timeout: 15000 });
});
test('measures every layout in a hidden copy, and agrees with a real window of that width', async () => {
  const before = await page.evaluate(() => document.querySelector('#root')!.innerHTML);
  await page.evaluate(() => (window as any).burstpoint.probe());
  assert.deepEqual(await page.evaluate(() => (window as any).burstpoint.layouts), [{ from: 360, to: 760 }, { from: 761, to: 1000 }, { from: 1001, to: 1440 }]);
  assert.equal(await page.evaluate(() => document.querySelectorAll('iframe').length), 0);
  assert.equal(await page.evaluate(() => document.querySelector('#root')!.innerHTML), before);
  const told = await page.evaluate(() => {
    const p = (window as any).burstpoint, root = document.querySelector('[data-burstpoint]')!.shadowRoot!;
    p.inspect(p.rooms.find((r: any) => r.origin.id === 'OrderRow.order.customer.name'));
    const t = [...root.querySelectorAll('.p tr')].map((r) => [...r.children].map((c) => c.textContent)); root.querySelector<HTMLButtonElement>('.p .x')!.click(); return t;
  });
  assert.equal(told.length, 3);
  const m = /^\+(\d+) at (\d+)px$/.exec(told[1][1]!)!;
  assert.ok(m, JSON.stringify(told));
  const other = await browser.newPage({ viewport: { width: +m[2], height: 900 } });
  await other.goto(url); await other.waitForFunction(() => (window as any).burstpoint?.rooms.length);
  assert.equal(await other.evaluate(() => { const r = (window as any).burstpoint.rooms.find((x: any) => x.origin.id === 'OrderRow.order.customer.name'); return r.holds - r.text.length; }), +m[1]);
  await other.close();
});
test('stretching everything, then letting go, leaves the page as it was', async () => {
  const before = await page.evaluate(() => document.querySelector('#root')!.innerHTML);
  const slide = (v: string) => page.evaluate((v) => { const i = document.querySelector('[data-burstpoint]')!.shadowRoot!.querySelector<HTMLInputElement>('.b input')!; i.value = v; i.dispatchEvent(new Event('input')); return document.querySelector('[data-burstpoint]')!.shadowRoot!.querySelectorAll('.o').length; }, v);
  assert.ok(await slide('100') > 0);
  assert.notEqual(await page.evaluate(() => document.querySelector('#root')!.innerHTML), before);
  // The app goes on working while it is stretched.
  await page.getByRole('group', { name: 'Status' }).getByRole('button').nth(1).click();
  await slide('0');
  await page.getByRole('group', { name: 'Status' }).getByRole('button').nth(0).click();
  await page.waitForTimeout(100);
  const now = await page.evaluate(() => document.querySelector('#root')!.innerHTML), k = [...now].findIndex((c, i) => c !== before[i]);
  assert.ok(now === before, `${now.slice(k - 80, k + 80)}\n--- was\n${before.slice(k - 80, k + 80)}`);
});
test('command line: measures a running page at several widths', async () => {
  const p = spawn('node', ['bin/burstpoint.js', url, '--widths', '390,1200']);
  let out = ''; p.stdout.on('data', (d) => { out += d; }); p.stderr.on('data', (d) => { out += d; });
  const code = await new Promise((r) => p.on('close', r));
  assert.equal(code, 1, out);
  assert.match(out, /OrderRow\.order\.customer\.name/);
  assert.match(out, /texts measured at 390, 1200px/);
});
test('adds nothing to a production build', async () => {
  const { build } = await import('vite');
  process.env.NODE_ENV = 'production';
  const r = await build({ configFile: path.resolve('demo/vite.config.ts'), logLevel: 'error', build: { write: false } }) as any;
  assert.ok(!/data-burstpoint|Check text room|@burstpoint/.test(JSON.stringify(r.output.map((o: any) => o.code ?? String(o.source)))));
});
test('no errors on the page', () => assert.deepEqual(errors, []));
