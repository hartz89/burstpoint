import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import type { Result } from '../src/run.ts';
import { recolor } from '../src/color.ts';
import { rules } from '../src/rules.ts';

let r: Map<string, Result>;
const brokenRules = (x: Result) => [...new Set([...x.faults.map((f) => f.rule), ...x.texts.flatMap((t) => t.cells.flat()).flatMap((c) => c.fail ? [c.fail.kind] : [])])].sort();
before(() => {
  const out = spawnSync('node', ['bin/burstpoint.js', 'test/fixtures/faulty.proof.tsx', '--json', '--report', '.burstpoint-test-rules', '--runs', '60'], { encoding: 'utf8', maxBuffer: 1e9 });
  spawnSync('rm', ['-rf', '.burstpoint-test-rules']);
  assert.ok(out.stdout, out.stderr);
  r = new Map((JSON.parse(out.stdout).results as Result[]).map((x) => [x.name, x]));
});
const covered = ['clipped', 'spilled', 'escaped', 'collided', 'crushed']; // in checks.test.ts
const names = ['contrast', 'named', 'aria', 'target', 'unreachable', 'unreachable by long title', 'keyboard', 'keyboard without a cursor', 'focus', 'shifted', 'threw', 'leaked', 'missing', 'stale', 'unstable', 'leaks', 'resized',
  'spilled after clicks', 'threw in a handler', 'clipped at 200%', 'clipped with spacing', 'contrast in dark mode', 'custom'];
for (const n of names) test(`only that rule breaks: ${n}`, () => assert.deepEqual(brokenRules(r.get(n)!), [n.split(' ')[0]], JSON.stringify(r.get(n)!.faults, null, 1)));
for (const n of ['good menu', 'good field', 'good toggle', 'good idle handler', 'good scroll arrows', 'good floating label']) test(`no false alarms: ${n}`, () => assert.deepEqual(r.get(n)!.faults, []));
test('every rule has a component that breaks it', () => assert.deepEqual(Object.keys(rules).filter((k) => !covered.includes(k) && !names.some((n) => n.split(' ')[0] === k)), []));
test('says which props a fault depends on', () => {
  assert.equal(r.get('contrast')!.faults[0].when, 'when tone is soft');
  assert.equal(r.get('named')!.faults[0].when, 'when iconOnly is true');
  assert.equal(r.get('leaked')!.faults[0].when, 'when total is 0');
});
test('suggests a color that passes', () => assert.match(r.get('contrast')!.faults[0].hint!, /^color: #7[0-9a-f]7/));
test('keeps white text white', () => assert.equal(recolor('#ffffff', '#1677ff', 4.5)!.split(':')[0], 'background-color'));
test('shrinks clicks to those that matter', () => assert.deepEqual(r.get('spilled after clicks')!.faults[0].steps, ['Next', 'Next']));
test('faults name the condition that causes them', () => {
  assert.equal(r.get('clipped at 200%')!.faults[0].condition, 'large');
  assert.equal(r.get('clipped with spacing')!.faults[0].condition, 'spacing');
  assert.equal(r.get('contrast in dark mode')!.faults[0].condition, 'dark');
});
