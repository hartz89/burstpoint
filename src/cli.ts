import { parseArgs } from 'node:util';
import { existsSync, globSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { cpus } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { run, weakest, holds, broken, type Result, type Run } from './run.ts';
import { compare, toLock, type Lock } from './lock.ts';
import { rules, conditions, type RuleId } from './rules.ts';
import { report } from './report.ts';

const HELP = `burstpoint <url> [more urls]      measure every text on running pages. No setup needed
  --widths 360,768,1280            window widths to try (default: both sides of each breakpoint)

burstpoint [files or folders]     check components described in *.proof.tsx files
burstpoint init <Component.tsx>   draft a spec from the component's prop types

  --update          accept what is there now, and save it in burstpoint.lock.json
  --report <dir>    where to write the report (default .burstpoint)
  --json            print results as JSON
  --runs <n>        random combinations to try per component (default 300)
  --seed <n>        seed for those combinations (default 1)
  --workers <n>     browser tabs to use

Without a lock file, exits 1 if a component breaks any invariant.
With one, exits 1 only if a component breaks something new, or holds less text than it did.`;

const tty = process.stdout.isTTY && !process.env.NO_COLOR;
const paint = (n: number) => (s: string) => (tty ? `\x1b[${n}m${s}\x1b[0m` : s);
const red = paint(31), green = paint(32), dim = paint(2), bold = paint(1);

export const patchText = (patch: { el?: string; css: Record<string, string> }[]) =>
  patch.map((p) => `${p.el} { ${Object.entries(p.css).map(([k, v]) => `${k}: ${v}`).join('; ')} }`).join('  ');

export function print(r: Result): string {
  const bad = broken(r), tried = Object.keys(r.cases).length;
  const out = [`${holds(r) ? green('✓') : red('✗')} ${bold(r.name)} ${dim(`${r.file} · ${r.breakpoints.length ? `layout changes at ${r.breakpoints.join(', ')}px · ` : ''}${tried - bad.filter((b) => r.cases[b]).length} of ${tried} invariants hold`)}`];
  for (const t of r.texts) {
    const k = weakest(t), f = k.cell.fail;
    if (k.cap >= t.max || !f) continue;
    out.push(`    ${red(rules[f.kind as RuleId]?.[1] ?? f.kind)}`, k.cap < t.min
      ? `      ${f.detail}, whatever the length of ${t.prop}, at ${k.w}px ${dim(f.el)}`
      : `      ${t.prop} holds ${bold(String(k.cap))} of ${t.max} characters at ${k.w}px (${k.profile}). Then ${f.detail} ${dim(f.el)}`);
    if (t.fix) out.push(`      ${green('fix')} ${patchText(t.fix.patch)} ${dim(`→ holds ${t.fix.after}${t.fix.restyles ? ', but changes how normal content looks' : ''}`)}`);
  }
  let last = '';
  for (const f of r.faults) {
    if (f.rule !== last) out.push(`    ${red(rules[(last = f.rule) as RuleId][1])}`);
    const where = f.condition === 'default' || f.condition === 'clicks' ? '' : ` ${conditions[f.condition]}`;
    out.push(`      ${f.detail}${where}${f.when === 'always' ? '' : `, ${f.when}`} ${dim(`${f.el} · ${f.hits}/${f.cases}`)}`);
    if (f.hint) out.push(`      ${green('fix')} ${f.hint}`);
  }
  return out.join('\n');
}

export async function main(argv: string[], cwd = process.cwd()): Promise<number> {
  // Two tabs per core: a tab mostly waits for the next frame.
  const { values: o, positionals } = parseArgs({ args: argv, allowPositionals: true, options: {
    update: { type: 'boolean' }, report: { type: 'string', default: '.burstpoint' }, json: { type: 'boolean' }, help: { type: 'boolean', short: 'h' },
    runs: { type: 'string', default: '300' }, seed: { type: 'string', default: '1' }, workers: { type: 'string', default: String(Math.min(16, cpus().length * 2)) }, export: { type: 'string' }, widths: { type: 'string' }, wait: { type: 'string', default: '600' },
  } });
  if (o.help) { console.log(HELP); return 0; }
  if (positionals[0] === 'init') {
    if (!positionals[1]) { console.error('Usage: burstpoint init <Component.tsx>'); return 2; }
    const { draft } = await import('./init.ts');
    const file = path.resolve(cwd, positionals[1]), target = file.replace(/\.\w+$/, '.proof.tsx');
    if (existsSync(target)) { console.error(`${path.relative(cwd, target)} already exists`); return 2; }
    const d = draft(file, o.export);
    writeFileSync(target, d.source);
    console.log(`Wrote ${path.relative(cwd, target)}${d.todo.length ? `. Fill in: ${d.todo.join(', ')}` : ''}`);
    return 0;
  }
  if (positionals.some((p) => /^https?:\/\//.test(p))) {
    const { visit } = await import('./visit.ts');
    return visit(positionals, { cwd, widths: o.widths ? o.widths.split(',').map(Number) : null, wait: +o.wait!, json: !!o.json, inject: path.resolve(path.dirname(fileURLToPath(import.meta.url)), 'inject.js') });
  }
  const wanted = positionals.length ? positionals : ['.'];
  const files = [...new Set(wanted.flatMap((p) => {
    const abs = path.resolve(cwd, p);
    if (!existsSync(abs)) throw new Error(`${p} does not exist`);
    return statSync(abs).isDirectory()
      ? globSync('**/*.proof.{tsx,jsx,ts,js}', { cwd: abs, exclude: (f) => /node_modules|^\.git$/.test(String(f)) }).map((f) => path.join(abs, f)) : [abs];
  }))].sort();
  if (!files.length) { console.error('No *.proof.tsx files found. Start with: burstpoint init <Component.tsx>'); return 2; }

  const srcDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../src');
  const res: Run = await run(files, { cwd, srcDir, workers: +o.workers!, runs: +o.runs!, seed: +o.seed!, log: o.json ? undefined : (s) => console.log(dim(s)) });
  const dir = path.resolve(cwd, o.report!);
  mkdirSync(dir, { recursive: true });
  for (const [name, body] of Object.entries(report(res))) writeFileSync(path.join(dir, name), body);

  const lockFile = path.join(cwd, 'burstpoint.lock.json'), now = toLock(res);
  if (o.json) console.log(JSON.stringify({ ...res, specimens: undefined }, null, 1));
  else console.log('\n' + res.results.map(print).join('\n\n') + `\n\n${dim(`${res.renders.toLocaleString('en')} renders in ${(res.ms / 1000).toFixed(1)}s · Chromium ${res.browser} · report: ${path.relative(cwd, path.join(dir, 'index.html'))}`)}`);

  if (o.update) {
    // Keep entries for components that this run did not cover.
    const old: Lock | null = existsSync(lockFile) ? JSON.parse(readFileSync(lockFile, 'utf8')) : null;
    if (old && old.fingerprint === now.fingerprint && positionals.length) now.components = { ...old.components, ...now.components };
    writeFileSync(lockFile, JSON.stringify(now, null, 1) + '\n');
    console.error('Saved burstpoint.lock.json');
    return 0;
  }
  if (!existsSync(lockFile)) return res.results.every(holds) ? 0 : 1;
  const old: Lock = JSON.parse(readFileSync(lockFile, 'utf8'));
  if (old.fingerprint !== now.fingerprint) {
    console.error('The saved limits were measured with different fonts, so they cannot be compared here. Run in the same image as before, or accept these with --update.');
    return 2;
  }
  const d = compare(old, now);
  // New components have no history, so they must be clean.
  const fresh = res.results.filter((r) => d.added.includes(`${r.file} > ${r.name}`) && !holds(r));
  for (const w of d.worse) console.error(red(`Holds less: `) + `${w.component}, ${w.what}: ${w.was} → ${w.now}`);
  for (const n of d.news) console.error(red('Newly broken: ') + `${n.component}, ${n.fault}`);
  for (const r of fresh) console.error(red(`New component, with faults: `) + r.name);
  if (!d.worse.length && !d.news.length && !fresh.length) console.error(green('Nothing is worse than before.') + (d.better ? ' Some things are better: run --update to lock that in.' : ''));
  return d.worse.length || d.news.length || fresh.length ? 1 : 0;
}
