/** Runs inside the page. Rendering, measuring and searching all happen here, so a case costs no round trip. */
import { Component, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import * as fc from 'fast-check';
import { check, describe, leaked, toBox, type Violation } from './checks.ts';
import { breaks, containers, layouts, solve, widthsFor, type Layout } from './breakpoints.ts';
import type { Domain, Profile, Spec, TextDomain } from './index.ts';

export type Patch = { up: number; css: Record<string, string>; el?: string }[];
export type Failure = { kind: string; el: string; by: number; detail: string; props: Record<string, unknown> };
/** `cap`: every length from the minimum to here was rendered, in every variant, and held. */
export type Cell = { w: number; cap: number; ellipsisFrom: number | null; fail: Failure | null };
export type Fix = { patch: Patch; restyles: boolean; before: number; after: number; resolved: number; cases: number };
export type Plan = {
  name: string; widths: number[]; breakpoints: number[]; viewport?: number; variants: number; allVariants: boolean; finite: boolean;
  texts: { prop: string; min: number; max: number; example: string; profiles: string[] }[];
  props: Record<string, { kind: string; values?: string[] }>;
};
type Props = Record<string, unknown>;

class Boundary extends Component<{ children: ReactNode; onError: (e: unknown) => void }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(e: unknown) { this.props.onError(e); }
  render() { return this.state.failed ? null : this.props.children; }
}

export class Engine {
  renders = 0;
  private roots = new Map<Spec, { root: ReturnType<typeof createRoot>; el: HTMLElement }>();
  private key = 0;
  private threw: unknown = null;
  stage!: HTMLElement;
  constructor(public specs: Spec[]) {
    // Errors in event handlers and effects surface here, not in render.
    addEventListener('error', (e) => { this.threw = e.error ?? e.message; });
    // Clicking must not leave the page.
    addEventListener('click', (e) => { if ((e.target as Element).closest?.('a[href]')) e.preventDefault(); });
    addEventListener('submit', (e) => e.preventDefault());
  }
  /** Menus and dialogs that the component rendered outside itself. */
  portals(): HTMLElement[] {
    const stages = new Set([...this.roots.values()].map((r) => r.el));
    return [...document.body.children].filter((e): e is HTMLElement => e instanceof HTMLElement && !stages.has(e) && !/^(SCRIPT|STYLE)$/.test(e.tagName) && !('burstpoint' in e.dataset));
  }
  unmount(spec: Spec) {
    const r = this.roots.get(spec);
    if (!r) return;
    flushSync(() => r.root.unmount());
    r.el.remove();
    this.roots.delete(spec);
  }

  /** The iframe is the viewport, so media queries see the width under test. */
  private resize(spec: Spec, w: number) {
    const view = (spec.viewport ?? w) + 'px';
    const frame = window.frameElement as HTMLElement | null;
    if (frame && frame.style.width !== view) frame.style.width = view;
    this.stage.style.width = w + 'px';
  }

  /** `update` keeps the mounted component and changes its props, as a parent would. */
  render(spec: Spec, props: Props, w: number, rtl = false, update = false) {
    let r = this.roots.get(spec);
    if (!r) {
      const el = document.createElement('div');
      el.dataset.stage = '';
      document.body.append(el);
      r = { root: createRoot(el, { onCaughtError() {}, onUncaughtError: (e: unknown) => { this.threw = e; } } as object), el };
      this.roots.set(spec, r);
    }
    for (const [s, o] of this.roots) o.el.style.display = s === spec ? 'block' : 'none';
    this.stage = r.el;
    this.stage.dir = rtl ? 'rtl' : 'ltr';
    this.resize(spec, w);
    this.threw = null;
    this.renders++;
    const inner = <Boundary key={update ? this.key : ++this.key} onError={(e) => { this.threw = e; }}><Case spec={spec} props={props} /></Boundary>;
    flushSync(() => r!.root.render(spec.wrap ? spec.wrap(inner) : inner));
  }

  faults(spec: Spec, props: Props): Violation[] {
    if (this.threw) return [{ kind: 'threw', el: '', text: '', by: 0, detail: String((this.threw as Error)?.message ?? this.threw).slice(0, 160), rect: [0, 0, 0, 0] }];
    const given = Object.values(props).join(' ');
    const v = [...check(this.stage), ...leaked(this.stage, given)];
    for (const p of this.portals()) v.push(...check(p, { ...toBox(document.documentElement.getBoundingClientRect()) }), ...leaked(p, given));
    for (const [name, rule] of Object.entries(spec.invariants ?? {})) {
      const m = rule(this.stage, props as never);
      if (m) v.push({ kind: 'custom', el: name, text: '', by: 0, detail: m, rect: [0, 0, 0, 0] });
    }
    return v.filter((x) => x.kind === 'truncated' || !spec.allow?.includes(x.kind));
  }
  private tick = new MessageChannel();
  /** Let React finish what effects have queued. Left pending over some 50 cases, it takes them for an endless loop. */
  private breathe() { return new Promise<void>((r) => { this.tick.port1.onmessage = () => r(); this.tick.port2.postMessage(0); }); }
  async test(spec: Spec, props: Props, w: number, rtl = false, patch?: Patch, target?: string) {
    if (this.renders % 16 === 0) await this.breathe();
    this.render(spec, props, w, rtl);
    if (patch) this.apply(patch, String(props[target!]));
    return this.faults(spec, props);
  }
  /** Components that measure themselves finish laying out a little later. */
  async settled(spec: Spec, props: Props, w: number, rtl = false, patch?: Patch, target?: string) {
    this.render(spec, props, w, rtl);
    // A ResizeObserver callback that sets state is painted two frames on. Give a fault twice as long to clear.
    const look = async () => {
      for (let k = 0; k < 2; k++) await new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
      if (patch) this.apply(patch, String(props[target!]));
      return this.faults(spec, props);
    };
    const first = await look();
    if (!first.some((v) => v.kind !== 'truncated')) return first;
    await new Promise((r) => setTimeout(r, 30));
    return look();
  }

  // ---- What there is to test ----
  baseline(spec: Spec): Props {
    return Object.fromEntries(Object.entries<Domain>(spec.props).map(([k, d]) => [k, d.kind === 'enum' ? d.values[0] : d.example]));
  }
  variants(spec: Spec): { list: Props[]; all: boolean } {
    const enums = Object.entries<Domain>(spec.props).flatMap(([k, d]) => (d.kind === 'enum' ? [[k, d.values] as const] : []));
    const total = enums.reduce((n, [, v]) => n * v.length, 1);
    if (total <= 48) return { all: true, list: enums.reduce<Props[]>((acc, [k, vs]) => acc.flatMap((p) => vs.map((v) => ({ ...p, [k]: v }))), [{}]) };
    return { all: false, list: [{}, ...enums.flatMap(([k, vs]) => vs.slice(1).map((v) => ({ [k]: v })))] };
  }
  private points = new Map<Spec, number[]>();
  /** Find each component's breakpoints. Every state is drawn first, as each may bring its own CSS. */
  async prepare() {
    // Styles that a component brings while mounted must not count as another's.
    for (const spec of this.specs) this.unmount(spec);
    for (const spec of this.specs) {
      const base = this.baseline(spec), { min, max, open } = spec.widths, end = open ? 1600 : max;
      const media = new Set<number>(), inner = new Map<string, { at: number; name: string }>();
      for (const w of [end, min]) for (const v of this.variants(spec).list) {
        if (this.renders % 16 === 0) await this.breathe();
        this.render(spec, { ...base, ...v }, w);
        const b = breaks();
        b.media.forEach((n) => media.add(n));
        b.container.forEach((c) => inner.set(c.name + c.at, c));
      }
      const solved = await solve([...inner.values()], min, end, async (w, name) => { this.render(spec, base, w); return containers(name, this.stage); });
      // With a fixed viewport, media queries never change.
      this.points.set(spec, [...new Set([...(spec.viewport ? [] : media), ...solved])].filter((n) => n > min && n <= end).sort((a, b) => a - b));
      this.unmount(spec);
    }
  }
  private end(spec: Spec) { return Math.max(spec.widths.max, ...(this.points.get(spec) ?? [])); }
  widths(spec: Spec) {
    const { min, max, step } = spec.widths, out: number[] = [];
    for (let w = min; w < max; w += step) out.push(w);
    return widthsFor(this.points.get(spec) ?? [], min, this.end(spec), [...out, max]);
  }
  layouts(spec: Spec): Layout[] { return layouts(this.points.get(spec) ?? [], spec.widths.min, this.end(spec)); }
  /** One width for each layout, at its narrowest, and the widest of all. */
  each(spec: Spec): number[] { return [...new Set([...this.layouts(spec).map((l) => l.from), this.end(spec)])]; }
  texts(spec: Spec) {
    return Object.entries<Domain>(spec.props).filter((e): e is [string, TextDomain] => e[1].kind === 'text');
  }
  plan(i: number): Plan {
    const spec = this.specs[i], v = this.variants(spec);
    return {
      name: spec.name, widths: this.widths(spec), viewport: spec.viewport, breakpoints: this.points.get(spec) ?? [], variants: v.list.length, allVariants: v.all, finite: !this.texts(spec).length,
      texts: this.texts(spec).map(([prop, d]) => ({ prop, min: d.min, max: d.max, example: d.example, profiles: d.profiles.map((p) => p.id) })),
      props: Object.fromEntries(Object.entries<Domain>(spec.props).map(([k, d]) => [k, { kind: d.kind, values: d.kind === 'enum' ? d.values.map(String) : undefined }])),
    };
  }

  // ---- 1. Limits: try every length, in every variant ----
  failure(v: Violation[], props: Props): Failure | null {
    const hard = v.find((x) => x.kind !== 'truncated');
    return hard ? { kind: hard.kind, el: hard.el, by: hard.by, detail: hard.detail, props } : null;
  }
  async scan(i: number, prop: string, pi: number, patch?: Patch): Promise<Cell[]> {
    const spec = this.specs[i], d = spec.props[prop] as TextDomain, profile = d.profiles[pi];
    const base = this.baseline(spec), { list } = this.variants(spec);
    const cells: Cell[] = [];
    for (const w of this.widths(spec)) {
      const cell: Cell = { w, cap: d.max, ellipsisFrom: null, fail: null };
      const at = (n: number, variant: Props) => ({ ...base, ...variant, [prop]: profile.make(n) });
      const note = (v: Violation[], n: number, props: Props) => {
        if (v.some((x) => x.kind === 'truncated')) cell.ellipsisFrom = Math.min(cell.ellipsisFrom ?? n, n);
        return this.failure(v, props);
      };
      const climb = async (wait: boolean) => {
        for (let n = d.min; n <= d.max; n++) for (const variant of list) {
          const p = at(n, variant);
          let f = note(wait ? await this.settled(spec, p, w, profile.rtl, patch, prop) : await this.test(spec, p, w, profile.rtl, patch, prop), n, p);
          // A fault only counts if it is still there once the component has settled.
          if (f && !wait) f = this.failure(await this.settled(spec, p, w, profile.rtl, patch, prop), p);
          if (f) { cell.cap = n - 1; cell.fail = f; return; }
        }
      };
      await climb(false);
      // And holding only counts if it still holds once settled. If not, redo this cell slowly.
      if (cell.cap >= d.min) for (const variant of list)
        if (this.failure(await this.settled(spec, at(cell.cap, variant), w, profile.rtl, patch, prop), {})) {
          Object.assign(cell, { cap: d.max, fail: null, ellipsisFrom: null });
          await climb(true);
          break;
        }
      cells.push(cell);
    }
    return cells;
  }

  // ---- 2. Interactions: values that hold alone, but break together or between the sampled widths ----
  async interactions(i: number, limits: Record<string, Cell[][]>, runs: number, seed: number) {
    const spec = this.specs[i], ws = this.widths(spec), base = this.baseline(spec);
    const texts = this.texts(spec);
    const capAt = (prop: string, pi: number, w: number) => {
      const c = limits[prop][pi];
      const hi = ws.findIndex((x) => x >= w), lo = ws[hi] === w ? hi : hi - 1;
      return Math.min(c[lo].cap, c[hi].cap);
    };
    // Text of one script at a time, as real pages have.
    const shape: Record<string, fc.Arbitrary<any>> = { $w: fc.integer({ min: ws[0], max: ws.at(-1)! }), $rtl: fc.boolean() };
    for (const [k, d] of Object.entries<Domain>(spec.props))
      shape[k] = d.kind === 'enum' ? fc.constantFrom(...d.values)
        : d.kind === 'int' ? fc.integer({ min: d.min, max: d.max })
        : fc.oneof({ weight: 2, arbitrary: fc.constant(d.max) }, { weight: 3, arbitrary: fc.integer({ min: d.min, max: d.max }) })
            .chain((n) => fc.nat(d.profiles.length - 1).map((p) => ({ n, p })));
    const build = (c: any) => {
      const props: Props = {};
      let ok = true;
      for (const [k, d] of Object.entries<Domain>(spec.props)) {
        if (d.kind !== 'text') { props[k] = c[k]; continue; }
        let p = c[k].p as number;
        if (Boolean(d.profiles[p].rtl) !== c.$rtl) p = d.profiles.findIndex((x: Profile) => Boolean(x.rtl) === c.$rtl);
        if (p < 0) p = 0;
        const n = Math.min(c[k].n, capAt(k, p, c.$w));
        if (n < d.min) ok = false;
        props[k] = d.profiles[p].make(n);
      }
      return { props, ok };
    };
    const probe = async (props: Props, w: number, rtl: boolean) =>
      this.failure(await this.test(spec, props, w, rtl), props) && this.failure(await this.settled(spec, props, w, rtl), props);
    const res = await fc.check(fc.asyncProperty(fc.record(shape), async (c: any) => {
      const { props, ok } = build(c);
      return !ok || !(await probe(props, c.$w, c.$rtl));
    }), { numRuns: runs, seed, endOnFailure: false });
    if (!res.failed || !res.counterexample) return { runs: res.numRuns, found: null };
    const c = res.counterexample[0] as any, { props } = build(c);
    const f = await probe(props, c.$w, c.$rtl);
    if (!f) return { runs: res.numRuns, found: null };
    // Reset whatever does not matter, so that only the props to blame are left.
    let least = props;
    for (const k of Object.keys(props)) {
      const without = { ...least, [k]: base[k] };
      if (await probe(without, c.$w, c.$rtl)) least = without;
    }
    const blame = Object.keys(least).filter((k) => least[k] !== base[k]);
    const last = (await probe(least, c.$w, c.$rtl)) || f;
    return { runs: res.numRuns, found: { w: c.$w as number, rtl: c.$rtl as boolean, blame, failure: { ...last, props: least }, lengths: Object.fromEntries(texts.map(([k]) => [k, String(least[k]).length])) } };
  }

  // ---- 3. Repair: try CSS changes on the real component, and keep one that works ----
  private find(value: string): HTMLElement | null {
    const w = document.createTreeWalker(this.stage, NodeFilter.SHOW_TEXT), v = value.trim();
    for (let n = w.nextNode() as Text | null; n; n = w.nextNode() as Text | null) if (v && n.data.includes(v)) return n.parentElement;
    return null;
  }
  apply(patch: Patch, value: string) {
    const from = this.find(value);
    for (const p of patch) {
      let e: HTMLElement | null = from;
      for (let k = 0; k < p.up && e; k++) e = e.parentElement;
      if (!e || !this.stage.contains(e) || e === this.stage) continue;
      p.el = describe(e);
      for (const [k, v] of Object.entries(p.css)) e.style.setProperty(k, v, 'important');
    }
  }
  /** Where everything sits. Two equal signatures mean that a patch changed nothing you can see. */
  signature() {
    const s = this.stage.getBoundingClientRect();
    return [...this.stage.querySelectorAll('*')].map((e) => { const r = e.getBoundingClientRect(); return [r.x - s.x, r.y - s.y, r.width, r.height].map((n) => Math.round(n)).join(); }).join(';');
  }
  async repair(i: number, prop: string, cells: Cell[][]): Promise<Fix | null> {
    const spec = this.specs[i], d = spec.props[prop] as TextDomain, base = this.baseline(spec);
    type Case = { props: Props; w: number; rtl?: boolean };
    const broken: Case[] = [];
    cells.forEach((row, pi) => row.forEach((c) => {
      if (!c.fail || c.cap < d.min) return;
      const rtl = d.profiles[pi].rtl;
      broken.push({ props: c.fail.props, w: c.w, rtl }, { props: { ...c.fail.props, [prop]: d.profiles[pi].make(d.max) }, w: c.w, rtl });
    }));
    if (!broken.length) return null;
    const pick = (list: Case[], n: number) => list.filter((_, k) => k % Math.ceil(list.length / n) === 0);
    const sample = pick(broken, 24);
    const plain = this.widths(spec).map((w): Case => ({ props: base, w }));
    const before = plain.map((c) => { this.render(spec, c.props, c.w); return this.signature(); });

    let depth = 0;
    this.render(spec, base, this.end(spec));
    const heights: string[] = [];
    for (let e = this.find(String(base[prop])); e && e !== this.stage; e = e.parentElement) { depth++; heights.push(getComputedStyle(e).height); }
    const changes: Record<string, string>[] = [
      { 'overflow-wrap': 'anywhere' }, { 'min-width': '0' }, { 'white-space': 'normal' }, { 'flex-wrap': 'wrap' },
      { 'max-width': '100%' }, { height: 'auto' }, { 'flex-shrink': '1' }, { 'line-height': '1.25' },
    ];
    const singles: Patch[] = [];
    for (let up = 0; up < Math.min(depth, 5); up++) {
      for (const css of changes) singles.push([{ up, css }]);
      // Lets a fixed-height box grow, while short content keeps the height it has today.
      if (/px$/.test(heights[up])) singles.push([{ up, css: { height: 'auto', 'min-height': heights[up] } }]);
    }

    const score = async (patch: Patch) => {
      let n = 0;
      for (const c of sample) if (!this.failure(await this.test(spec, c.props, c.w, c.rtl, patch, prop), {})) n++;
      return n;
    };
    const restyles = async (patch: Patch) => {
      for (const [k, c] of plain.entries()) {
        const v = await this.test(spec, c.props, c.w, false, patch, prop);
        if (this.signature() !== before[k] || this.failure(v, {})) return true;
      }
      return false;
    };
    type Scored = { patch: Patch; hits: number; restyles: boolean };
    const best = (list: Scored[]) => list.sort((a, b) => b.hits - a.hits || Number(a.restyles) - Number(b.restyles) || a.patch.length - b.patch.length)[0];
    const rate = async (patches: Patch[]): Promise<Scored[]> => {
      const scored: Scored[] = [];
      for (const patch of patches) { const hits = await score(patch); if (hits) scored.push({ patch, hits, restyles: false }); }
      const top = Math.max(0, ...scored.map((s) => s.hits));
      const tied = scored.filter((s) => s.hits === top).sort((a, b) => a.patch.length - b.patch.length).slice(0, 24);
      for (const s of tied) s.restyles = await restyles(s.patch);
      return tied;
    };
    // Grow the patch one change at a time, until nothing is left to fix or nothing helps.
    let level: Patch[] = singles, winner: Scored | undefined;
    for (let size = 1; size <= 4; size++) {
      const rated = await rate(level);
      const top = best(rated);
      if (top && (!winner || top.hits > winner.hits || (top.hits === winner.hits && winner.restyles && !top.restyles))) winner = top;
      if (winner?.hits === sample.length && !winner.restyles) break;
      if (size === 1) {
        // Two changes often only work as a pair, so try every pair once.
        level = singles.flatMap((a, x) => singles.slice(x + 1).map((b) => [...a, ...b]));
        if (level.length * sample.length > 6000) level = level.filter((p) => p.every((c) => c.up < 3));
      } else {
        const seeds = rated.sort((a, b) => Number(a.restyles) - Number(b.restyles)).slice(0, 3);
        level = seeds.flatMap((s) => singles.map((x) => [...s.patch, ...x]));
      }
      if (!level.length) break;
    }
    if (!winner) return null;
    // Drop changes that turn out not to matter.
    for (let k = winner.patch.length - 1; k >= 0 && winner.patch.length > 1; k--) {
      const less: Patch = winner.patch.filter((_, j) => j !== k);
      if ((await score(less)) >= winner.hits && (winner.restyles || !(await restyles(less)))) winner = { ...winner, patch: less };
    }
    // The sample chose it. The full scan, run by the caller, decides what it is worth.
    await this.test(spec, sample[0].props, sample[0].w, sample[0].rtl, winner.patch, prop);
    const merged: Patch = [];
    for (const p of winner.patch) {
      const same = merged.find((m) => m.up === p.up);
      if (same) Object.assign(same.css, p.css); else merged.push({ ...p, css: { ...p.css } });
    }
    return { patch: merged, restyles: winner.restyles, resolved: winner.hits, cases: sample.length, before: Math.min(...cells.flat().map((c) => c.cap)), after: -1 };
  }

  /** Results only compare across machines that set text to the same size. */
  fingerprint() {
    const s = document.createElement('span');
    s.style.cssText = 'position:absolute;white-space:nowrap;font-size:100px';
    document.body.append(s);
    const out = ['sans-serif', 'serif', 'monospace', 'system-ui', 'Arial', 'Helvetica'].map((f) => {
      s.style.fontFamily = f; s.textContent = 'Hamburgefonstiv 0123 日本語 مراجعة';
      return Math.round(s.getBoundingClientRect().width);
    }).join('-');
    s.remove();
    return out;
  }
}

function Case({ spec, props }: { spec: Spec; props: Props }) { return <>{spec.render(props as never)}</>; }
