import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import ts from 'typescript';
import { mkdtempSync, cpSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
// The built command line, plus its JSON output, is what people use, so that is what is tested.
const cli = path.resolve('bin/burstpoint.js');
const work = mkdtempSync(path.resolve('.burstpoint-test-'));
process.on('exit', () => spawnSync('rm', ['-rf', work]));
const burstpoint = (...args: string[]) => spawnSync('node', [cli, ...args], { cwd: work, encoding: 'utf8', timeout: 120000 });

let r: Record<string, any>;
before(() => {
  cpSync('test/fixtures', work, { recursive: true });
  const out = burstpoint('known.proof.tsx', '--json');
  assert.equal(out.status, 1, out.stderr);
  r = Object.fromEntries(JSON.parse(out.stdout).results.map((x: any) => [x.name, x]));
});
const caps = (name: string, i = 0) => r[name].texts[i].cells[0].map((c: any) => c.cap);

test('limits match arithmetic, using the worst variant', () => {
  // (width - 50px padding) / 10px per character. Up to 1.5px over is tolerated.
  assert.deepEqual(caps('alone'), [15, 20, 25]);
  assert.equal(r.alone.texts[0].cells[0][0].fail.props.pad, 50);
});
test('finds a fault that needs two props, and does not blame the third', () => {
  assert.deepEqual([caps('pair', 0), caps('pair', 1)], [[12], [12]]);
  const f = r.pair.faults.find((x: any) => x.rule === 'escaped');
  assert.ok(f.props.a.length > 1 && f.props.b.length > 1);
  assert.equal(f.props.c, 'M', 'c is reset, as it does not matter');
  assert.equal(f.props.a.length + f.props.b.length, 21, 'shrinks to the first total that does not fit');
});
test('without free text, renders every combination', () => {
  assert.equal(r.finite.cases.escaped >= 40, true);
  const f = r.finite.faults.find((x: any) => x.condition === 'default');
  assert.equal(f.hits, 2);
  assert.deepEqual(f.props, { n: 7, wide: true });
});
test('waits for components that correct themselves', () => assert.deepEqual(caps('late'), [30]));
test('reports components that throw', () => {
  assert.deepEqual(caps('throws'), [3]);
  assert.match(r.throws.texts[0].cells[0][0].fail.detail, /too long/);
});
test('a fix is only reported with a limit measured after applying it', () => {
  const fix = r.fixable.texts[0].fix;
  assert.equal(fix.after, 40);
  assert.ok(fix.before < 40);
  assert.equal(fix.restyles, false);
  assert.match(JSON.stringify(fix.patch), /min-height/);
});
test('lock: passes when nothing changed, fails when a component holds less', () => {
  assert.equal(burstpoint('known.proof.tsx', '--update').status, 0);
  const same = burstpoint('known.proof.tsx');
  assert.equal(same.status, 0, same.stdout + same.stderr);
  const f = path.join(work, 'known.proof.tsx');
  writeFileSync(f, readFileSync(f, 'utf8').replace('oneOf(0, 50)', 'oneOf(0, 80)'));
  const worse = burstpoint('known.proof.tsx');
  assert.equal(worse.status, 1);
  assert.match(worse.stderr, /alone, a \(mono\) at 200px: 15 → 12/);
  const lock = path.join(work, 'burstpoint.lock.json');
  writeFileSync(lock, readFileSync(lock, 'utf8').replace(/"fingerprint": "/, '"fingerprint": "9'));
  assert.equal(burstpoint('known.proof.tsx').status, 2, 'refuses to compare across fonts');
});
test('init drafts a spec from prop types', () => {
  const out = burstpoint('init', 'Tag.tsx');
  assert.equal(out.status, 0, out.stderr);
  const src = readFileSync(path.join(work, 'Tag.proof.tsx'), 'utf8');
  assert.match(src, /label: text\.label\(\)/);
  assert.match(src, /size: oneOf\("sm", "lg"\)/);
  assert.match(src, /selected: bool\(\)/);
  assert.match(src, /authorName: text\.name\(\)/);
  assert.match(src, /count: int\(0, 9999\)/);
  assert.match(src, /TODO: icon.*TODO: items/);
  assert.doesNotMatch(src, /onClick|href/);
  assert.equal((ts.transpileModule(src, { reportDiagnostics: true, compilerOptions: { jsx: ts.JsxEmit.ReactJSX }, fileName: 'a.tsx' }).diagnostics ?? []).length, 0);
  assert.equal(burstpoint('init', 'Tag.tsx').status, 2, 'never overwrites');
  assert.ok(existsSync(path.join(work, 'Tag.proof.tsx')));
});
