import template from './report.html';
import { conditions, rules } from './rules.ts';
import type { Run } from './run.ts';

const inline = (x: unknown) => JSON.stringify(x).replace(/</g, '\\u003c');
export function report(run: Run): Record<string, string> {
  return {
    'index.html': template.replace('"__DATA__"', () => inline({ ...run, specimens: undefined })).replace('"__RULES__"', () => inline(rules)).replace('"__CONDITIONS__"', () => inline(conditions)),
    ...Object.fromEntries(run.specimens.map((s, i) => [`specimen-${i}.html`, s])),
  };
}
