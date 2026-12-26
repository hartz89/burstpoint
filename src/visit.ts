import type { Page } from 'playwright';
import { layoutName, layouts, RECORDER, solve, widthsFor, type Breaks, type Layout } from './breakpoints.ts';
import { loadPlaywright } from './run.ts';
import type { Room } from './live/measure.ts';

type Found = Omit<Room, 'node'> & { width: number; url: string };
const MIN = 360, MAX = 1440;
/** Measure running pages in each of their layouts. Any framework will do. */
export async function visit(urls: string[], o: { cwd: string; widths: number[] | null; wait: number; json: boolean; inject: string }): Promise<number> {
  const browser = await loadPlaywright(o.cwd).chromium.launch(), all: Found[] = [], found = new Map<string, { widths: number[]; points: number[]; unread: number }>();
  const open = async (url: string, width: number): Promise<Page> => {
    const page = await browser.newPage({ viewport: { width, height: 900 }, bypassCSP: true });
    await page.addInitScript(RECORDER);
    await page.goto(url, { waitUntil: 'load' });
    await page.waitForLoadState('networkidle', { timeout: 5000 }).catch(() => {});
    await page.waitForTimeout(o.wait);
    await page.addScriptTag({ path: o.inject });
    return page;
  };
  const look = (p: Page) => p.evaluate(() => (window as any).__burstpointBreaks() as Breaks);
  try {
    await Promise.all(urls.map(async (url) => {
      if (o.widths) { found.set(url, { widths: o.widths, points: [], unread: 0 }); return; }
      // A narrow and a wide page can hold different elements, so ask both.
      const pages = await Promise.all([MIN, MAX].map((w) => open(url, w))), [a, b] = await Promise.all(pages.map(look)), page = pages[1];
      const inner = [...new Map([...a.container, ...b.container].map((c) => [c.name + c.at, c])).values()];
      const solved = await solve(inner, MIN, MAX, async (w, name) => { await page.setViewportSize({ width: w, height: 900 }); return page.evaluate((n) => (window as any).__burstpointContainers(n) as number[], name); });
      await Promise.all(pages.map((p) => p.close()));
      const points = [...new Set([...a.media, ...b.media, ...solved])].filter((n) => n > MIN && n <= MAX).sort((x, y) => x - y);
      found.set(url, { points, unread: Math.max(a.unread, b.unread), widths: widthsFor(points, MIN, MAX) });
    }));
    const queue = urls.flatMap((url) => found.get(url)!.widths.map((width) => ({ url, width })));
    await Promise.all(Array.from({ length: 6 }, async () => {
      for (let j = queue.shift(); j; j = queue.shift()) {
        const page = await open(j.url, j.width);
        for (const r of await page.evaluate(() => (window as any).__burstpointScan() as Omit<Room, 'node'>[])) all.push({ ...r, ...j });
        await page.close();
      }
    }));
  } finally { await browser.close(); }
  const order = (r: Found) => r.holds - r.text.length;
  // One entry per place in the code, at the width where it is tightest.
  const by = new Map<string, Found[]>();
  for (const r of all.sort((a, b) => a.width - b.width)) by.set(r.origin.id, [...(by.get(r.origin.id) ?? []), r]);
  const worst = (l: Found[]) => l.reduce((a, b) => (b.fault && (!a.fault || order(b) < order(a)) ? b : a));
  const list = [...by.values()].map(worst), bad = list.filter((r) => r.fault).sort((a, b) => order(a) - order(b));
  if (o.json) { console.log(JSON.stringify({ pages: Object.fromEntries(found), texts: list, all }, null, 1)); return bad.length ? 1 : 0; }
  const amount = (r: Found) => (!r.fault ? 'fits' : order(r) < 0 ? 'broken' : '+' + order(r));
  for (const r of bad) {
    const n = order(r), what = r.origin.component ? `${r.origin.component}${r.origin.prop ? '.' + r.origin.prop : ''}` : '';
    console.log(`${amount(r).padStart(7)}  ${what ? what + '  ' : ''}“${r.text.slice(0, 40)}”${r.count > 1 ? ` ×${r.count}` : ''}\n         at ${r.width}px${n < 0 ? '' : `, ${r.holds + 1} characters`}: ${r.fault!.detail}${r.origin.file ? ` · ${r.origin.file.replace(/^\//, '')}` : ''}`);
    const f = found.get(r.url)!, ls: Layout[] = layouts(f.points, f.widths[0], f.widths.at(-1)!), mine = by.get(r.origin.id)!.filter((x) => x.url === r.url);
    if (ls.length > 1) console.log(`         ${ls.map((l) => { const in_ = mine.filter((x) => x.width >= l.from && x.width <= l.to); return `${layoutName(l, ls)}: ${in_.length ? amount(worst(in_)) : 'not shown'}`; }).join('   ')}`);
  }
  console.log('');
  for (const [url, f] of found) {
    if (!o.widths) console.log(f.points.length ? `${url} changes layout at ${f.points.join(', ')}px. Measured at ${f.widths.join(', ')}px.` : `${url} has no breakpoints. Measured at ${f.widths.join(', ')}px.`);
    if (f.unread) console.log(`  ${f.unread} stylesheet${f.unread > 1 ? 's' : ''} from another site could not be read, so some breakpoints may be missing. Set --widths to add them.`);
  }
  console.log(`${list.length} texts measured${o.widths ? ` at ${o.widths.join(', ')}px` : ''}. ${bad.length ? `${bad.length} cannot hold the length they should. +6 means that 6 more characters fit.` : 'All have room.'}`);
  return bad.length ? 1 : 0;
}
