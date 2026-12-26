/** Where a piece of text on the page came from: which component, and whether it is data or fixed copy. */
export type Origin = {
  /** Texts with the same id come from the same place in the code, so one answer covers them all. */
  id: string;
  component: string | null;
  prop: string | null;
  /** `data` arrived through props. `copy` is written in the source, and grows only when translated. */
  kind: 'data' | 'copy';
  file: string | null;
};

type Fiber = { type: any; memoizedProps: any; return: Fiber | null; _debugStack?: Error; _debugSource?: { fileName: string } };
const fiberOf = (e: Element): Fiber | null => {
  for (let p: Element | null = e; p; p = p.parentElement) {
    const k = Object.keys(p).find((k) => k.startsWith('__reactFiber$'));
    if (k) return (p as any)[k];
  }
  return null;
};
const nameOf = (t: any): string | null => {
  const f = typeof t === 'function' ? t : t?.render ?? t?.type?.render ?? t?.type;
  const n = t?.displayName ?? f?.displayName ?? f?.name;
  return typeof n === 'string' && /^[A-Z]\w{2,}/.test(n) ? n : null;
};

/** Look for the text among a component's props, a few levels deep: `order.customer.name`. */
function find(value: unknown, text: string, depth = 0): string | null {
  if (typeof value === 'string' || typeof value === 'number') return String(value).trim() === text ? '' : null;
  if (!value || typeof value !== 'object' || depth > 3 || (value as any).$$typeof || value instanceof Node) return null;
  const keys = Object.keys(value).slice(0, 60);
  for (const k of keys) {
    if (depth === 0 && /^(className|id|key|style|href|src)$/.test(k)) continue;
    let v: unknown;
    try { v = (value as any)[k]; } catch { continue; }
    const hit = find(v, text, depth + 1);
    if (hit !== null) return (Array.isArray(value) ? '[]' : (depth ? '.' : '') + k) + hit;
  }
  return null;
}
const fileFrom = (f: Fiber): string | null => {
  if (f._debugSource) return f._debugSource.fileName;
  // React 19 keeps the stack from where the element was created. The first frame outside node_modules is the component.
  for (const line of f._debugStack?.stack?.split('\n') ?? []) {
    const m = /(https?:\/\/[^\s)]+?|\/[^\s):]+)(?:\?[^\s):]*)?(?::\d+){1,2}\)?$/.exec(line.trim());
    if (m && /\.[jt]sx(\?|$)/.test(m[1]) && !/node_modules|\/@/.test(m[1])) return m[1].replace(/^https?:\/\/[^/]+/, '');
  }
  return null;
};
const path = (e: Element | null): string => {
  const out: string[] = [];
  for (let k = 0; e && e !== document.body && k < 5; e = e.parentElement, k++) out.unshift(e.tagName.toLowerCase() + (typeof e.className === 'string' && e.className ? '.' + e.className.trim().split(/\s+/).slice(0, 3).join('.') : ''));
  return out.join('>');
};

export function originOf(node: Text): Origin {
  const el = node.parentElement!, text = node.data.trim(), where = path(el);
  const start = fiberOf(el);
  let component: string | null = null, first: string | null = null, file: string | null = null;
  // Read upwards. The nearest component that was handed this text is the one that has to cope with it.
  for (let f = start, k = 0; f && k < 40; f = f.return, k++) {
    if (typeof f.type === 'string') { file ??= fileFrom(f); continue; }
    const name = nameOf(f.type);
    if (!name || /Provider$|Context$|Router|Boundary|^Slot|^Primitive|^Anonymous/.test(name)) continue;
    first ??= name;
    const { children, ...rest } = f.memoizedProps ?? {};
    let hit = find(rest, text);
    if (hit === null && (typeof children === 'string' || typeof children === 'number') && String(children).trim() === text) { component ??= name; continue; } // passed through as children: ask who passed it
    if (hit !== null) return { id: `${name}.${hit.replace(/\[\]/g, '[]')}`, component: name, prop: hit, kind: 'data', file };
  }
  component = first ?? component;
  // No props to go by. Digits are nearly always data, and words nearly always copy.
  const kind = /\d/.test(text) && !/^(step|page|tab)\b/i.test(text) ? 'data' : 'copy';
  // Fixed copy is its own place. Repeated rows share theirs.
  return { id: `${component ?? ''}|${where}|${kind === 'copy' ? text : ''}`, component, prop: null, kind, file };
}
