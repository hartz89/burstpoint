/**
 * How much longer can this text get? Answered on the live page: change the text, read the layout, change it back.
 * It all happens in one go, before the browser paints, so nothing is seen to move and the app is not told.
 */
import { check, describe, toBox, type Violation } from '../checks.ts';
import { originOf, type Origin } from './origin.ts';

export type Room = {
  origin: Origin; node: Text; text: string; count: number;
  /** Longest length that held, and the length it should be able to take. */
  holds: number; wants: number;
  fault: { kind: string; el: string; detail: string } | null;
  /** Shortened on purpose from this length. */
  ellipsisFrom: number | null;
};
export type Fix = { label: string; css: { el: Element; name: string; css: Record<string, string> }[]; text: string; tailwind: string | null };

const NUMBER = /^[^\p{L}]*\d[\d.,\s%:/-]*[^\p{L}]*$/u;
const letters = (s: string) => /[\p{L}\d]/u.test(s);

/** Lengthen a text in keeping with what it is. Real words repeat, numbers gain digits, and ids stay in one piece. */
export function grow(text: string, n: number): string {
  if (n <= text.length) return text;
  const extra = n - text.length;
  if (NUMBER.test(text)) {
    const at = text.search(/\d/), whole = /^\d[\d,]*/.exec(text.slice(at))![0], commas = /,/.test(whole) || extra > 2;
    let digits = whole.replace(/,/g, '');
    for (let k = 0; k < 40; k++) {
      const shown = commas ? digits.replace(/\B(?=(\d{3})+$)/g, ',') : digits;
      if (shown.length >= whole.length + extra) return text.slice(0, at) + shown + text.slice(at + whole.length);
      digits = '8' + digits;
    }
  }
  if (!/\s/.test(text) && /[\d@._/-]/.test(text)) {
    // An id, address or file name: lengthen it before the last separator, so that it still looks like one.
    const cut = Math.max(text.lastIndexOf('@'), 0) || Math.max(1, text.search(/\.[a-z]+$/i));
    const seed = text.slice(0, cut).replace(/[^\p{L}\d]/gu, '') || 'x';
    return text.slice(0, cut) + seed.repeat(Math.ceil(extra / seed.length)).slice(0, extra) + text.slice(cut);
  }
  const more = (' ' + text).repeat(Math.ceil(extra / (text.length + 1)) + 1).slice(0, extra);
  return more.endsWith(' ') ? text + more.slice(0, -1) + (/\p{Ll}/u.exec(text)?.[0] ?? 'a') : text + more;
}

/** Data: twice its length, or 40 characters. Copy: what translation adds, by the averages that W3C publishes. */
export function wanted(text: string, kind: Origin['kind']): number {
  const n = text.length;
  if (NUMBER.test(text)) return n + 4;
  if (kind === 'data') return Math.max(n * 2, 40);
  // https://www.w3.org/International/articles/article-text-size, taking the low end of each range
  const rate = n <= 10 ? 2 : n <= 20 ? 1.8 : n <= 30 ? 1.6 : n <= 50 ? 1.4 : n <= 70 ? 1.5 : 1.3;
  return Math.ceil(n * rate);
}

export function texts(root: Element = document.body): Text[] {
  const out: Text[] = [], w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT), range = document.createRange();
  for (let t = w.nextNode() as Text | null; t; t = w.nextNode() as Text | null) {
    const p = t.parentElement;
    if (!p || !letters(t.data) || p.closest('[data-burstpoint],[data-burstpoint-ignore],script,style,noscript,textarea,select,option,pre,code,[contenteditable=true],[aria-hidden=true]')) continue;
    range.selectNodeContents(t);
    const r = range.getBoundingClientRect();
    if (r.width < 2 || r.height < 2 || r.right <= 0 || r.left >= document.documentElement.clientWidth) continue;
    const s = getComputedStyle(p);
    if (s.visibility !== 'visible' || s.opacity === '0') continue;
    out.push(t);
  }
  return out;
}

const page = () => { const r = toBox(document.documentElement.getBoundingClientRect()); return { ...r, l: 0, r: document.documentElement.clientWidth }; };
/** The part of the page that this text could disturb. */
function scopeOf(node: Text): HTMLElement {
  let e = node.parentElement!;
  for (let k = 0; k < 8 && e.parentElement && e.parentElement !== document.documentElement; k++) {
    if (k > 1 && e.parentElement.querySelectorAll('*').length > 140) break;
    e = e.parentElement;
  }
  return e;
}
const keyOf = (v: Violation, node: Text) => `${v.kind}|${v.el}|${v.node === node ? '' : v.text}`;
const HARD = (v: Violation) => v.kind !== 'truncated';

/** Set the text, look, and put it back. */
function peek(node: Text, value: string, scope: HTMLElement): Violation[] {
  const was = node.data;
  node.data = was.replace(was.trim(), () => value);
  try {
    const v = check(scope, page());
    if (document.documentElement.scrollWidth > sideways + 1 && !v.some((x) => x.kind === 'escaped')) v.push({ kind: 'escaped', el: describe(node.parentElement!), node, text: value, by: 0, detail: 'the page scrolls sideways', rect: [0, 0, 0, 0] });
    return v;
  } finally { node.data = was; }
}
let sideways = 0;

export function measure(node: Text, origin = originOf(node)): Room {
  const text = node.data.trim(), scope = scopeOf(node), wants = wanted(text, origin.kind);
  sideways = Math.max(document.documentElement.clientWidth, document.documentElement.scrollWidth);
  const now = peek(node, text, scope), known = new Set(now.map((v) => keyOf(v, node)));
  const room: Room = { origin, node, text, count: 1, holds: wants, wants, fault: null, ellipsisFrom: now.some((v) => v.kind === 'truncated' && v.node === node) ? text.length : null };
  const mine = now.find((v) => HARD(v) && v.node === node);
  if (mine) return { ...room, holds: text.length - 1, fault: { kind: mine.kind, el: mine.el, detail: mine.detail } };
  const at = (n: number) => {
    const v = peek(node, grow(text, n), scope);
    if (v.some((x) => x.kind === 'truncated' && x.node === node)) room.ellipsisFrom = Math.min(room.ellipsisFrom ?? n, n);
    return v.find((x) => HARD(x) && !known.has(keyOf(x, node)));
  };
  // Wrapping can hide a fault at one length and not at another, so sample the range before closing in.
  let lo = text.length, hi = 0, bad: Violation | undefined;
  for (const q of [0.12, 0.25, 0.4, 0.55, 0.7, 0.85, 1]) {
    const n = Math.max(lo + 1, Math.round(text.length + (wants - text.length) * q));
    if (n > wants) continue;
    if ((bad = at(n))) { hi = n; break; }
    lo = n;
  }
  if (!bad) return room;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1, v = at(mid);
    if (v) { hi = mid; bad = v; } else lo = mid;
  }
  return { ...room, holds: lo, fault: { kind: bad.kind, el: bad.el, detail: bad.detail } };
}

/** Group texts that come from the same place, and measure the longest few of each. */
export function groups(root?: Element): { origin: Origin; nodes: Text[] }[] {
  const by = new Map<string, { origin: Origin; nodes: Text[] }>();
  for (const n of texts(root)) {
    const origin = originOf(n), g = by.get(origin.id);
    if (g) g.nodes.push(n); else by.set(origin.id, { origin, nodes: [n] });
  }
  return [...by.values()];
}
export const measureGroup = (g: { origin: Origin; nodes: Text[] }): Room | null => {
  const alive = g.nodes.filter((n) => n.isConnected && n.data.trim()).sort((a, b) => b.data.length - a.data.length).slice(0, 3);
  const rooms = alive.map((n) => measure(n, g.origin));
  if (!rooms.length) return null;
  const worst = rooms.reduce((a, b) => (Number(!!b.fault) - Number(!!a.fault) || (a.holds - a.text.length) - (b.holds - b.text.length)) > 0 ? b : a);
  return { ...worst, count: g.nodes.length };
};
export const spare = (r: Room) => r.holds - r.text.length;

// ---- Fixes ----
const WRAP: Record<string, string>[] = [{ 'overflow-wrap': 'anywhere' }, { 'min-width': '0' }, { 'white-space': 'normal' }, { 'flex-wrap': 'wrap' }, { height: 'auto', 'min-height': '$h' }, { 'max-width': '100%' }, { 'flex-shrink': '1' }];
const CUT = { overflow: 'hidden', 'text-overflow': 'ellipsis', 'white-space': 'nowrap', 'min-width': '0', 'max-width': '100%' };
const TW: Record<string, string> = { 'overflow-wrap:anywhere': 'wrap-anywhere', 'min-width:0': 'min-w-0', 'white-space:normal': 'whitespace-normal', 'flex-wrap:wrap': 'flex-wrap', 'height:auto': 'h-auto', 'max-width:100%': 'max-w-full', 'flex-shrink:1': 'shrink' };
/** Where everything can be seen to be: each text, and each element except those that the fix itself is on. */
const signature = (scope: Element, skip: Element[] = []) => {
  const out: string[] = [], put = (r: DOMRect) => out.push([r.x, r.y, r.width, r.height].map(Math.round).join()), range = document.createRange();
  for (const e of [scope, ...scope.querySelectorAll('*')]) {
    if (!skip.includes(e)) put(e.getBoundingClientRect()); else out.push('');
    for (const n of e.childNodes) if (n.nodeType === 3 && n.nodeValue!.trim()) { range.selectNodeContents(n); put(range.getBoundingClientRect()); }
  }
  return out;
};
const same = (a: string[], b: string[]) => a.length === b.length && a.every((x, i) => x === b[i] || !x || !b[i]);

/** Reading the attribute first matters: Chromium otherwise leaves an empty style="" behind. */
const restore = (el: Element, was: string | null) => { el.getAttribute('style'); if (was === null) el.removeAttribute('style'); else el.setAttribute('style', was); };
type Change = { el: HTMLElement; css: Record<string, string> };
function dressed<T>(changes: Change[], f: () => T): T {
  const undo = changes.map(({ el }) => [el, el.getAttribute('style')] as const);
  for (const { el, css } of changes) for (const [k, v] of Object.entries(css)) el.style.setProperty(k, v === '$h' ? undefined! : v, 'important');
  try { return f(); } finally { for (const [el, was] of undo.reverse()) restore(el, was); }
}
/** Try CSS on the real elements. Offer only what clears the fault at every length, and leaves the page as it is now. */
export function fixes(room: Room): Fix[] {
  const { node, text, wants } = room, scope = scopeOf(node), chain: HTMLElement[] = [];
  for (let e: HTMLElement | null = node.parentElement; e && chain.length < 5; e = e.parentElement) { chain.push(e); if (e === scope) break; }
  const before = signature(scope), lengths = [...new Set([0, 0.2, 0.4, 0.6, 0.8, 1].map((q) => Math.round(room.holds + 1 + (wants - room.holds - 1) * q)))].filter((n) => n >= text.length).reverse();
  const known = new Set(peek(node, text, scope).filter((v) => v.node !== node).map((v) => keyOf(v, node)));
  const works = (c: Change[]) => dressed(c, () => (room.holds < text.length || same(signature(scope, c.map((x) => x.el).filter((e) => getComputedStyle(e).backgroundColor === 'rgba(0, 0, 0, 0)')), before)) && lengths.every((n) => !peek(node, grow(text, n), scope).some((v) => HARD(v) && !known.has(keyOf(v, node)))));
  const merge = (c: Change[]) => { const out: Change[] = []; for (const x of c) { const s = out.find((o) => o.el === x.el); if (s) Object.assign(s.css, x.css); else out.push({ el: x.el, css: { ...x.css } }); } return out; };
  const search = (first: Change[], pool: Change[]): Change[] | null => {
    if (first.length && works(first)) return first;
    for (const a of pool) if (works(merge([...first, a]))) return merge([...first, a]);
    for (let i = 0; i < pool.length; i++) for (let j = i + 1; j < pool.length; j++) { const c = merge([...first, pool[i], pool[j]]); if (works(c)) return c; }
    return null;
  };
  const pool = chain.flatMap((el) => WRAP.map((css) => ({ el, css: Object.fromEntries(Object.entries(css).map(([k, v]) => [k, v === '$h' ? getComputedStyle(el).height : v])) })));
  const tailwind = /(^|\s)(flex|grid|px-\d|p-\d|text-(sm|xs|base|lg)|gap-\d)(\s|$)/.test(chain.map((e) => e.className).join(' '));
  const present = (label: string, c: Change[] | null): Fix[] => {
    if (!c) return [];
    // Drop whatever turns out not to matter.
    for (const x of c) for (const k of Object.keys(x.css)) { if (label !== 'Let it wrap' && /overflow|white-space/.test(k)) continue; const { [k]: _, ...css } = x.css; const less = c.map((y) => (y === x ? { ...y, css } : y)).filter((y) => Object.keys(y.css).length); if (less.length && works(less)) x.css = css; }
    const kept = c.filter((x) => Object.keys(x.css).length);
    const css = kept.map((x) => ({ el: x.el, name: describe(x.el), css: x.css }));
    return [{ label, css, text: css.map((x) => `${x.name} {\n${Object.entries(x.css).map(([k, v]) => `  ${k}: ${v};`).join('\n')}\n}`).join('\n'),
      tailwind: tailwind ? css.map((x) => {
        const cut = x.css['text-overflow'], pairs = Object.entries(x.css).filter(([k]) => !cut || !/^(overflow|text-overflow|white-space)$/.test(k));
        return `<${x.el.tagName.toLowerCase()}> add: ${[...(cut ? ['truncate'] : []), ...pairs.map(([k, v]) => TW[`${k}:${v}`] ?? `${k === 'min-height' ? 'min-h' : k}-[${v}]`)].join(' ')}`;
      }).join('\n') : null }];
  };
  const own = chain[0], block = getComputedStyle(own).display === 'inline' ? { ...CUT, display: 'inline-block', 'vertical-align': 'bottom' } : CUT;
  return [...present('Let it wrap', search([], pool)), ...(NUMBER.test(text) ? [] : present('Shorten it', search([{ el: own, css: block }], chain.slice(1).map((el) => ({ el, css: { 'min-width': '0' } })))))];
}
export const wear = (fix: Fix): (() => void) => {
  const undo = fix.css.map(({ el }) => [el, el.getAttribute('style')] as const);
  for (const { el, css } of fix.css) for (const [k, v] of Object.entries(css)) (el as HTMLElement).style.setProperty(k, v, 'important');
  return () => { for (const [el, was] of undo) restore(el, was); };
};

/** The whole page at once, for the command line. */
export function scan(): (Omit<Room, 'node'>)[] {
  return groups().map(measureGroup).filter((r): r is Room => !!r).map(({ node, ...r }) => r);
}
