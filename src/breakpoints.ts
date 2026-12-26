/**
 * Where does the layout change? Read from the page's own CSS and matchMedia calls, so nobody has to list breakpoints.
 * A breakpoint is given as the first whole pixel of the wider layout: `max-width: 767.98px` and `min-width: 768px` are both 768.
 */
export type Breaks = { media: number[]; container: { at: number; name: string }[]; /** Stylesheets from other sites cannot be read. */ unread: number };

const NUM = String.raw`(-?[\d.]+)(px|em|rem)?`;
const px = (n: string, unit: string | undefined, em: number) => parseFloat(n) * (unit === 'em' || unit === 'rem' ? em : 1);
const above = (n: number) => Math.floor(n + 1e-6) + 1; // first pixel past n
const from = (n: number) => Math.ceil(n - 1e-6); // first pixel at or past n

/** `em` is 16 in a media query, whatever the page sets. */
export function edges(query: string, em = 16): number[] {
  const out: number[] = [], q = query.toLowerCase().replace(/inline-size/g, 'width').replace(/calc\(\s*([^()]+?)\s*\)/g, '$1');
  const each = (re: string, f: (m: RegExpMatchArray) => void) => { for (const m of q.matchAll(new RegExp(re, 'g'))) f(m); };
  each(String.raw`(?<![\w-])min-width\s*:\s*${NUM}`, (m) => out.push(from(px(m[1], m[2], em))));
  each(String.raw`(?<![\w-])max-width\s*:\s*${NUM}`, (m) => out.push(above(px(m[1], m[2], em))));
  // (width >= 768px), and (400px <= width < 700px)
  each(String.raw`(?<![\w-])width\s*([<>]=?)\s*${NUM}`, (m) => { const n = px(m[2], m[3], em); out.push(m[1] === '>=' || m[1] === '<' ? from(n) : above(n)); });
  each(String.raw`${NUM}\s*([<>]=?)\s*width(?![\w-])`, (m) => { const n = px(m[1], m[2], em); out.push(m[3] === '<=' || m[3] === '>' ? from(n) : above(n)); });
  return [...new Set(out)].filter((n) => n > 1 && n < 10000).sort((a, b) => a - b);
}

/** Libraries ship breakpoints for classes that the page never uses. Only count rules that apply to something here. */
function applies(selector: string, root: ParentNode): boolean {
  // States such as :hover do not match now, but could.
  const plain = selector.replace(/::?(?!is\b|where\b|not\b|has\b|root\b)[a-z-]+(\((?:[^()]|\([^()]*\))*\))?/gi, '');
  try { return !!root.querySelector(plain.split(',').map((s) => s.trim() || '*').map((s) => (/[>+~]$/.test(s) ? s + ' *' : s)).join(',')) || document.documentElement.matches(plain || '*'); } catch { return true; }
}

export function breaks(doc: Document = document): Breaks {
  const media = new Set<number>(), container = new Map<string, { at: number; name: string }>();
  let unread = 0;
  const rem = parseFloat(getComputedStyle(doc.documentElement).fontSize) || 16;
  type Scope = { media: string[]; container: { q: string; name: string }[] };
  const use = (s: Scope) => {
    s.media.forEach((q) => edges(q).forEach((n) => media.add(n)));
    s.container.forEach(({ q, name }) => edges(q, rem).forEach((at) => container.set(name + at, { at, name })));
  };
  const walk = (rules: CSSRuleList, s: Scope, parent: string | null) => {
    for (const r of rules) {
      if (r instanceof CSSMediaRule) {
        if (/^\s*print\s*$/.test(r.media.mediaText)) continue;
        walk(r.cssRules, { ...s, media: [...s.media, r.media.mediaText] }, parent);
      } else if (r instanceof CSSContainerRule) walk(r.cssRules, { ...s, container: [...s.container, { q: r.containerQuery, name: r.containerName }] }, parent);
      else if (r instanceof CSSStyleRule) {
        // In nested CSS, `&` is the rule around it.
        const sel = parent ? (r.selectorText.includes('&') ? r.selectorText.replaceAll('&', `:is(${parent})`) : `:is(${parent}) ${r.selectorText}`) : r.selectorText;
        if ((s.media.length || s.container.length) && r.style.length && applies(sel, doc)) use(s);
        if (r.cssRules?.length) walk(r.cssRules, s, sel);
      } else if (r instanceof CSSImportRule) { const q = r.media.mediaText; if (r.styleSheet) sheet(r.styleSheet, q ? { ...s, media: [...s.media, q] } : s); }
      else if ('cssRules' in r) walk((r as CSSGroupingRule).cssRules, s, parent);
      else if (parent && (s.media.length || s.container.length) && applies(parent, doc)) use(s); // declarations nested straight in @media
    }
  };
  const sheet = (x: CSSStyleSheet, s: Scope) => { let rules: CSSRuleList; try { rules = x.cssRules; } catch { unread++; return; } walk(rules, s, null); };
  for (const x of [...doc.styleSheets, ...doc.adoptedStyleSheets]) if (!x.disabled) sheet(x, { media: x.media?.mediaText ? [x.media.mediaText] : [], container: [] });
  // Scripts do not say which component asked, so components in one spec file share these. The extra widths do no harm.
  for (const q of (window as any).__burstpointQueries ?? []) edges(q).forEach((n) => media.add(n));
  const up = (a: number, b: number) => a - b;
  return { media: [...media].sort(up), container: [...container.values()].sort((a, b) => a.at - b.at), unread };
}

/** Content widths of the containers with this name, or of all containers if the query names none. */
export function containers(name: string, root: ParentNode = document): number[] {
  return [...root.querySelectorAll<HTMLElement>('*')].flatMap((e) => {
    const s = getComputedStyle(e);
    if (!/size/.test(s.containerType) || (name && !s.containerName.split(' ').includes(name))) return [];
    return e.clientWidth ? [e.clientWidth - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight)] : [];
  });
}

/** The window width at which some container first reaches each size. `sizes` lays out the page at a width, and measures. */
export async function solve(list: Breaks['container'], min: number, max: number, sizes: (w: number, name: string) => Promise<number[]>): Promise<number[]> {
  const out = new Set<number>();
  for (const { at, name } of list) {
    const small = await sizes(min, name), big = await sizes(max, name);
    for (let k = 0; k < Math.min(small.length, big.length, 6); k++) {
      if (small[k] >= at || big[k] < at) continue;
      let lo = min, hi = max;
      while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (((await sizes(mid, name))[k] ?? 0) >= at) hi = mid; else lo = mid; }
      out.add(hi);
    }
  }
  return [...out].sort((a, b) => a - b);
}

/** Both sides of each breakpoint, and the ends. */
export function widthsFor(points: number[], min: number, max: number, also: number[] = []): number[] {
  return [...new Set([min, max, ...also, ...points.flatMap((b) => [b - 1, b])])].filter((w) => w >= min && w <= max).sort((a, b) => a - b);
}
export type Layout = { from: number; to: number };
export function layouts(points: number[], min: number, max: number): Layout[] {
  const inside = [...new Set(points)].filter((b) => b > min && b <= max).sort((a, b) => a - b);
  return [min, ...inside].map((from, i) => ({ from, to: inside[i] !== undefined ? inside[i] - 1 : max }));
}
export const layoutName = (l: Layout, all: Layout[]) => all.length === 1 ? 'every width' : l === all[0] ? `up to ${l.to}px` : l === all.at(-1) ? `from ${l.from}px` : `${l.from} to ${l.to}px`;
/** Runs before the page's own scripts, to notice breakpoints that live in JavaScript. */
export const RECORDER = `(()=>{const m=window.matchMedia,s=window.__burstpointQueries=new Set;if(m)window.matchMedia=function(q){s.add(String(q));return m.call(window,q)}})()`;
