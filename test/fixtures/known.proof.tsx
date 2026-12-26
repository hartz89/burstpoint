import { useLayoutEffect, useRef, useState } from 'react';
import { bool, int, oneOf, proof, text, type Profile } from 'burstpoint';

// Every character is exactly 10px wide, so the right answers can be worked out by hand.
const mono: Profile = { id: 'mono', make: (n) => 'M'.repeat(n) };
const t = (max: number) => text.label({ max, example: 'M', profiles: [mono] });
const font = { fontFamily: 'monospace', whiteSpace: 'nowrap' } as const;

export const alone = proof('alone', {
  props: { a: t(40), pad: oneOf(0, 50) },
  render: (p) => <div style={{ ...font, paddingLeft: p.pad }}><span style={{ ...font, fontSize: '10px', letterSpacing: 'calc(10px - 1ch)' }}>{p.a}</span></div>,
  widths: { min: 200, max: 300, step: 50 },
});
export const pair = proof('pair', {
  props: { a: t(12), b: t(12), c: t(12) },
  render: (p) => <div style={{ display: 'flex', fontSize: 10, ...font, letterSpacing: 'calc(10px - 1ch)' }}><span>{p.a}</span><span>{p.b}</span><div style={{ position: 'absolute', top: 40 }}>{p.c}</div></div>,
  widths: { min: 200, max: 200, step: 50 },
});
export const finite = proof('finite', {
  props: { n: int(0, 9), wide: bool() },
  render: (p) => <div style={font}><div style={{ width: p.wide && p.n === 7 ? 400 : 10, textAlign: 'right' }}>x</div></div>,
  widths: { min: 100, max: 200, step: 100 },
});
/** Looks broken on the first pass, and corrects itself: must not be reported. */
export const late = proof('late', {
  props: { a: text.title({ max: 30, profiles: ['words'] }) },
  render: (p) => <Late s={p.a} />,
  widths: { min: 120, max: 120 },
});
function Late({ s }: { s: string }) {
  const ref = useRef<HTMLDivElement>(null), [ok, set] = useState(false);
  useLayoutEffect(() => { const o = new ResizeObserver(() => set(true)); o.observe(ref.current!); return () => o.disconnect(); }, []);
  return <div ref={ref} style={{ whiteSpace: ok ? 'normal' : 'nowrap' }}>{s}</div>;
}
export const throws = proof('throws', {
  props: { a: t(5) },
  render: (p) => { if (p.a.length > 3) throw new Error('too long'); return <p>{p.a}</p>; },
  widths: { min: 200, max: 200 },
});
export const fixable = proof('fixable', {
  props: { a: text.title({ max: 40, profiles: ['words'] }) },
  render: (p) => <div style={{ height: 24, border: '1px solid', overflow: 'hidden' }}>{p.a}</div>,
  widths: { min: 160, max: 200 },
});
