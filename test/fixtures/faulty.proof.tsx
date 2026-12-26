import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { bool, int, oneOf, proof, text } from 'burstpoint';
// Each component breaks exactly the invariant it is named after.
const btn: CSSProperties = { font: '14px sans-serif', padding: 8, background: '#eee', border: '1px solid #333', color: '#111' };
const w = { min: 300, max: 300 };
const label = text.title({ max: 12, example: 'Archive', profiles: ['words'] });
const noop = () => {};

export const all = [
  proof('contrast', { props: { tone: oneOf('strong', 'soft'), size: oneOf('s', 'm') }, widths: w,
    render: (p) => <p style={{ color: p.tone === 'soft' ? '#aaaaaa' : '#222', fontSize: p.size === 's' ? 12 : 14 }}>Last edited today</p> }),
  proof('named', { props: { iconOnly: bool() }, widths: w, render: (p) => <button style={btn}><svg width="16" height="16" aria-hidden="true" />{p.iconOnly ? null : ' Archive'}</button> }),
  proof('aria', { props: { on: bool() }, widths: w, render: () => <div role="checkbox" tabIndex={0} aria-label="Pick">x</div> }),
  proof('target', { props: { n: oneOf(1) }, widths: w, render: () => <div style={{ display: 'flex' }}>{['a', 'b', 'c'].map((k) => <button key={k} aria-label={k} style={{ width: 14, height: 14, padding: 0 }} />)}</div> }),
  proof('unreachable', { props: { open: bool() }, widths: w, render: (p) => <div style={{ position: 'relative' }}><button style={btn}>Archive</button>{p.open && <div style={{ position: 'absolute', inset: 0 }} />}</div> }),
  proof('unreachable by long title', { props: { t: text.title({ max: 40, profiles: ['words'] }) }, widths: w,
    render: (p) => <div style={{ display: 'flex' }}><h3 style={{ flex: 'none', margin: 0, font: '16px sans-serif' }}>{p.t}</h3><button style={{ ...btn, flex: 'none' }} aria-label="Close"><svg width="16" height="16" /></button></div> }),
  proof('keyboard', { props: { n: oneOf(1) }, widths: w, render: () => <div onClick={noop} style={{ cursor: 'pointer' }}>Open</div> }),
  proof('keyboard without a cursor', { props: { n: oneOf(1) }, widths: w, render: () => <Fold /> }),
  proof('focus', { props: { n: oneOf(1) }, widths: w, render: () => <button style={{ ...btn, outline: 'none' }}>Archive</button> }),
  proof('shifted', { props: { n: oneOf(1) }, widths: w, render: () => <Shift /> }),
  proof('threw', { props: { n: int(0, 5) }, widths: w, render: (p) => <p>{[1, 2, 3, 4].slice(p.n)[0].toFixed()}</p> }),
  proof('leaked', { props: { total: int(0, 3) }, widths: w, render: (p) => <p>{(100 / p.total) * 0}%</p> }),
  proof('missing', { props: { t: label, hint: label }, widths: w, render: (p) => <p>{p.t}</p> }),
  proof('stale', { props: { on: bool() }, widths: w, render: (p) => <Stale on={p.on} /> }),
  proof('unstable', { props: { n: oneOf(1) }, widths: w, render: () => <p>{Math.random()}</p> }),
  proof('leaks', { props: { n: oneOf(1) }, widths: w, render: () => <Leaks /> }),
  proof('resized', { props: { loading: bool() }, widths: w, render: (p) => <button style={btn}>{p.loading ? 'Archiving…' : 'Archive'}</button> }),
  proof('spilled after clicks', { props: { n: oneOf(1) }, widths: w, render: () => <Steps /> }),
  proof('threw in a handler', { props: { n: oneOf(1) }, widths: w, render: () => <button style={btn} onClick={() => { throw new Error('no handler'); }}>Archive</button> }),
  proof('clipped at 200%', { props: { n: oneOf(1) }, widths: w, render: () => <div style={{ font: '1rem/1.2 sans-serif', height: 24, overflow: 'hidden' }}>Archive this now</div> }),
  proof('clipped with spacing', { props: { n: oneOf(1) }, widths: w, render: () => <div style={{ font: '16px/1.1 sans-serif', width: 125, overflow: 'hidden', whiteSpace: 'nowrap' }}>Archive this now</div> }),
  proof('contrast in dark mode', { props: { n: oneOf(1) }, widths: w, render: () => <><style>{'.d{background:#fff;color:#333}@media(prefers-color-scheme:dark){.d{background:#111}}'}</style><p className="d">Archive</p></> }),
  proof('custom', { props: { n: int(1, 4) }, widths: w, render: (p) => <ul>{Array.from({ length: p.n }, (_, i) => <li key={i}>x</li>)}</ul>,
    invariants: { 'at most 3 items': (root) => root.querySelectorAll('li').length > 3 && 'too many items' } }),
];
function Fold() { const [o, set] = useState(false); return <div onClick={() => set(!o)}>{o ? 'Close' : 'Open'}</div>; }
function Shift() { const [f, set] = useState(false); return <button style={{ ...btn, borderWidth: f ? 5 : 1 }} onFocus={() => set(true)} onBlur={() => set(false)}>Archive</button>; }
function Stale({ on }: { on: boolean }) { const [v] = useState(on); return <p>{v ? 'On' : 'Off'}</p>; }
function Leaks() { useEffect(() => { window.addEventListener('resize', () => {}); }, []); return <p>x</p>; }
function Steps() {
  const [n, set] = useState(0);
  return <div>{n < 2 && <button style={btn} onClick={() => set(n + 1)}>Next</button>}<button style={btn} onClick={noop}>Other</button>{n === 2 && <div style={{ width: 60, border: '1px solid', whiteSpace: 'nowrap' }}>Everything is done</div>}</div>;
}

// Correct components that use patterns which are easy to mistake for faults.
export const clean = [
  proof('good menu', { props: { label, disabled: bool() }, widths: { min: 240, max: 400 }, render: (p) => <Menu {...p} /> }),
  proof('good field', { props: { label, invalid: bool() }, widths: { min: 240, max: 400 }, render: (p) => <Field {...p} /> }),
  proof('good toggle', { props: { label, checked: bool(), loading: bool() }, widths: { min: 240, max: 400 },
    render: (p) => <label style={{ display: 'flex', gap: 8, position: 'relative', minHeight: 24, alignItems: 'center' }}><input type="checkbox" checked={p.checked} onChange={noop} aria-busy={p.loading} />{p.label}</label> }),
  proof('good idle handler', { props: { label }, widths: w, render: (p) => <div onClick={noop}>{p.label}</div> }),
  proof('good scroll arrows', { props: { label }, widths: w, render: (p) => <div style={{ display: 'flex' }}><div onClick={noop} style={{ cursor: 'pointer' }}>›</div><div role="tablist"><button role="tab" style={btn}>{p.label}</button></div></div> }),
  proof('good floating label', { props: { label }, widths: w, render: (p) => <Floating label={p.label} /> }),
];
function Floating({ label }: { label: string }) {
  const [f, set] = useState(false);
  return <div style={{ position: 'relative', paddingTop: 20 }}><label htmlFor="fl" style={{ position: 'absolute', top: f ? 0 : 26, left: 8 }}>{label}</label><input id="fl" style={btn} onFocus={() => set(true)} onBlur={() => set(false)} /></div>;
}
function Menu({ label, disabled }: { label: string; disabled: boolean }) {
  const [open, set] = useState(false), ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const ctl = new AbortController();
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') set(false); }, { signal: ctl.signal });
    const t = setInterval(noop, 1000);
    return () => { ctl.abort(); clearInterval(t); };
  }, [open]);
  const body: ReactNode = <div ref={ref} role="menu" aria-label="Actions" style={{ position: 'absolute', top: 60, left: 0, background: '#fff', border: '1px solid #333' }}><button role="menuitem" style={btn} onClick={() => set(false)}>Rename</button></div>;
  return <div><button style={{ ...btn, minWidth: 120 }} disabled={disabled} aria-expanded={open} aria-haspopup="menu" onClick={() => set(!open)}>{label}</button>{open && createPortal(body, document.body)}</div>;
}
function Field({ label, invalid }: { label: string; invalid: boolean }) {
  return <label style={{ display: 'grid', gap: 4 }}>{label}<input style={{ ...btn, background: '#fff', width: '100%', boxSizing: 'border-box' }} aria-invalid={invalid} defaultValue="Ada" /></label>;
}
