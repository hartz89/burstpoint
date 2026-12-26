import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { chromium, type Browser, type Page } from 'playwright';

let browser: Browser, page: Page;
before(async () => {
  const js = await build({ entryPoints: ['src/checks.ts'], bundle: true, write: false, format: 'iife', globalName: 'checks' });
  browser = await chromium.launch();
  page = await browser.newPage();
  await page.setContent('<style>body{margin:0;font:16px/1.4 sans-serif}#s{width:200px}*{box-sizing:border-box}</style><div id=s></div>');
  await page.addScriptTag({ content: js.outputFiles[0].text });
});
after(() => browser.close());

const LONG = 'Quarterly revenue review for the regional operations team';
const TOKEN = 'inv_9f3kQ27xLmB84tRzW0aYcEu5HsPd6VnJ';
const kinds = (html: string) => page.evaluate((h) => {
  const s = document.getElementById('s')!;
  s.innerHTML = h;
  return [...new Set((window as any).checks.check(s).map((v: any) => v.kind))].sort().join() as string;
}, html);

const cases: [name: string, html: string, expected: string][] = [
  // Real faults
  ['nowrap text cut by overflow hidden', `<div style="overflow:hidden;white-space:nowrap">${LONG}</div>`, 'clipped'],
  ['lines cut by a fixed height', `<div style="overflow:hidden;height:22px">${LONG}</div>`, 'clipped'],
  ['cut by a grandparent', `<div style="overflow:hidden"><p style="width:160px;white-space:nowrap">${LONG}</p></div>`, 'clipped'],
  ['cut by overflow clip', `<div style="overflow:clip;white-space:nowrap">${LONG}</div>`, 'clipped'],
  ['cut inside a flex row', `<div style="display:flex;overflow:hidden"><b>${TOKEN}</b><i>x</i></div>`, 'clipped'],
  ['word wider than its button', `<button style="width:90px;background:#06c;color:#fff;white-space:nowrap">Download everything</button>`, 'spilled'],
  ['text below a fixed-height card', `<div style="height:30px;border:1px solid #000">${LONG}</div>`, 'spilled'],
  ['long token leaves the component', `<p>${TOKEN}</p>`, 'escaped'],
  ['flex item pushed out', `<div style="display:flex"><span style="white-space:nowrap">${LONG}</span><b>$42</b></div>`, 'escaped'],
  ['text over the next paragraph', `<h3 style="height:22px;margin:0">${LONG}</h3><p style="margin:0">Next paragraph here</p>`, 'collided'],
  ['one letter per line', `<div style="display:flex"><span style="overflow-wrap:anywhere;width:14px">International</span></div>`, 'crushed'],
  ['right-to-left text leaves on the left', `<p dir="rtl" style="white-space:nowrap">مراجعة الإيرادات الفصلية لفريق العمليات الإقليمية</p>`, 'escaped'],
  ['button under a layer', `<div style="position:relative"><button>Save</button><i style="position:absolute;inset:0"></i></div>`, 'unreachable'],
  ['button pushed out', `<div style="display:flex"><div style="flex:none;width:220px;height:9px"></div><button>x</button></div>`, 'escaped,unreachable'],
  // Deliberate, and reported as such
  ['ellipsis', `<div style="overflow:hidden;white-space:nowrap;text-overflow:ellipsis">${LONG}</div>`, 'truncated'],
  ['ellipsis beside other text', `<div style="display:flex"><span style="min-width:0;overflow:hidden;white-space:nowrap;text-overflow:ellipsis">${LONG}</span><b>$42</b></div>`, 'truncated'],
  ['line clamp', `<div style="display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden">${LONG} ${LONG}</div>`, 'truncated'],
  // Must stay silent
  ['text that wraps', `<div style="border:1px solid">${LONG}</div>`, ''],
  ['horizontal scroller', `<div style="overflow-x:auto;white-space:nowrap">${LONG}</div>`, ''],
  ['code block that scrolls inside a hidden card', `<div style="overflow:hidden"><pre style="overflow:auto">${LONG}${LONG}</pre></div>`, ''],
  ['vertical scroller', `<div style="overflow-y:auto;height:30px;border:1px solid">${LONG}</div>`, ''],
  ['screen reader text', `<span style="position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap">${LONG}</span>`, ''],
  ['tight line height', `<div style="overflow:hidden;line-height:1;font-size:32px">Tight gypsy</div>`, ''],
  ['tight headings stacked', `<h2 style="line-height:1;margin:0">Agile gypsy</h2><h2 style="line-height:1;margin:0">Tall blind</h2>`, ''],
  ['badge on a corner', `<div style="position:relative;width:40px;height:40px;background:#eee"><span style="position:absolute;top:-8px;right:-14px;background:#c00;border-radius:9px;padding:0 5px">99+</span></div>`, ''],
  ['text over an image caption overlay', `<div style="position:relative;height:60px;background:#333"><p style="margin:0">Under</p><p style="position:absolute;top:0;left:0;margin:0">Over</p></div>`, ''],
  ['tooltip wider than its anchor', `<div style="position:relative;width:60px;border:1px solid"><span style="position:absolute;top:30px;white-space:nowrap">A short tip</span></div>`, ''],
  ['hidden panel', `<div style="visibility:hidden;white-space:nowrap">${LONG}</div>`, ''],
  ['transparent label', `<div style="opacity:0;white-space:nowrap">${LONG}</div>`, ''],
  ['collapsed accordion', `<div style="display:none">${LONG}</div>`, ''],
  ['white box on white', `<div style="background:#fff;height:22px">${LONG}</div>`, ''],
  ['underlined tab', `<div style="border-bottom:1px solid;width:40px"><span style="white-space:nowrap">Settings</span></div>`, ''],
  ['inline code that wraps', `<p>${LONG} <code style="background:#eee">npm run build --watch</code></p>`, ''],
  ['vertical writing', `<div style="writing-mode:vertical-rl;height:120px">International</div>`, ''],
  ['positioned child ignores an unpositioned clipper', `<div style="position:relative"><div style="overflow:hidden;height:20px"><span style="position:absolute;top:24px">Menu item</span></div></div>`, ''],
  ['strip that script slides', `<div style="overflow:hidden"><div style="display:flex;transform:translate(0)"><button>${LONG}</button><button>Second</button><button style="flex:none;width:90px">Third</button></div></div>`, ''],
  ['marked as ignored', `<div data-burstpoint-ignore style="overflow:hidden;white-space:nowrap">${LONG}</div>`, ''],
];
for (const [name, html, expected] of cases) test(`${expected || 'silent'}: ${name}`, async () => assert.equal(await kinds(html), expected));
