/**
 * Layout checks. They read the geometry the browser has computed, not pixels.
 * Everything here is written to avoid false alarms: when a layout could be deliberate, it stays silent.
 */
import type { ViolationKind } from './index.ts';

const CONTROL = 'button,a[href],input:not([type=hidden]),select,textarea,summary,[role=button],[role=link],[role=tab],[role=menuitem],[role=option],[role=checkbox],[role=radio],[role=switch],[role=slider],[role=combobox]';

/** Controls a person could use now: shown, enabled, and not a hidden input that a label stands in for. */
export function controls(root: Element): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>(CONTROL)].filter((e) => {
    if (e.closest('[data-burstpoint-ignore],[inert],[aria-hidden=true],[aria-disabled=true]') || e.matches(':disabled')) return false;
    const r = e.getBoundingClientRect();
    if (r.width <= 2 || r.height <= 2) return false;
    for (let p: Element | null = e; p && p !== root; p = p.parentElement) if (getComputedStyle(p).opacity === '0') return false;
    const s = getComputedStyle(e);
    return s.visibility === 'visible' && s.pointerEvents !== 'none' && (s.clipPath === 'none' || s.clipPath === '');
  });
}

function unreachable(root: HTMLElement, stage: Box): Violation[] {
  const out: Violation[] = [];
  for (const e of controls(root)) {
    let scrolls = false;
    for (let p = e.parentElement; p && p !== root; p = p.parentElement) {
      const s = getComputedStyle(p);
      if (/auto|scroll/.test(s.overflowX + s.overflowY) || s.transform !== 'none') scrolls = true;
    }
    if (scrolls) continue;
    // An inline link can wrap, so aim at its first line, not at the middle of its bounding box.
    const r = e.getClientRects()[0], x = r.left + r.width / 2, y = r.top + r.height / 2;
    if (y < 0 || y > innerHeight) continue;
    const at = (why: string) => out.push({ kind: 'unreachable', el: describe(e), text: (e.textContent || e.getAttribute('aria-label') || '').trim().slice(0, 60), by: 0, detail: why, rect: [r.left, r.top, r.width, r.height] });
    if (x < stage.l || x > stage.r) { at(`pushed outside the component`); continue; }
    const top = document.elementFromPoint(x, y);
    if (!top || !root.contains(top) || top === e || e.contains(top) || top.contains(e) && getComputedStyle(top).overflow === 'visible') continue;
    const label = (e as HTMLInputElement).labels;
    if (label && [...label].some((l) => l.contains(top))) continue;
    // Adornments and custom faces that pass the click to the control are fine.
    if (/^(INPUT|SELECT|TEXTAREA)$/.test(e.tagName) && top.parentElement?.contains(e)) continue;
    at(top.contains(e) ? 'cut off, so it cannot be clicked' : `covered by ${describe(top)}, so it cannot be clicked`);
  }
  return out;
}

const LEAK = /\bundefined\b|\bNaN\b|\[object \w+\]|\bInvalid Date\b|\$\{\w+/;
export function leaked(root: Element, given: string): Violation[] {
  const out: Violation[] = [];
  const look = (s: string | null, e: Element) => {
    const m = s && LEAK.exec(s);
    if (!m || LEAK.test(given)) return;
    const r = e.getBoundingClientRect();
    out.push({ kind: 'leaked', el: describe(e), text: s!.trim().slice(0, 60), by: 0, detail: `shows “${s!.trim().slice(0, 40)}”`, rect: [r.left, r.top, r.width, r.height] });
  };
  for (const e of root.querySelectorAll('*')) {
    if (/^(STYLE|SCRIPT)$/.test(e.tagName)) continue;
    // React splits “{n}%” into several text nodes, so read them together.
    look([...e.childNodes].filter((n) => n.nodeType === 3).map((n) => n.nodeValue).join(''), e);
    for (const a of ['aria-label', 'title', 'alt', 'placeholder']) look(e.getAttribute(a), e);
  }
  return out;
}

export type Violation = { kind: ViolationKind; el: string; node?: Node; text: string; by: number; detail: string; rect: [number, number, number, number] };
export type Box = { l: number; t: number; r: number; b: number };

export function describe(el: Element): string {
  const cls = [...el.classList].filter((c) => !/^css-[a-z0-9]+$|^css-var|^_/.test(c)).slice(0, 2);
  return el.tagName.toLowerCase() + cls.map((c) => '.' + c).join('');
}

export const toBox = (r: DOMRect): Box => ({ l: r.left, t: r.top, r: r.right, b: r.bottom });
const transparent = (c: string) => c === 'transparent' || /^rgba\(.*, 0\)$/.test(c) || /\/ 0\)$/.test(c);

export function check(root: HTMLElement, bounds?: Box): Violation[] {
  const out: Violation[] = [];
  const styles = new Map<Element, CSSStyleDeclaration>();
  const css = (e: Element) => {
    let s = styles.get(e);
    if (!s) styles.set(e, (s = getComputedStyle(e)));
    return s;
  };
  const stage = bounds ?? toBox(root.getBoundingClientRect());

  /** Which axes of an element have a visible edge that text can visibly cross? */
  const painted = (e: Element): { x: boolean; y: boolean } => {
    const s = css(e);
    let fill = s.backgroundImage !== 'none' || s.boxShadow !== 'none';
    if (!fill && !transparent(s.backgroundColor)) {
      let behind = 'rgb(255, 255, 255)';
      for (let p = e.parentElement; p && p !== root.parentElement; p = p.parentElement)
        if (!transparent(css(p).backgroundColor)) { behind = css(p).backgroundColor; break; }
      fill = behind !== s.backgroundColor;
    }
    const edge = (side: string) =>
      parseFloat(s.getPropertyValue(`border-${side}-width`)) > 0 && !transparent(s.getPropertyValue(`border-${side}-color`));
    return { x: fill || (edge('left') && edge('right')), y: fill || (edge('top') && edge('bottom')) };
  };

  type Line = { node: Text; block: Element; box: Box; flow: boolean; size: number };
  const lines: Line[] = [];
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const range = document.createRange();

  for (let node = walker.nextNode() as Text | null; node; node = walker.nextNode() as Text | null) {
    if (!node.data.trim()) continue;
    const parent = node.parentElement!;
    if (parent.closest('[data-burstpoint-ignore],style,script,noscript,textarea,select,svg title,[data-burstpoint]')) continue;
    const own = css(parent);
    if (own.visibility !== 'visible') continue;
    range.selectNodeContents(node);
    const rects = [...range.getClientRects()].filter((r) => r.width > 0.5 && r.height > 0.5);
    if (!rects.length) continue;

    const size = parseFloat(own.fontSize) || 16;
    // A font's content area is taller than its letters, so tight line heights overlap harmlessly.
    const tolY = Math.max(1.5, size * 0.22);
    const tolX = 1.5;
    const word = node.data.trim().slice(0, 60);
    const full = rects.map(toBox).reduce((a, b) => ({ l: Math.min(a.l, b.l), t: Math.min(a.t, b.t), r: Math.max(a.r, b.r), b: Math.max(a.b, b.b) }));
    const seen: Box = { l: -Infinity, t: -Infinity, r: Infinity, b: Infinity };
    const add = (kind: ViolationKind, el: Element, by: number, detail: string) =>
      out.push({ kind, node: node!, el: describe(el), text: word, by: Math.round(by), detail, rect: [full.l, full.t, full.r - full.l, full.b - full.t] });

    let flow = true, hidden = false, moved = false, clipped = false, scrollX = false, scrollY = false;
    let skip: 'none' | 'abs' | 'fixed' = 'none';
    let frame: Element | null = null; // the nearest box with visible edges
    let frameOpen = true;
    let block: Element | null = null;

    for (let e: Element | null = parent; e && e !== root; e = e.parentElement) {
      const s = css(e);
      if (s.opacity === '0') { hidden = true; break; }
      const contains = s.position !== 'static' || s.transform !== 'none';
      if (skip === 'none' || (skip === 'abs' && contains) || (skip === 'fixed' && s.transform !== 'none')) {
        skip = 'none';
        const inline = s.display === 'inline';
        if (!inline) {
          block ??= e;
          const r = e.getBoundingClientRect();
          const clipX = s.overflowX !== 'visible', clipY = s.overflowY !== 'visible';
          if ((clipX || clipY) && r.width <= 2 && r.height <= 2) { hidden = true; break; } // screen-reader-only text
          const scale = (e as HTMLElement).offsetWidth ? r.width / (e as HTMLElement).offsetWidth : 1;
          const inner: Box = {
            l: r.left + e.clientLeft * scale, t: r.top + e.clientTop * scale,
            r: r.left + (e.clientLeft + e.clientWidth) * scale, b: r.top + (e.clientTop + e.clientHeight) * scale,
          };
          if (clipX && !scrollX) {
            const by = Math.max(full.r - inner.r, inner.l - full.l);
            if (/auto|scroll/.test(s.overflowX)) scrollX = true;
            else if (moved) scrollX = true; // a strip that script slides about, such as a carousel
            else if (by > tolX && !clipped) {
              clipped = true;
              const soft = s.textOverflow !== 'clip';
              add(soft ? 'truncated' : 'clipped', e, by, soft ? `shortened with an ellipsis` : `${Math.round(by)}px of text is cut off at the side`);
            }
            seen.l = Math.max(seen.l, inner.l); seen.r = Math.min(seen.r, inner.r);
          }
          if (clipY && !scrollY) {
            const by = Math.max(full.b - inner.b, inner.t - full.t);
            if (/auto|scroll/.test(s.overflowY)) scrollY = true;
            else if (by > tolY && !clipped) {
              clipped = true;
              const soft = s.webkitLineClamp !== 'none' && s.webkitLineClamp !== '';
              add(soft ? 'truncated' : 'clipped', e, by, soft ? `shortened to ${s.webkitLineClamp} lines` : `${Math.round(by)}px of text is cut off at the top or bottom`);
            }
            seen.t = Math.max(seen.t, inner.t); seen.b = Math.min(seen.b, inner.b);
          }
          if (!frame && frameOpen && !clipped) {
            const p = painted(e);
            if (p.x || p.y) {
              frame = e;
              const x = p.x && !scrollX ? Math.max(full.r - r.right, r.left - full.l) : 0;
              const y = p.y && !scrollY ? Math.max(full.b - r.bottom, r.top - full.t) : 0;
              if (x > tolX || y > tolY)
                add('spilled', e, Math.max(x, y), `text runs ${Math.round(Math.max(x, y))}px past the edge of its box`);
            }
          }
        }
      }
      if (s.transform !== 'none') moved = true;
      if (s.position === 'absolute' || s.position === 'fixed') {
        // Badges and popovers sit outside their parent on purpose.
        flow = false; frameOpen = false;
        if (skip !== 'fixed') skip = s.position === 'fixed' ? 'fixed' : 'abs';
      } else if (s.position === 'sticky' || s.transform !== 'none') flow = false;
    }
    if (hidden) continue;

    const visible = { l: Math.max(full.l, seen.l), r: Math.min(full.r, seen.r) };
    const past = Math.max(visible.r - stage.r, stage.l - visible.l);
    if (past > tolX && !scrollX && !out.some((v) => v.text === word && v.kind !== 'truncated'))
      add('escaped', parent, past, `text runs ${Math.round(past)}px outside the component's width`);

    const widest = Math.max(...rects.map((r) => r.width));
    if (new Set(rects.map((r) => Math.round(r.top))).size >= 4 && widest < size * 2.6 && node.data.trim().length >= 12 && own.writingMode === 'horizontal-tb')
      add('crushed', parent, 0, `squeezed into a ${Math.round(widest)}px column`);

    for (const r of rects) {
      const b = { l: Math.max(r.left, seen.l), t: Math.max(r.top, seen.t), r: Math.min(r.right, seen.r), b: Math.min(r.bottom, seen.b) };
      if (b.r - b.l > 1 && b.b - b.t > 1) lines.push({ node, block: block ?? parent, box: b, flow, size });
    }
  }

  // Text over text. Only for text in normal flow: overlays are positioned, and usually deliberate.
  const hit = new Set<Text>();
  for (let i = 0; i < lines.length; i++) for (let j = i + 1; j < lines.length; j++) {
    const a = lines[i], b = lines[j];
    if (a.block === b.block || !a.flow || !b.flow || hit.has(b.node)) continue;
    const x = Math.min(a.box.r, b.box.r) - Math.max(a.box.l, b.box.l);
    const y = Math.min(a.box.b, b.box.b) - Math.max(a.box.t, b.box.t);
    if (x > 2.5 && y > 0.45 * Math.min(a.box.b - a.box.t, b.box.b - b.box.t)) {
      hit.add(b.node);
      out.push({ kind: 'collided', node: a.node, el: describe(a.block), text: a.node.data.trim().slice(0, 60), by: Math.round(Math.min(x, y)),
        detail: `overlaps “${b.node.data.trim().slice(0, 24)}”`, rect: [b.box.l, b.box.t, b.box.r - b.box.l, b.box.b - b.box.t] });
    }
  }
  out.push(...unreachable(root, stage));
  return out;
}
