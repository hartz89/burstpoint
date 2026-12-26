/** The panel over your running app. Framework-free, in a shadow root, and only ever loaded in development. */
import { check, leaked, type Violation } from '../checks.ts';
import { rules } from '../rules.ts';
import { access, mouseOnly, type Found } from '../sweep.ts';
import { layoutName } from '../breakpoints.ts';
import { answer, everywhere, isProbe, type Everywhere, type Slim } from './probe.ts';
import { fixes, groups, grow, measureGroup, scan, spare, texts, wear, type Fix, type Room } from './measure.ts';

const CSS = `
:host{all:initial}*{box-sizing:border-box;margin:0}
.l{position:fixed;inset:0;pointer-events:none;z-index:2147483646;font:14px/1.45 system-ui,sans-serif;color:#10131a}
button,input{font:inherit;color:inherit}
.c{position:absolute;pointer-events:auto;cursor:pointer;border:0;padding:0 5px;height:18px;font:600 12px/18px system-ui,sans-serif;background:#fff;color:#0b4f8a;box-shadow:0 0 0 1px #0b4f8a;white-space:nowrap}
.c.bad{background:#c1121f;color:#fff;box-shadow:0 0 0 1px #fff}
.c:focus-visible,.b button:focus-visible,.p button:focus-visible,input:focus-visible{outline:3px solid #0b4f8a;outline-offset:2px}
.o{position:absolute;outline:2px solid #c1121f;outline-offset:1px}
.b,.p{pointer-events:auto;position:absolute;background:#fff;box-shadow:0 0 0 1px #10131a,0 8px 28px #0003}
.b{left:50%;transform:translateX(-50%);bottom:14px;display:flex;align-items:center;gap:14px;padding:6px 6px 6px 14px;max-width:calc(100% - 20px)}
.b label{display:flex;align-items:center;gap:8px;white-space:nowrap}.b input{width:min(180px,26vw);accent-color:#c1121f;height:32px}
.b output{min-width:38px;font-variant-numeric:tabular-nums}
.b button,.p button{border:1px solid #10131a;background:#fff;min-height:32px;padding:3px 12px;cursor:pointer}
.b button:hover,.p button:hover{background:#e3edf6}.b .x{border:0;padding:3px 10px;font-size:18px;line-height:1}
.b strong,.b>span{white-space:nowrap}.b strong.bad{color:#c1121f}
.p{width:360px;max-width:calc(100% - 20px);max-height:min(560px,calc(100% - 90px));overflow:auto;padding:16px;display:grid;gap:12px;overflow-wrap:anywhere}
.p h2{font-size:17px;line-height:1.25;padding-right:28px}.p .x{position:absolute;top:8px;right:8px;border:0;font-size:20px;line-height:1;width:32px}
.p input{width:100%;accent-color:#c1121f}.p pre{font:13px/1.5 ui-monospace,Menlo,monospace;white-space:pre-wrap;background:#f0f4f8;padding:8px 10px}
.p .r{display:flex;gap:8px;flex-wrap:wrap}.p button[aria-pressed=true]{background:#0b4f8a;color:#fff}.d{color:#565d6c;font-size:13px}.bad{color:#c1121f}.ok{color:#0b4f8a}
.p table{border-collapse:collapse;width:100%}.p th{text-align:left;font-weight:400}.p th,.p td{padding:3px 0;border-top:1px solid #e6e8ec}.p td{text-align:right;font-weight:600}.b button{white-space:nowrap}.b button:disabled{cursor:progress;opacity:.75}
section{border-top:1px solid #d5d8de;padding-top:12px;display:grid;gap:8px}
@media(max-width:760px){.b{flex-wrap:wrap;justify-content:center;width:calc(100% - 20px);gap:4px 10px;padding:6px 34px 6px 10px}.b .x{position:absolute;top:6px;right:2px}.p{bottom:104px!important}}
@media(max-width:640px){.b label span{display:none}.b{gap:8px;font-size:13px}.b input{width:20vw}.p{left:10px!important;right:10px;width:auto;top:auto!important;bottom:68px;max-height:46%}}`;
const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = ''): HTMLElementTagNameMap[K] => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
const button = (label: string, go: () => void) => { const b = el('button', '', label); b.type = 'button'; b.onclick = go; return b; };

export type Options = { open?: boolean; editor?: boolean; /** Where to load axe-core from, for the accessibility rules. */ axe?: string };

export function start({ open = false, editor = false, axe }: Options = {}) {
  if (isProbe()) { if (!(window as any).__burstpointProbe) { (window as any).__burstpointProbe = true; answer(); } return; }
  if ((window as any).burstpoint) return (window as any).burstpoint;
  const host = el('div'); host.dataset.burstpoint = '';
  const root = host.attachShadow({ mode: 'open' }), style = el('style'); style.textContent = CSS;
  const layer = el('div', 'l'), marks = el('div'), chips = el('div'), bar = el('div', 'b'), panel = el('div', 'p');
  panel.hidden = true; panel.style.display = 'none';
  panel.setAttribute('role', 'dialog'); panel.setAttribute('aria-label', 'Text room');
  layer.append(marks, chips, panel, bar); root.append(style, layer);

  let on = false, growth = 0, busy = 0, rooms = new Map<string, Room>(), cache = new Map<string, Room>(), shown: { room: Room; chip: HTMLButtonElement }[] = [];
  let current: { room: Room; undo: (() => void) | null; was: string } | null = null;
  let wide: Everywhere | null = null, probing = false, note = '';
  let others: { f: Found; chip: HTMLButtonElement }[] = [], detail = false;
  const stretched = new Map<Text, { was: string; set: string }>();

  // ---- Measuring, a slice at a time ----
  const watch = new MutationObserver((list) => { if (list.some((m) => !host.contains(m.target))) later(); });
  /** Our own edits are undone before anyone sees them, so they are not news. */
  const quietly = <T,>(f: () => T): T => {
    const y = [scrollX, scrollY];
    if (on) changedMeanwhile(watch.takeRecords());
    host.style.display = 'none';
    try { return f(); } finally { host.style.display = ''; if (scrollX !== y[0] || scrollY !== y[1]) scrollTo(y[0], y[1]); watch.takeRecords(); }
  };
  const changedMeanwhile = (l: MutationRecord[]) => { if (l.some((m) => !host.contains(m.target))) later(); };
  let timer = 0;
  const later = () => { if (probing) return; clearTimeout(timer); timer = window.setTimeout(refresh, 350); };
  function refresh() {
    if (!on || growth || current || detail) return;
    const run = ++busy, todo = quietly(() => groups()), next = new Map<string, Room>();
    const slice = () => {
      if (run !== busy || !on || growth || current || detail) return;
      const end = performance.now() + 12;
      while (todo.length && performance.now() < end) {
        const g = todo.shift()!;
        const key = `${g.origin.id}|${innerWidth}|${g.nodes.map((n) => n.data).join('|').slice(0, 400)}`;
        const old = cache.get(key), r = old?.node.isConnected ? old : quietly(() => measureGroup(g));
        if (r) { cache.set(key, r); next.set(g.origin.id, r); }
      }
      if (todo.length) { status(`Measuring, ${todo.length} to go`); setTimeout(slice, 0); return; }
      rooms = next; if (cache.size > 3000) cache = new Map();
      draw();
      void rest(run);
    };
    slice();
  }

  // ---- The other invariants, as the page is now ----
  let loading: Promise<unknown> | null = null;
  async function rest(run: number) {
    const found: Found[] = quietly(() => [...check(document.body, { l: 0, t: 0, r: document.documentElement.clientWidth, b: 1e9 }).filter((v) => v.kind === 'unreachable' && !/covered/.test(v.detail)), ...leaked(document.querySelector('body > :not([data-burstpoint])') ?? document.body, '')]
      .map((v: Violation) => ({ rule: v.kind as Found['rule'], el: v.el, detail: v.detail, node: at(v.rect) })));
    found.push(...await mouseOnly(document.body, false));
    if (axe) {
      loading ??= new Promise((r) => { const s = document.createElement('script'); s.src = axe; s.onload = s.onerror = r; document.head.append(s); });
      await loading;
      if ('axe' in window && run === busy && on && !growth && !current) for (const e of document.body.children) if (e !== host && !/^(SCRIPT|STYLE)$/.test(e.tagName)) found.push(...await access(e as HTMLElement).catch(() => []));
    }
    if (run !== busy || !on || growth || current) return;
    // One mark for each kind of fault, however many rows repeat it.
    const seen = new Set<string>();
    others = found.filter((f) => { const k = f.rule + (f.key ?? f.el); return f.node?.isConnected && !seen.has(k) && !!seen.add(k); }).map((f) => {
      const chip = button('!', () => explain(f)); chip.className = 'c bad'; chip.title = `${rules[f.rule][1]}: ${f.detail}`; chip.setAttribute('aria-label', chip.title);
      return { f, chip };
    });
    draw();
  }
  const at = (r: number[]) => document.elementsFromPoint(r[0] + r[2] / 2, r[1] + r[3] / 2).find((e) => e !== host) ?? document.elementFromPoint(Math.max(0, Math.min(innerWidth - 1, r[0])), r[1]);
  function explain(f: Found) {
    leave(); detail = true;
    const r = f.node!.getBoundingClientRect(), x = button('×', leave), row = el('div', 'r'); x.className = 'x'; x.setAttribute('aria-label', 'Close');
    outline([{ kind: f.rule, rect: [r.left, r.top, r.width, r.height] }]);
    panel.replaceChildren(x, el('h2', '', rules[f.rule][1]), el('p', '', `Not here: ${f.detail}.`), el('p', 'd', f.el));
    if (f.hint) panel.append(el('pre', '', f.hint));
    if (f.hint) row.append(copy('Copy', f.hint));
    row.append(copy('Copy for a coding agent', `“${rules[f.rule][1]}” does not hold for ${f.el}${f.node!.textContent?.trim() ? ` (“${f.node!.textContent.trim().slice(0, 40)}”)` : ''}: ${f.detail}.${f.hint ? ` The closest color that passes is ${f.hint}.` : ''}`));
    panel.append(row); panel.style.display = ''; beside(r); place(); x.focus({ preventScroll: true });
  }
  /** On the other half of the window, so that it hides neither the text nor what the text runs into. */
  function beside(b: DOMRect) {
    const w = Math.min(360, innerWidth - 20);
    panel.style.left = ((b.left + b.right) / 2 < innerWidth / 2 ? innerWidth - w - 14 : 14) + 'px';
    panel.style.top = Math.max(10, Math.min(innerHeight - panel.offsetHeight - 76, b.top - 20)) + 'px';
  }

  // ---- Drawing ----
  /** The tightest result among some widths. */
  const least = (l: { w: number; room: Slim }[]) => l.reduce((a, b) => (b.room.fault && (!a.room.fault || b.room.holds - b.room.text.length < a.room.holds - a.room.text.length) ? b : a));
  /** Tight at another width, and tighter than here. */
  const elsewhere = (r: Room) => {
    const l = wide?.at.get(r.origin.id); if (!l) return null;
    const m = least(l), n = m.room.holds - m.room.text.length;
    return m.room.fault && (!r.fault || n < spare(r)) ? { w: m.w, n, room: m.room } : null;
  };
  const status = (s: string, bad = false) => { count.textContent = s; count.className = bad ? 'bad' : ''; };
  const tight = () => [...rooms.values()].filter((r) => r.fault || elsewhere(r)).sort((a, b) => (a.fault ? spare(a) : 1e3) - (b.fault ? spare(b) : 1e3));
  function draw() {
    const list = tight();
    shown = list.map((room) => {
      const far = elsewhere(room), n = far ? far.n : spare(room); // “+6”: six more characters fit
      const chip = button((n < 0 ? 'breaks' : `+${n}`) + (far ? ` at ${far.w}px` : n < 0 ? ' now' : ''), () => inspect(room));
      chip.className = 'c' + (n <= Math.max(2, room.text.length * 0.2) ? ' bad' : '');
      const what = room.origin.component ? `${room.origin.component}${room.origin.prop ? '.' + room.origin.prop : ''}` : `“${room.text.slice(0, 30)}”`;
      chip.title = `${what}: room for ${Math.max(0, n)} more character${n === 1 ? "" : "s"}${far ? `, in a window ${far.w}px wide` : ''}`;
      chip.setAttribute('aria-label', chip.title);
      return { room, chip };
    });
    chips.replaceChildren(...shown.map((s) => s.chip), ...others.map((o) => o.chip));
    status(!rooms.size ? 'Looking for text' : list.length ? `${list.length} of ${rooms.size} texts are tight${wide ? ' at some width' : ''}` : `All ${rooms.size} texts have room${wide ? ' at every width' : ''}`);
    if (note) status(note, true);
    more.textContent = others.length ? `${others.length} other fault${others.length > 1 ? 's' : ''}` : '';
    place();
  }
  const range = document.createRange();
  const box = (n: Text) => { range.selectNodeContents(n); return range.getBoundingClientRect(); };
  function place() {
    const taken: [number, number, number][] = [];
    const spots = [...shown.map(({ room, chip }) => ({ chip, p: room.node.parentElement, r: room.node.isConnected ? box(room.node) : null })), ...others.map(({ f, chip }) => ({ chip, p: f.node!, r: f.node!.isConnected ? f.node!.getBoundingClientRect() : null }))];
    for (const { chip, p, r } of spots) {
      let ok = !!r && r.width > 0 && r.bottom > 0 && r.top < innerHeight && !growth && !current && !detail && !!p;
      if (ok) {
        // Not over text that is itself under a menu or a dialog.
        const top = document.elementFromPoint(Math.min(innerWidth - 2, Math.max(1, r!.left + 2)), r!.top + r!.height / 2);
        ok = !top || top === host || p!.contains(top) || top.contains(p!);
      }
      chip.style.display = ok ? '' : 'none';
      if (!ok) continue;
      const across = chip.offsetWidth;
      let x = Math.max(0, Math.min(document.documentElement.clientWidth - across - 2, r!.right + 3)), y = Math.max(0, r!.top - 9);
      while (taken.some(([a, b, c]) => a < x + across && x < a + c && Math.abs(b - y) < 17)) y += 18;
      taken.push([x, y, across]);
      chip.style.left = x + 'px'; chip.style.top = y + 'px';
    }
  }
  function outline(faults: { rect: [number, number, number, number]; kind: string }[]) {
    marks.replaceChildren(...faults.filter((f) => f.kind !== 'truncated' && f.rect[2]).slice(0, 200).map((f) => { const d = el('div', 'o'); Object.assign(d.style, { left: f.rect[0] + 'px', top: f.rect[1] + 'px', width: f.rect[2] + 'px', height: f.rect[3] + 'px' }); return d; }));
  }
  const look = (scope: HTMLElement) => quietly(() => check(scope, { l: 0, t: 0, r: document.documentElement.clientWidth, b: 1e9 }));

  // ---- Stretch everything ----
  function stretch() {
    const before = quietly(() => {
      for (const [n, s] of stretched) if (n.isConnected && n.data === s.set) n.data = s.was; // if the app changed it since, leave it
      stretched.clear();
      const known = new Set(check(document.body, { l: 0, t: 0, r: document.documentElement.clientWidth, b: 1e9 }).map((v) => v.kind + v.el + v.detail));
      if (growth) for (const n of texts()) {
        const t = n.data.trim(), set = n.data.replace(t, () => grow(t, Math.round(t.length * (1 + growth / 100))));
        stretched.set(n, { was: n.data, set }); n.data = set;
      }
      return known;
    });
    if (!growth) { outline([]); refresh(); draw(); return; }
    const faults = look(document.body).filter((v) => v.kind !== 'truncated' && !before.has(v.kind + v.el + v.detail));
    outline(faults); place();
    status(faults.length ? `${faults.length} break` : 'Nothing breaks', faults.length > 0);
  }

  // ---- One text ----
  function leave() {
    if (detail) { detail = false; panel.style.display = 'none'; outline([]); later(); place(); }
    if (!current) return;
    const c = current; current = null;
    c.undo?.();
    quietly(() => { if (c.room.node.isConnected) c.room.node.data = c.was; });
    panel.style.display = 'none'; outline([]); later(); place();
  }
  function inspect(room: Room) {
    leave();
    const { node, origin: o, text } = room, was = node.data, n = spare(room);
    const found: Fix[] = room.fault ? quietly(() => fixes(room)) : [];
    current = { room, undo: null, was };
    const me = current;
    const title = el('h2', '', o.component ? `${o.component}${o.prop ? ' · ' + o.prop : ''}` : `“${text.slice(0, 40)}”`);
    const say = el('p', '', !room.fault ? `Has ${text.length} character${text.length > 1 ? 's' : ''}, and room for all it should hold at this width.` : n < 0 ? `This is broken now: ${room.fault!.detail}.` : `Has ${text.length} character${text.length > 1 ? 's' : ''}, and room for ${n} more. Then ${room.fault!.detail}.`);
    const why = el('p', 'd', (o.kind === 'data' ? 'Comes from data, so it can be any length.' : 'Fixed copy. Translation makes text this short up to twice as long.') + (room.count > 1 ? ` Used ${room.count} times on this page.` : ''));
    if (o.kind === 'copy' && text.length > 20) why.textContent = why.textContent!.replace('makes text this short up to twice as long', `adds about ${Math.round((room.wants / text.length - 1) * 100)}% to text of this length`);
    const slide = el('input'); Object.assign(slide, { type: 'range', min: String(text.length), max: String(Math.max(room.wants, text.length + 1)), value: String(room.fault ? Math.max(room.holds + 1, text.length) : room.wants) }); slide.setAttribute('aria-label', 'Length');
    const verdict = el('p');
    const update = () => {
      quietly(() => { if (node.isConnected) node.data = was.replace(text, () => grow(text, +slide.value)); });
      const f = look(document.body).filter((v) => v.node === node && v.kind !== 'truncated' || (v.kind !== 'truncated' && node.parentElement && near(v.rect)));
      outline(f);
      verdict.textContent = `${slide.value} characters: ${f.length ? f[0].detail : 'fits'}`; verdict.className = f.length ? 'bad' : 'ok';
    };
    const near = (r: number[]) => { const b = box(node); return r[0] < b.right + 200 && r[0] + r[2] > b.left - 200 && r[1] < b.bottom + 60 && r[1] + r[3] > b.top - 60; };
    slide.oninput = update;
    const x = button('×', leave); x.className = 'x'; x.setAttribute('aria-label', 'Close');
    panel.replaceChildren(x, title, say, why, slide, verdict, ...byWidth(room));
    for (const fix of found) {
      const s = el('section'), pre = el('pre', '', fix.tailwind ?? fix.text), r = el('div', 'r');
      const t = button(`Try: ${fix.label.toLowerCase()}`, () => {
        const was = t.getAttribute('aria-pressed') === 'true';
        me.undo?.(); me.undo = null;
        panel.querySelectorAll('[aria-pressed]').forEach((b) => b.setAttribute('aria-pressed', 'false'));
        if (!was) { me.undo = quietly(() => wear(fix)); t.setAttribute('aria-pressed', 'true'); if (+slide.value <= room.holds) slide.value = slide.max; }
        update();
      });
      t.setAttribute('aria-pressed', 'false');
      r.append(t, copy('Copy', fix.tailwind ?? fix.text)); s.append(pre, r); panel.append(s);
    }
    if (room.fault && !found.length) panel.append(el('p', 'd', 'No small CSS change fixed this at every length without moving something else.'));
    const s = el('section'), r = el('div', 'r');
    if (o.file && editor) r.append(button('Open file', () => { void fetch(`/__open-in-editor?file=${encodeURIComponent(o.file!.replace(/^\//, ''))}`); }));
    r.append(copy('Copy for a coding agent', brief(room, found)));
    if (o.file && o.component) r.append(copy('Copy test command', `npx burstpoint init ${o.file.replace(/^\//, '')} --export ${o.component}`));
    s.append(r); panel.append(s);
    panel.style.display = '';
    update();
    const b = box(node);
    beside(b);
    if (b.top < 0 || b.bottom > innerHeight) node.parentElement?.scrollIntoView({ block: 'center' });
    slide.focus({ preventScroll: true });
    place();
  }
  function byWidth(room: Room): HTMLElement[] {
    const l = wide?.at.get(room.origin.id);
    if (!wide || !l) return [];
    const t = el('table'), far = elsewhere(room);
    t.append(...wide.layouts.map((y) => {
      const r = el('tr'), mine = l.filter((x) => x.w >= y.from && x.w <= y.to), m = mine.length ? least(mine) : null, n = m ? m.room.holds - m.room.text.length : 0;
      const c = el('td', m?.room.fault && n <= 2 ? 'bad' : '', !m ? 'not shown' : !m.room.fault ? 'fits' : n < 0 ? 'broken' : `+${n}${wide!.layouts.length > 1 ? ` at ${m.w}px` : ''}`);
      r.append(el('th', '', layoutName(y, wide!.layouts)), c); return r;
    }));
    const s = el('section'); s.append(el('strong', '', 'By window width'), t);
    if (far) s.append(el('p', 'd', `Tightest at ${far.w}px, where ${far.room.fault!.detail}. Make the window that wide to try fixes there.`));
    return [s];
  }
  async function probe() {
    if (probing || !on) return;
    leave(); probing = true; note = ''; all.disabled = true;
    try {
      // Kept outside the panel's own layer, which is hidden each time something is measured.
      const r = await everywhere(document.documentElement, (s) => { all.textContent = s; }, () => !on);
      if (r) { wide = r; if (r.unread) note = ''; }
    } catch (e) { note = `Could not measure other widths: ${(e as Error).message}`; }
    probing = false; all.disabled = false; all.textContent = wide ? 'Measure every width again' : 'Measure every width';
    if (on) { draw(); later(); }
  }
  const copy = (label: string, text: string) => { const b = button(label, () => { navigator.clipboard.writeText(text).then(() => { b.textContent = 'Copied'; setTimeout(() => { b.textContent = label; }, 1200); }, () => { b.textContent = 'Could not copy'; }); }); return b; };
  const far = (r: Room) => { const f = elsewhere(r); return f ? ` It is tightest in a ${f.w}px wide window, where it breaks at ${f.room.holds + 1} characters: ${f.room.fault!.detail} (${f.room.fault!.el}).` : ''; };
  const brief = (r: Room, f: Fix[]) => `${r.origin.component ? `In the ${r.origin.component} component${r.origin.file ? ` (${r.origin.file.replace(/^\//, '')})` : ''}, ` : ''}${r.origin.prop ? `\`${r.origin.prop}\`` : `the text “${r.text}”`} ${r.fault ? `breaks the layout at ${r.holds + 1} characters, in a ${innerWidth}px wide window: ${r.fault.detail} (${r.fault.el})` : 'fits at this width'}. It should hold ${r.wants}.${far(r)}${f.length ? `\n\nThese CSS changes were tried in the browser, and each fixed it without moving anything else:\n\n${f.map((x) => `${x.label}:\n${x.text}${x.tailwind ? `\nIn Tailwind: ${x.tailwind}` : ''}`).join('\n\n')}` : ''}`;

  // ---- Controls ----
  const count = el('strong'), more = el('span', 'bad'), label = el('label'), slider = el('input'), out = el('output', '', '0%');
  count.setAttribute('role', 'status');
  Object.assign(slider, { type: 'range', min: '0', max: '200', step: '5', value: '0' }); slider.setAttribute('aria-label', 'Make all text longer');
  label.append(el('span', '', 'Make all text longer'), slider, out);
  slider.oninput = () => { leave(); growth = +slider.value; out.textContent = `+${growth}%`; stretch(); };
  const close = button('×', () => toggle(false)); close.className = 'x'; close.setAttribute('aria-label', 'Close burstpoint');
  const all = button('Measure every width', () => { void probe(); });
  const launch = button('Check text room', () => toggle(true));
  const settle = () => { if (current) return; if (growth) { stretch(); return; } place(); later(); };

  function toggle(want = !on) {
    if (want === on && bar.childElementCount) return;
    leave();
    if (!want && growth) { growth = 0; slider.value = '0'; out.textContent = '0%'; stretch(); }
    on = want; busy++;
    try { sessionStorage.setItem('burstpoint', on ? '1' : ''); } catch {}
    bar.replaceChildren(...(on ? [count, more, label, all, close] : [launch]));
    bar.style.cssText = on ? '' : 'left:auto;right:12px;transform:none;padding:0;box-shadow:0 2px 10px #0003';
    if (on) { watch.observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['class', 'open', 'hidden'] }); refresh(); }
    else { watch.disconnect(); chips.replaceChildren(); outline([]); }
  }
  addEventListener('scroll', () => { if (on) { place(); if (growth) outline([]); } }, { capture: true, passive: true });
  addEventListener('resize', () => { if (on) settle(); });
  addEventListener('keydown', (e) => {
    if (e.altKey && e.shiftKey && e.code === 'KeyT') { e.preventDefault(); toggle(); }
    else if (e.key === 'Escape' && (current || detail)) { e.stopPropagation(); leave(); }
  }, true);
  document.body.append(host);
  let saved = false; try { saved = sessionStorage.getItem('burstpoint') === '1'; } catch {}
  toggle(open || saved);
  return ((window as any).burstpoint = { open: () => toggle(true), close: () => toggle(false), scan: () => quietly(scan), get rooms() { return [...rooms.values()]; }, get layouts() { return wide?.layouts ?? null; }, probe, get faults() { return others.map((o) => o.f); }, inspect });
}
