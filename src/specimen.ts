/** The live component behind the report: draws one case on request, and says how it did. */
import { controls } from './checks.ts';
import type { Engine, Patch } from './engine.tsx';

export type Draw = { i: number; w: number; prop?: string; profile?: number; n?: number; own?: string; props?: Record<string, unknown>; rtl?: boolean; patch?: Patch | null; patchProp?: string;
  condition?: string; path?: number[]; at?: string | null };

export function serve(engine: Engine) {
  let last = 0;
  const layer = document.createElement('div');
  layer.dataset.burstpoint = '';
  const setting = document.createElement('style');
  document.head.append(setting);
  const outline = (r: { left: number; top: number; width: number; height: number }, soft: boolean) => {
    const d = document.createElement('div');
    d.style.cssText = `position:absolute;pointer-events:none;z-index:2147483647;left:${r.left - 2 + scrollX}px;top:${r.top - 2 + scrollY}px;width:${r.width + 4}px;height:${r.height + 4}px;outline:2px ${soft ? 'dashed #0b4f8a' : 'solid #c1121f'}`;
    return d;
  };
  addEventListener('message', async (e) => {
    const m = e.data?.burstpoint as (Draw & { id: number }) | undefined;
    if (!m || e.source !== parent) return;
    const id = (last = m.id), spec = engine.specs[m.i];
    const props = { ...engine.baseline(spec), ...m.props };
    let rtl = m.rtl || m.condition === 'rtl';
    setting.textContent = m.condition === 'large' ? 'html{font-size:200%!important}' : m.condition === 'spacing' ? '[data-stage] *{line-height:1.5!important;letter-spacing:.12em!important;word-spacing:.16em!important}' : '';
    if (m.prop) {
      const p = (spec.props[m.prop] as any).profiles[m.profile ?? 0];
      props[m.prop] = m.own ?? p.make(m.n);
      rtl = m.own ? /[\u0590-\u08ff]/.test(m.own) : p.rtl;
    }
    let faults = await engine.settled(spec, props, m.w, rtl, m.patch ?? undefined, m.patchProp ?? m.prop);
    for (const n of m.path ?? []) {
      if (id !== last) return;
      const c = [engine.stage, ...engine.portals()].flatMap(controls)[n];
      c?.click();
      await new Promise((r) => setTimeout(r, 60));
      faults = engine.faults(spec, props);
    }
    if (id !== last) return;
    layer.remove();
    const marks = faults.map((f) => outline({ left: f.rect[0], top: f.rect[1], width: f.rect[2], height: f.rect[3] }, f.kind === 'truncated'));
    // Contrast, names and focus are not re-checked here, so point at the element that was reported.
    const node = m.at && !marks.length ? engine.stage.querySelector(':scope > ' + m.at) : null;
    if (node) marks.push(outline(node.getBoundingClientRect(), false));
    layer.replaceChildren(...marks);
    const r = engine.stage.getBoundingClientRect();
    document.body.append(layer);
    parent.postMessage({ burstpointResult: { id, faults: faults.map(({ node, ...f }) => f), value: m.prop ? props[m.prop] : null, height: Math.ceil(Math.max(r.height, ...faults.map((f) => f.rect[1] + f.rect[3] - r.top))) } }, '*');
  });
  parent.postMessage({ burstpointReady: true }, '*');
}
