/** Invariants beyond text length: each state, under each condition, and after clicking. Runs inside the page. */
import type { Engine } from './engine.tsx';
import type { Domain, Spec, TextDomain } from './index.ts';
import type { ConditionId, RuleId } from './rules.ts';
import { controls, describe } from './checks.ts';
import { recolor } from './color.ts';

type Props = Record<string, unknown>;
export type Fault = {
  rule: RuleId; el: string; detail: string; condition: ConditionId;
  /** The case to replay, and where to look in it. */
  w: number; props: Props; at: string | null; steps?: string[]; path?: number[];
  /** Broke in `hits` of `cases`, and what those cases share. */
  hits: number; cases: number; when: string; hint?: string;
};
export type Sweep = { faults: Fault[]; cases: Partial<Record<RuleId, number>>; skipped?: string };
export type Found = { rule: RuleId; el: string; detail: string; node?: Element | null; key?: string; hint?: string };

const LAYOUT: RuleId[] = ['clipped', 'spilled', 'escaped', 'collided', 'crushed', 'unreachable', 'threw', 'leaked', 'custom'];
const STATES = /^(is)?(disabled|loading|selected|active|checked|pressed|busy|current|pending)$/i;

/** A selector that finds this element again in a fresh render. */
function pathTo(node: Element | null | undefined, stage: Element): string | null {
  const out: number[] = [];
  let e: Element | null = node ?? null;
  for (; e && e !== stage; e = e.parentElement) out.unshift([...(e.parentElement?.children ?? [])].indexOf(e) + 1);
  return e && out.length ? out.map((n) => `:nth-child(${n})`).join(' > ') : null;
}

/** Say what the broken cases have in common: “size is sm”. */
export function explain(spec: Spec, all: { props: Props; w: number }[], bad: Set<number>): string {
  if (bad.size === all.length) return 'always';
  const parts: string[] = [];
  const axes: [string, (c: { props: Props; w: number }) => unknown][] = Object.entries<Domain>(spec.props)
    .filter(([, d]) => d.kind !== 'text').map(([k]) => [k, (c) => c.props[k]]);
  for (const [k, get] of [...axes, ['width', (c: { w: number }) => c.w] as const]) {
    const values = [...new Set(all.map(get))], hit = [...new Set([...bad].map((i) => get(all[i])))];
    const order = [...values].sort((a, b) => Number(a) - Number(b)), at = hit.map((h) => order.indexOf(h)).sort((a, b) => a - b);
    if (k === 'width' && hit.length > 1 && hit.length < values.length && at.at(-1)! - at[0] === at.length - 1) parts.push(`at ${order[at[0]]} to ${order[at.at(-1)!]}px`);
    else if (hit.length < values.length && hit.length <= 4) parts.push(k === 'width' ? `at ${hit.join(', ')}px` : `${k} is ${hit.map(String).join(' or ')}`);
  }
  return parts.length ? 'when ' + parts.join(' and ').replace(/ and at /, ', at ').replace(/^at /, 'the component is ') : 'in some cases';
}

class Tally {
  cases: Partial<Record<RuleId, number>> = {};
  private runs: { props: Props; w: number }[] = [];
  private byRule = new Map<string, { first: Fault; at: Set<number>; rule: RuleId }>();
  private sets = new Map<RuleId, Set<number>>();
  constructor(private spec: Spec, private condition: ConditionId, private stage: () => HTMLElement) {}
  record(props: Props, w: number, tried: readonly RuleId[], found: Found[], extra: Partial<Fault> = {}) {
    const i = this.runs.push({ props, w }) - 1;
    for (const r of tried) {
      if (this.spec.allow?.includes(r)) continue;
      this.cases[r] = (this.cases[r] ?? 0) + 1;
      if (!this.sets.has(r)) this.sets.set(r, new Set());
      this.sets.get(r)!.add(i);
    }
    for (const f of found) {
      if (this.spec.allow?.includes(f.rule)) continue;
      const key = `${f.rule}|${f.key ?? f.el}`;
      const g = this.byRule.get(key);
      if (g) g.at.add(i);
      else this.byRule.set(key, { rule: f.rule, at: new Set([i]), first: {
        rule: f.rule, el: f.el, detail: f.detail, hint: f.hint, condition: this.condition, w, props, at: pathTo(f.node, this.stage()), hits: 0, cases: 0, when: '', ...extra } });
    }
  }
  done(): Sweep {
    return { cases: this.cases, faults: [...this.byRule.values()].map((g) => {
      const idx = [...(this.sets.get(g.rule) ?? g.at)], all = idx.map((i) => this.runs[i]);
      const bad = new Set([...g.at].map((i) => idx.indexOf(i)).filter((i) => i >= 0));
      return { ...g.first, hits: bad.size, cases: all.length, when: explain(this.spec, all, bad) };
    }) };
  }
}

const nodeAt = (e: Engine, r: [number, number, number, number]) => {
  // Find the element again from the reported rectangle, to outline it in the report.
  let best: Element | null = null;
  for (const n of e.stage.querySelectorAll('*')) { const b = n.getBoundingClientRect(); if (b.left <= r[0] + 2 && b.top <= r[1] + 2 && b.height && Math.abs(b.top - r[1]) < 12 && Math.abs(b.left - r[0]) < 12) best = n; }
  return best;
};
const layoutFaults = async (e: Engine, spec: Spec, props: Props, w: number, rtl: boolean): Promise<Found[]> => {
  if (!e.failure(await e.test(spec, props, w, rtl), props)) return [];
  return (await e.settled(spec, props, w, rtl)).filter((v) => v.kind !== 'truncated').map((v) => ({ rule: v.kind as RuleId, el: v.el, detail: v.detail, node: nodeAt(e, v.rect) }));
};
const single = (e: Engine, spec: Spec) => e.variants(spec).list;
const short = (spec: Spec, base: Props): Props => ({ ...base, ...Object.fromEntries(e2(spec).map(([k, d]) => [k, d.profiles[0].make(Math.max(d.min, 2))])) });
const e2 = (spec: Spec) => Object.entries<Domain>(spec.props).filter((x): x is [string, TextDomain] => x[1].kind === 'text');

// ---- Accessibility, by axe-core ----
declare const axe: { run: (el: Element, o: object) => Promise<{ violations: any[]; passes: any[] }> };
const AXE_GROUP = (id: string): RuleId => id === 'color-contrast' ? 'contrast' : id === 'target-size' ? 'target'
  : /-name$|-alt$|^label$|^image-alt$|^form-field/.test(id) ? 'named' : 'aria';
export async function access(stage: HTMLElement, only?: string[]): Promise<Found[]> {
  const r = await axe.run(stage, { resultTypes: ['violations'], runOnly: only ? { type: 'rule', values: only } : { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] },
    rules: only ? {} : { 'document-title': { enabled: false }, 'html-has-lang': { enabled: false }, bypass: { enabled: false }, 'meta-viewport': { enabled: false } } });
  return r.violations.flatMap((v) => v.nodes.map((n: any): Found => {
    const node = document.querySelector(n.target[0]), rule = AXE_GROUP(v.id);
    const d = n.any.find((c: any) => c.id === 'color-contrast')?.data;
    const size = n.any.find((c: any) => c.id === 'target-size')?.data;
    const el = node ? describe(node) : String(n.target[0]);
    if (d?.contrastRatio) {
      const need = parseFloat(d.expectedContrastRatio);
      return { rule, node, el, key: `${el}|${d.fgColor}|${d.bgColor}`, detail: `${d.fgColor} on ${d.bgColor} is ${d.contrastRatio}:1, and needs ${need}:1`, hint: recolor(d.fgColor, d.bgColor, need) };
    }
    return { rule, node, el, key: `${v.id}|${el}`, detail: size?.width ? `${Math.round(size.width)}×${Math.round(size.height)}px, with too little space around it` : v.help };
  }));
}
// ---- Focus ----
const LOOK = ['outline-style', 'outline-width', 'outline-color', 'box-shadow', 'border-color', 'border-width', 'background-color', 'background-image', 'color', 'text-decoration-line', 'transform', 'opacity', 'filter', 'visibility', 'content'];
const look = (root: Element) => [...root.querySelectorAll('*')].map((e) => [null, '::before', '::after'].map((p) => { const s = getComputedStyle(e, p); return LOOK.map((k) => (k === 'outline-color' || k === 'outline-width') && s.outlineStyle === 'none' ? '' : s.getPropertyValue(k)).join(); }).join('|')).join('\n');
/** In normal flow. A floating label or a ripple is positioned, so it can move without pushing anything. */
const inFlow = (e: Element, stage: Element) => { for (let p: Element | null = e; p && p !== stage; p = p.parentElement) if (/absolute|fixed/.test(getComputedStyle(p).position)) return false; return true; };
const boxes = (els: Element[]) => els.map((e) => { const r = e.getBoundingClientRect(); return [r.x, r.y, r.width, r.height].map(Math.round).join(); }).join(';');
const frames = async (n = 2) => { for (let k = 0; k < n; k++) await new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0))); };

async function focusing(stage: HTMLElement): Promise<Found[]> {
  const out: Found[] = [];
  window.focus();
  for (const c of controls(stage).slice(0, 12)) {
    if (c.tabIndex < 0 || !c.isConnected) continue;
    (document.activeElement as HTMLElement | null)?.blur?.();
    await frames(1);
    const els = [...stage.querySelectorAll('*')].filter((e) => inFlow(e, stage)), was = look(stage), where = boxes(els);
    c.focus();
    await frames(1);
    if (document.activeElement !== c || !c.matches(':focus-visible')) continue;
    if (look(stage) === was) out.push({ rule: 'focus', el: describe(c), node: c, detail: c.matches('textarea,input:not([type=checkbox],[type=radio],[type=button],[type=submit],[type=range])') ? 'only the text cursor shows that this has focus' : 'looks the same with and without keyboard focus' });
    const during = boxes(els);
    c.blur();
    await frames(1);
    // It must move back on blur too. Otherwise the component was still settling, and focus had nothing to do with it.
    if (els.every((e) => e.isConnected) && during !== where && boxes(els) === where) out.push({ rule: 'shifted', el: describe(c), node: c, detail: 'the layout moves when this gets focus' });
  }
  return out;
}

/** Handlers that React attached to something a keyboard cannot reach. */
export async function mouseOnly(stage: HTMLElement, mayClick = true): Promise<Found[]> {
  const out: Found[] = [];
  for (const e of stage.querySelectorAll<HTMLElement>('*')) {
    const key = Object.keys(e).find((k) => k.startsWith('__reactProps$')), props = key && (e as any)[key];
    if (!props?.onClick || e.tabIndex >= 0 || e.tagName === 'LABEL' || e.closest('[aria-hidden=true],[aria-disabled=true],:disabled')) continue;
    // A wrapper around a real control usually just widens its hit area.
    if (e.parentElement?.closest('button,a[href],label,[tabindex],summary') || e.querySelector('button,a[href],input,select,textarea,[tabindex]')) continue;
    if (e.matches('[role=option],[role=menuitem],[role=tab],[role=treeitem],[role=gridcell]')) continue; // roving focus
    if (e.parentElement?.querySelector('[role=tablist]')) continue; // scroll arrows: arrow keys do the same
    // Libraries often attach a handler that does nothing. Believe the cursor, or else an actual change.
    if (getComputedStyle(e).cursor !== 'pointer') {
      if (!mayClick) continue;
      const was = stage.innerHTML;
      e.click();
      await frames();
      if (stage.innerHTML === was) continue;
    }
    out.push({ rule: 'keyboard', el: describe(e), node: e, detail: 'reacts to a click, but cannot be focused' });
  }
  return out;
}

const facts = (e: Engine) => {
  const states = [...e.stage.querySelectorAll<HTMLInputElement>('*')].map((n) => ['aria-checked', 'aria-selected', 'aria-pressed', 'aria-expanded', 'aria-current', 'aria-valuenow'].map((a) => n.getAttribute(a) ?? '').join() + (n.value ?? '') + (n.checked ?? '') + (n.disabled ?? '')).join('|');
  return { text: e.stage.textContent ?? '', states, boxes: e.signature() };
};
const differs = (a: ReturnType<typeof facts>, b: ReturnType<typeof facts>) => a.text !== b.text ? 'text' : a.states !== b.states ? 'state' : a.boxes !== b.boxes ? 'layout' : null;

export class Sweeper {
  constructor(private e: Engine) {}
  private get stage() { return () => this.e.stage; }

  /** No free text: every combination can simply be rendered. */
  async exhaust(i: number): Promise<Sweep> {
    const { e } = this, spec = e.specs[i], t = new Tally(spec, 'default', this.stage);
    let combos: Props[] = [{}];
    for (const [k, d] of Object.entries<Domain>(spec.props)) {
      const vs: unknown[] = d.kind === 'enum' ? [...d.values] : d.kind === 'int' ? Array.from({ length: d.max - d.min + 1 }, (_, j) => d.min + j) : [];
      combos = combos.flatMap((p) => vs.map((v) => ({ ...p, [k]: v })));
      if (combos.length > 20000) throw new Error(`${spec.name}: over 20,000 combinations. Narrow the int ranges.`);
    }
    for (const w of e.widths(spec)) for (const p of combos) t.record(p, w, LAYOUT.filter((r) => r !== 'custom' || spec.invariants), await layoutFaults(e, spec, p, w, false));
    return t.done();
  }

  /** Every state as designed: accessibility, focus, and whether the component behaves as a function of its props. */
  async states(i: number): Promise<Sweep> {
    const { e } = this, spec = e.specs[i], base = e.baseline(spec), list = single(e, spec), t = new Tally(spec, 'default', this.stage);
    const each = e.each(spec), max = each.at(-1)!;
    // Once in each layout: a menu button may exist in only one of them.
    for (const v of list) for (const w of each) {
      const props = { ...base, ...v };
      await e.settled(spec, props, w);
      const found = await access(e.stage);
      const tried: RuleId[] = ['contrast', 'named', 'aria', 'target', 'keyboard'];
      if (w === max || each.length > 2) {
        found.push(...await focusing(e.stage));
        if (controls(e.stage).some((c) => c.tabIndex >= 0)) tried.push('focus', 'shifted');
      }
      // Last, as it may click.
      found.push(...await mouseOnly(e.stage));
      t.record(props, w, tried, found);
    }
    for (const v of list) {
      const props = { ...short(spec, base), ...v };
      await e.settled(spec, props, max);
      t.record(props, max, ['target'], await access(e.stage, ['target-size']));
    }

    // The same props twice, then the same props reached by an update.
    const fresh = async (p: Props) => { await e.settled(spec, p, max); return facts(e); };
    const longer = { ...base, ...Object.fromEntries(e2(spec).map(([k, d]) => [k, d.profiles[0].make(Math.min(d.max, 12))])) };
    const a = await fresh(base);
    const wobble = differs(a, await fresh(base));
    t.record(base, max, ['unstable'], wobble ? [{ rule: 'unstable', el: '', detail: `two renders with the same props differ in ${wobble}` }] : []);
    if (!wobble) for (const [k, d] of Object.entries<Domain>(spec.props)) {
      if (/^(default|initial)/.test(k)) continue; // read once by convention
      const values = d.kind === 'enum' ? d.values.slice(1, 6) : d.kind === 'int' ? [d.max] : [longer[k as keyof typeof longer]];
      for (const value of values) {
        const to = { ...base, [k]: value }, want = await fresh(to);
        e.render(spec, base, max); await frames();
        e.render(spec, to, max, false, true); await frames(3);
        const off = differs(want, facts(e));
        t.record(to, max, ['stale'], off ? [{ rule: 'stale', el: k, detail: `after changing ${k}, the ${off} is not what a fresh component shows` }] : []);
      }
    }

    // Each text prop should be shown, or read out, somewhere.
    for (const [k, d] of e2(spec)) {
      const value = d.profiles[0].make(Math.min(d.max, 9)).toLowerCase();
      let shown = false;
      for (const v of list) {
        await e.settled(spec, { ...base, ...v, [k]: d.profiles[0].make(Math.min(d.max, 9)) }, max);
        const all = [e.stage, ...e.portals()].map((s) => s.outerHTML + s.textContent + [...s.querySelectorAll<HTMLInputElement>('input,textarea')].map((x) => x.value).join()).join().toLowerCase();
        if (all.includes(value)) { shown = true; break; }
      }
      t.record(base, max, ['missing'], shown ? [] : [{ rule: 'missing', el: k, detail: `${k} is never shown, in any state` }]);
    }

    // States should not resize the component.
    const steady = spec.steady ?? Object.entries<Domain>(spec.props).filter(([k, d]) => d.kind === 'enum' && d.values.length === 2 && d.values.includes(false) && d.values.includes(true) && STATES.test(k)).map(([k]) => k);
    for (const k of steady) for (const v of list.filter((x) => !x[k])) {
      const size = async (on: boolean) => { await e.settled(spec, { ...base, ...v, [k]: on }, max); const r = (e.stage.firstElementChild ?? e.stage).getBoundingClientRect(); return [r.width, r.height].map(Math.round); };
      const off = await size(false), on = await size(true);
      const bad = Math.abs(off[0] - on[0]) > 1 || Math.abs(off[1] - on[1]) > 1;
      t.record({ ...base, ...v, [k]: true }, max, ['resized'], bad ? [{ rule: 'resized', el: k, node: e.stage.firstElementChild, detail: `${k} changes the size from ${off.join('×')} to ${on.join('×')}px` }] : []);
    }

    // Mount and unmount: whatever keeps growing was not cleaned up.
    t.record(base, max, ['leaks'], await this.leaks(spec, base, max));
    return t.done();
  }

  private async leaks(spec: Spec, base: Props, w: number): Promise<Found[]> {
    const live = new Map<string, number>(), bump = (k: string, n: number) => live.set(k, (live.get(k) ?? 0) + n);
    const undo: (() => void)[] = [];
    for (const [name, target] of [['window', window], ['document', document], ['body', document.body]] as const) {
      const known = new Map<string, Set<unknown>>();
      const set = (k: string) => { if (!known.has(k)) known.set(k, new Set()); return known.get(k)!; };
      const add = target.addEventListener, rem = target.removeEventListener;
      const cap = (o: unknown) => String(typeof o === 'object' && o ? !!(o as any).capture : !!o);
      target.addEventListener = function (this: any, k: string, f: any, o: any) {
        const s = set(k + cap(o)), signal = o?.signal as AbortSignal | undefined;
        if (f && !o?.once && !s.has(f)) { s.add(f); bump(`a ${k} listener on ${name}`, 1); signal?.addEventListener('abort', () => { if (s.delete(f)) bump(`a ${k} listener on ${name}`, -1); }); }
        return add.call(target, k, f, o);
      } as any;
      target.removeEventListener = function (this: any, k: string, f: any, o: any) { if (set(k + cap(o)).delete(f)) bump(`a ${k} listener on ${name}`, -1); return rem.call(target, k, f, o); } as any;
      undo.push(() => { delete (target as any).addEventListener; delete (target as any).removeEventListener; });
    }
    const every = window.setInterval, stop = window.clearInterval, ids = new Set<number>();
    (window as any).setInterval = (...a: any[]) => { const id = (every as any).apply(window, a); ids.add(id); bump('an interval', 1); return id; };
    (window as any).clearInterval = (id: number) => { if (ids.delete(id)) bump('an interval', -1); stop.call(window, id); };
    undo.push(() => { window.setInterval = every; window.clearInterval = stop; ids.forEach((id) => stop.call(window, id)); });
    try {
      // Libraries may set something up once. Only steady growth is a leak.
      const seen: Map<string, number>[] = [];
      for (let k = 0; k < 4; k++) { this.e.unmount(spec); this.e.render(spec, base, w); await frames(); this.e.unmount(spec); await frames(); seen.push(new Map(live)); }
      const grew = [...live.keys()].filter((k) => [1, 2, 3].every((n) => (seen[n].get(k) ?? 0) > (seen[n - 1].get(k) ?? 0)));
      return grew.map((k) => ({ rule: 'leaks' as const, el: k, detail: `leaves ${k} behind each time it unmounts` }));
    } finally { undo.forEach((f) => f()); this.e.render(spec, base, w); }
  }

  /** The layout again, under a setting the user controls. Faults that are there anyway are not repeated. */
  async condition(i: number, id: 'spacing' | 'large' | 'rtl' | 'dark'): Promise<Sweep> {
    const { e } = this, spec = e.specs[i], base = e.baseline(spec), t = new Tally(spec, id, this.stage), rtl = id === 'rtl';
    const style = document.createElement('style');
    style.textContent = id === 'large' ? 'html{font-size:200%!important}'
      : id === 'spacing' ? '[data-stage] *{line-height:1.5!important;letter-spacing:.12em!important;word-spacing:.16em!important}' : '';
    try {
      if (id === 'dark') {
        // The caller has switched the browser to dark. Does this component react at all?
        e.render(spec, base, spec.widths.max);
        const dark = look(e.stage);
        if (dark === (window as any).__light?.[i]) return { faults: [], cases: {}, skipped: 'has no dark mode of its own' };
        for (const v of single(e, spec)) for (const w of e.each(spec)) { const p = { ...base, ...v }; await e.settled(spec, p, w); t.record(p, w, ['contrast'], await access(e.stage, ['color-contrast'])); }
        return t.done();
      }
      const ws = id === 'large' ? [e.widths(spec).at(-1)!] : e.widths(spec);
      for (const v of single(e, spec)) for (const w of ws) {
        const props = { ...base, ...v };
        const already = new Set((await layoutFaults(e, spec, props, w, false)).map((f) => f.rule + f.el));
        document.head.append(style);
        const found = (await layoutFaults(e, spec, props, w, rtl)).filter((f) => !already.has(f.rule + f.el));
        t.record(props, w, LAYOUT.filter((r) => r !== 'custom' || spec.invariants), found);
        style.remove();
      }
      return t.done();
    } finally { style.remove(); }
  }
  /** Remember the light colours, to tell later whether dark mode changes anything. */
  light() { (window as any).__light = this.e.specs.map((s) => { this.e.render(s, this.e.baseline(s), s.widths.max); return look(this.e.stage); }); }

  /** Click around. Each step is a control that was usable at that moment. */
  async explore(i: number, seed: number): Promise<Sweep> {
    const { e } = this, spec = e.specs[i], base = e.baseline(spec), t = new Tally(spec, 'clicks', this.stage);
    const usable = () => [e.stage, ...e.portals()].flatMap(controls);
    const name = (c: HTMLElement) => (c.getAttribute('aria-label') || c.textContent || (c as HTMLInputElement).name || describe(c)).trim().slice(0, 30) || describe(c);
    const walk = async (path: number[], w: number) => {
      e.render(spec, base, w); await frames();
      const steps: string[] = [];
      for (const n of path) {
        const c = usable()[n];
        if (!c) return null;
        steps.push(name(c));
        c.focus(); c.click();
        await frames();
      }
      return { steps, faults: (e.faults(spec, base)).filter((v) => v.kind !== 'truncated'), html: e.stage.innerHTML.replace(/\b(id|for|aria-\w+by|aria-controls)="[^"]*"/g, '') + e.portals().length, n: usable().length };
    };
    let rnd = seed >>> 0 || 1;
    const next = (n: number) => ((rnd = (Math.imul(rnd, 1664525) + 1013904223) >>> 0) >>> 8) % n;
    for (const w of e.each(spec)) {
      const start = await walk([], w);
      if (!start?.n) break;
      const already = new Set(start.faults.map((f) => f.kind + f.el));
      const seen = new Set([start.html]);
      // First every single click, then random walks that extend what was tried before.
      const live: { path: number[]; n: number }[] = [];
      const visit = async (path: number[]) => {
        const r = await walk(path, w);
        if (!r) return;
        // A click can change state without changing the page, so an unchanged page is only a less likely start.
        const entry = { path, n: r.n };
        live.push(entry);
        if (!seen.has(r.html)) { seen.add(r.html); live.push(entry, entry); }
        let bad = r.faults.filter((f) => !already.has(f.kind + f.el)), least = path, steps = r.steps;
        if (bad.length) for (let k = 0; k < least.length && least.length > 1; k++) {
          const less = least.filter((_, j) => j !== k), q = await walk(less, w);
          const same = q?.faults.filter((f) => bad.some((b) => b.kind === f.kind && b.el === f.el)) ?? [];
          if (same.length) { bad = same; least = less; steps = q!.steps; k = -1; }
        }
        if (bad.length) await walk(least, w);
        t.record(base, w, LAYOUT.filter((x) => x !== 'custom' || spec.invariants), bad.map((f) => ({ rule: f.kind as RuleId, el: f.el, detail: f.detail, node: nodeAt(e, f.rect) })), { steps, path: least });
      };
      for (let k = 0; k < Math.min(start.n, 12); k++) await visit([k]);
      for (let k = 0; k < 30 && live.length; k++) {
        const from = live[next(live.length)];
        if (from.path.length < 4 && from.n) await visit([...from.path, next(from.n)]);
      }
    }
    const r = t.done();
    return { ...r, faults: r.faults.map((f) => ({ ...f, when: `after clicking ${f.steps!.map((s) => `“${s}”`).join(', then ')}` })), ...(Object.keys(r.cases).length ? {} : { skipped: 'has no controls' }) };
  }
}
