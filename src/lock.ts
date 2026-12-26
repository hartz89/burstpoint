import type { Run } from './run.ts';

/** What was last accepted. A later run fails only if a component holds less than this, or breaks something new. */
export type Lock = {
  version: 1; browser: string; fingerprint: string;
  components: Record<string, { limits: Record<string, Record<string, Record<string, number>>>; faults: string[] }>;
};
export const keyOf = (r: { file: string; name: string }) => `${r.file} > ${r.name}`;

export function toLock(run: Run): Lock {
  return { version: 1, browser: run.browser, fingerprint: run.fingerprint, components: Object.fromEntries(run.results.map((r) => [keyOf(r), {
    limits: Object.fromEntries(r.texts.map((t) => [t.prop, Object.fromEntries(t.profiles.map((p, i) => [p, Object.fromEntries(t.cells[i].map((c) => [c.w, c.cap]))]))])),
    faults: r.faults.map((f) => [f.rule, f.el, f.condition].join(' | ')).sort(),
  }])) };
}

export type Change = { component: string; what: string; was: number; now: number };
export type News = { component: string; fault: string };
export function compare(old: Lock, now: Lock): { worse: Change[]; news: News[]; better: number; added: string[] } {
  const worse: Change[] = [], news: News[] = [], added: string[] = [];
  let better = 0;
  for (const [name, c] of Object.entries(now.components)) {
    const was = old.components[name];
    if (!was) { added.push(name); continue; }
    for (const [prop, byProfile] of Object.entries(c.limits)) for (const [profile, byWidth] of Object.entries(byProfile)) {
      let drop: Change | null = null;
      for (const [w, cap] of Object.entries(byWidth)) {
        const before = was.limits[prop]?.[profile]?.[w];
        if (before === undefined) continue;
        if (cap > before) better++;
        if (cap < before && (!drop || before - cap > drop.was - drop.now)) drop = { component: name, what: `${prop} (${profile}) at ${w}px`, was: before, now: cap };
      }
      if (drop) worse.push(drop);
    }
    for (const fault of c.faults) if (!was.faults.includes(fault)) news.push({ component: name, fault });
    better += was.faults.filter((f) => !c.faults.includes(f)).length;
  }
  return { worse, news, better, added };
}
