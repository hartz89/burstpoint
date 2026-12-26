import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import type { Browser, Frame, Page } from 'playwright';
import { bundle } from './bundle.ts';
import { rules, type RuleId } from './rules.ts';
import type { Cell, Engine, Fix, Plan } from './engine.tsx';
import type { Fault, Sweep, Sweeper } from './sweep.ts';

export type TextResult = Plan['texts'][number] & { cells: Cell[][]; fix: Fix | null };
export type Result = Omit<Plan, 'texts'> & {
  file: string; index: number; specimen: number; texts: TextResult[];
  /** Everything found other than the text limits, which are in `texts`. */
  faults: Fault[];
  /** How many cases each invariant was tried on. An invariant that is absent did not apply. */
  cases: Partial<Record<RuleId, number>>;
  skipped: Record<string, string>;
};
export type Run = { results: Result[]; specimens: string[]; renders: number; ms: number; browser: string; fingerprint: string };
declare const window: { engine: Engine; sweeper: Sweeper };
const LAYOUT: RuleId[] = ['clipped', 'spilled', 'escaped', 'collided', 'crushed', 'unreachable', 'threw', 'leaked'];

export function loadPlaywright(cwd: string): typeof import('playwright') {
  for (const from of [path.join(cwd, 'x.js'), import.meta.url]) try { return createRequire(from)('playwright'); } catch {}
  throw new Error('Playwright is not installed. Run: npm i -D playwright && npx playwright install chromium');
}

export async function run(files: string[], o: { cwd: string; srcDir: string; workers: number; runs: number; seed: number; log?: (s: string) => void }): Promise<Run> {
  const t0 = Date.now();
  const axe = readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8');
  const specimens = await Promise.all(files.map(async (f) => (await bundle(f, o.srcDir)).html));
  const browser: Browser = await loadPlaywright(o.cwd).chromium.launch();
  try {
    const open = async (file: number): Promise<{ page: Page; frame: Frame }> => {
      const page = await browser.newPage({ viewport: { width: 1600, height: 1200 } });
      const errors: string[] = [];
      page.on('pageerror', (e) => errors.push(e.message));
      await page.route('http://burstpoint.test/**', (r) => r.fulfill({
        contentType: 'text/html; charset=utf-8',
        body: new URL(r.request().url()).pathname === '/s' ? specimens[file] : '<!DOCTYPE html><style>body{margin:0}iframe{border:0;height:1100px;width:800px}</style><iframe src="/s#run"></iframe>',
      }));
      await page.goto('http://burstpoint.test/');
      const frame = page.frames().find((f) => f.url().includes('/s'))!;
      await frame.waitForFunction(() => window.engine, null, { timeout: 20000 }).catch(() => {
        throw new Error(`${path.relative(o.cwd, files[file])} did not load: ${errors[0] ?? 'timed out'}`);
      });
      await frame.addScriptTag({ content: axe });
      // Draw everything once, so that web fonts and injected styles are in place before measuring.
      await frame.evaluate(async () => {
        const e = window.engine;
        for (const s of e.specs) e.render(s, e.baseline(s), s.widths.max);
        await document.fonts.ready;
        await e.prepare();
        window.sweeper.light();
      });
      return { page, frame };
    };

    let renders = 0, fingerprint = '';
    // Each worker keeps one page per file, and pulls jobs from a shared queue.
    type Job = { file: number; go: (f: Frame, page: Page) => Promise<void> };
    const pool = async (jobs: Job[]) => {
      const queue = [...jobs];
      await Promise.all(Array.from({ length: Math.min(o.workers, jobs.length) }, async () => {
        let at = -1, tab: Awaited<ReturnType<typeof open>> | null = null;
        const close = async () => { if (tab) { renders += await tab.frame.evaluate(() => window.engine.renders); await tab.page.close(); } };
        for (;;) {
          let k = queue.findIndex((j) => j.file === at);
          if (k < 0) k = 0;
          const [job] = queue.splice(k, 1);
          if (!job) break;
          if (job.file !== at) { await close(); tab = await open((at = job.file)); }
          await job.go(tab!.frame, tab!.page);
        }
        await close();
      }));
    };

    const results: Result[] = [];
    await pool(files.map((_, file) => ({ file, go: async (f) => {
      fingerprint = await f.evaluate(() => window.engine.fingerprint());
      const plans = await f.evaluate(() => window.engine.specs.map((_, i) => window.engine.plan(i)));
      if (!plans.length) throw new Error(`${path.relative(o.cwd, files[file])} exports no proof(...)`);
      plans.forEach((p, index) => results.push({ ...p, file: path.relative(o.cwd, files[file]), index, specimen: file, faults: [], cases: {}, skipped: {},
        texts: p.texts.map((t) => ({ ...t, cells: [], fix: null })) }));
    } })));
    results.sort((a, b) => a.specimen - b.specimen || a.index - b.index);

    const add = (r: Result, id: string, s: Sweep) => {
      if (s.skipped) r.skipped[id] = s.skipped;
      for (const [k, n] of Object.entries(s.cases)) r.cases[k as RuleId] = (r.cases[k as RuleId] ?? 0) + n!;
      // The same fault can show up in several passes. The plainest one, found first, is enough.
      for (const f of s.faults) if (!r.faults.some((x) => x.rule === f.rule && x.el === f.el && x.condition === f.condition)) r.faults.push(f);
    };
    const job = (r: Result, id: string, go: (f: Frame, page: Page) => Promise<Sweep>): Job => ({ file: r.specimen, go: async (f, page) => add(r, id, await go(f, page)) });

    o.log?.(`Checking ${results.length} component${results.length === 1 ? '' : 's'} against ${Object.keys(rules).length - 1} invariants…`);
    await pool(results.flatMap((r): Job[] => [
      ...(r.finite ? [job(r, 'every combination', (f) => f.evaluate((i) => window.sweeper.exhaust(i), r.index))] : []),
      job(r, 'states', (f) => f.evaluate((i) => window.sweeper.states(i), r.index)),
      ...r.texts.flatMap((t) => t.profiles.map((_, pi): Job => ({ file: r.specimen, go: async (f) => {
        const [cells, n] = await f.evaluate(async ([i, p, q]) => { const was = window.engine.renders; return [await window.engine.scan(i as number, p as string, q as number), window.engine.renders - was] as const; }, [r.index, t.prop, pi]);
        t.cells[pi] = cells;
        for (const k of LAYOUT) r.cases[k] = (r.cases[k] ?? 0) + n;
      } }))),
    ]));
    o.log?.('Trying user settings, clicks and combined values, and looking for fixes…');
    await pool(results.flatMap((r): Job[] => [
      ...(['spacing', 'large', 'rtl'] as const).map((c) => job(r, c, (f) => f.evaluate(([i, c]) => window.sweeper.condition(i as number, c as any), [r.index, c]))),
      job(r, 'dark', async (f, page) => {
        await page.emulateMedia({ colorScheme: 'dark' });
        try { return await f.evaluate((i) => window.sweeper.condition(i, 'dark'), r.index); } finally { await page.emulateMedia({ colorScheme: 'light' }); }
      }),
      job(r, 'clicks', (f) => f.evaluate(([i, s]) => window.sweeper.explore(i, s), [r.index, o.seed] as const)),
      ...(r.finite ? [] : [job(r, 'combined', async (f): Promise<Sweep> => {
        const { found: x, runs } = await f.evaluate(([i, l, n, s]) => window.engine.interactions(i as number, l as any, n as number, s as number),
          [r.index, Object.fromEntries(r.texts.map((t) => [t.prop, t.cells])), o.runs, o.seed] as const);
        const cases = Object.fromEntries(LAYOUT.map((k) => [k, runs]));
        if (!x) return { cases, faults: [] };
        const parts = x.blame.map((b) => (b in x.lengths ? `${b} is ${x.lengths[b]} characters` : `${b} is ${x.failure.props[b]}`));
        return { cases, faults: [{ rule: x.failure.kind as RuleId, el: x.failure.el, detail: x.failure.detail, condition: 'default', w: x.w, props: x.failure.props, at: null, hits: 1, cases: runs,
          when: parts.length ? `when ${parts.join(' and ')}, at ${x.w}px` : `at ${x.w}px` }] };
      })]),
      ...r.texts.map((t) => ({ file: r.specimen, go: async (f: Frame) => {
        const fix = await f.evaluate(([i, p, c]) => window.engine.repair(i as number, p as string, c as any), [r.index, t.prop, t.cells] as const);
        if (!fix) return;
        let after = Infinity;
        for (let pi = 0; pi < t.profiles.length; pi++) {
          const cells = await f.evaluate(([i, p, q, x]) => window.engine.scan(i as number, p as string, q as number, x as any), [r.index, t.prop, pi, fix.patch] as const);
          after = Math.min(after, ...cells.map((c) => c.cap));
        }
        // Only offer a change that measurably helps.
        if (after > fix.before) t.fix = { ...fix, after };
      } })),
    ]));
    for (const r of results) r.faults.sort((a, b) => order.indexOf(a.rule) - order.indexOf(b.rule));
    return { results, specimens, renders, ms: Date.now() - t0, browser: browser.version(), fingerprint };
  } finally { await browser.close(); }
}

/** The narrowest point: the smallest limit over every width and kind of text. */
export function weakest(t: TextResult): { cap: number; w: number; profile: string; cell: Cell } {
  let out: ReturnType<typeof weakest> | null = null;
  t.cells.forEach((row, pi) => row.forEach((cell) => { if (!out || cell.cap < out.cap) out = { cap: cell.cap, w: cell.w, profile: t.profiles[pi], cell }; }));
  return out!;
}
const order = Object.keys(rules) as RuleId[];
/** The invariants that this component breaks. */
export const broken = (r: Result): RuleId[] => order.filter((k) => r.faults.some((f) => f.rule === k) || r.texts.some((t) => t.cells.flat().some((c) => c.fail?.kind === k)));
export const holds = (r: Result) => !broken(r).length;
