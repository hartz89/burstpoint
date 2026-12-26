/** Room at other window widths. A hidden copy of the page is resized through each layout, and answers by message. */
import { breaks, containers, layouts, solve, widthsFor, type Breaks, type Layout } from '../breakpoints.ts';
import { groups, measureGroup, type Room } from './measure.ts';

const NAME = 'burstpoint-probe';
export type Slim = Omit<Room, 'node'>;
export type Everywhere = { layouts: Layout[]; at: Map<string, { w: number; room: Slim }[]>; unread: number };
export const isProbe = () => window.name === NAME && window !== parent;

/** Inside the copy. */
export function answer() {
  const pause = () => new Promise((r) => setTimeout(r, 0));
  addEventListener('message', async (e) => {
    const m = e.data?.burstpointAsk;
    if (!m || e.source !== parent) return;
    let value: unknown;
    if (m.what === 'breaks') value = breaks();
    else if (m.what === 'containers') value = containers(m.name);
    else {
      // The copy shares a thread with the page, so stop for breath now and then. Each stop costs a repaint.
      const rooms: Slim[] = []; let since = performance.now();
      for (const g of groups()) { const r = measureGroup(g); if (r) { const { node, ...slim } = r; rooms.push(slim); } if (performance.now() - since > 100) { await pause(); since = performance.now(); } }
      value = rooms;
    }
    parent.postMessage({ burstpointAnswer: { id: m.id, value } }, '*');
  });
  const ready = () => parent.postMessage({ burstpointAnswer: { id: 0 } }, '*');
  if (document.readyState === 'complete') ready(); else addEventListener('load', ready);
}

/** In the page itself. */
export async function everywhere(home: Node, progress: (s: string) => void, stopped: () => boolean): Promise<Everywhere | null> {
  const f = document.createElement('iframe'), min = 360, max = Math.max(1440, innerWidth), waiting = new Map<number, (v: any) => void>();
  f.name = NAME; f.tabIndex = -1; f.setAttribute('aria-hidden', 'true');
  f.style.cssText = `position:fixed;left:0;top:0;height:900px;width:${max}px;border:0;opacity:0;pointer-events:none;z-index:-1`;
  let id = 0;
  const hear = (e: MessageEvent) => { if (e.source === f.contentWindow && e.data?.burstpointAnswer) { const a = e.data.burstpointAnswer; waiting.get(a.id)?.(a.value); waiting.delete(a.id); } };
  const reply = <T,>(n: number, ms: number) => new Promise<T>((ok, no) => { waiting.set(n, ok); setTimeout(() => no(new Error('the copy of this page did not answer')), ms); });
  const ask = <T,>(what: string, name = '') => { const r = reply<T>(++id, 60000); f.contentWindow!.postMessage({ burstpointAsk: { id, what, name } }, '*'); return r; };
  const size = async (w: number, ms = 60) => { f.style.width = w + 'px'; await new Promise((r) => setTimeout(r, ms)); };
  addEventListener('message', hear);
  try {
    const ready = reply<void>(0, 15000);
    f.src = location.href; home.appendChild(f);
    progress('Opening a copy of this page');
    await ready; await size(max, 800);
    const a = await ask<Breaks>('breaks'); await size(min, 300);
    const b = await ask<Breaks>('breaks');
    const inner = [...new Map([...a.container, ...b.container].map((c) => [c.name + c.at, c])).values()];
    const solved = await solve(inner, min, max, async (w, name) => { await size(w, 20); return ask<number[]>('containers', name); });
    const points = [...new Set([...a.media, ...b.media, ...solved])].filter((n) => n > min && n <= max), ls = layouts(points, min, max), ws = widthsFor(points, min, max);
    const at: Everywhere['at'] = new Map();
    for (const [k, w] of ws.entries()) {
      if (stopped()) return null;
      progress(`Measuring at ${w}px, ${k + 1} of ${ws.length}`);
      await size(w, 250);
      for (const room of await ask<Slim[]>('scan')) at.set(room.origin.id, [...(at.get(room.origin.id) ?? []), { w, room }]);
    }
    return { layouts: ls, at, unread: Math.max(a.unread, b.unread) };
  } finally { removeEventListener('message', hear); f.remove(); }
}
