import type { ReactNode } from 'react';
import type { RuleId } from './rules.ts';
import { profiles, type Profile, type ProfileId } from './corpora.ts';

export type TextDomain = { kind: 'text'; max: number; min: number; example: string; profiles: Profile[] };
export type EnumDomain<T> = { kind: 'enum'; values: readonly T[] };
export type IntDomain = { kind: 'int'; min: number; max: number; example: number };
export type Domain = TextDomain | EnumDomain<any> | IntDomain;
type ValueOf<D> = D extends TextDomain ? string : D extends EnumDomain<infer T> ? T : D extends IntDomain ? number : never;
export type Values<P extends Record<string, Domain>> = { [K in keyof P]: ValueOf<P[K]> };

export type ViolationKind = RuleId | 'truncated';

export type Spec<P extends Record<string, Domain> = any> = {
  __burstpoint: true;
  name: string;
  props: P;
  render: (props: Values<P>) => ReactNode;
  /** Widths given to the component, in px. Both sides of every breakpoint in this range are added to these. */
  widths: { min: number; max: number; step: number; /** No `max` was given, so breakpoints beyond it count too. */ open?: boolean };
  /** Fix the viewport, and vary only the container. By default the viewport is as wide as the component. */
  viewport?: number;
  /** Providers. Mounted once and kept, while the component inside is remounted for every case. */
  wrap?: (children: ReactNode) => ReactNode;
  /** Invariants that this component breaks on purpose. */
  allow?: RuleId[];
  /** Props that switch a state on, and should not change the component's size. Guessed from common names if left out. */
  steady?: (keyof P & string)[];
  /** Your own rules. Return a message to report a fault. */
  invariants?: Record<string, (root: HTMLElement, props: Values<P>) => string | false | null | undefined>;
};

export function proof<P extends Record<string, Domain>>(
  name: string,
  spec: Omit<Spec<P>, '__burstpoint' | 'name' | 'widths'> & { widths?: Partial<Omit<Spec['widths'], 'open'>> },
): Spec<P> {
  return { ...spec, __burstpoint: true, name, widths: { min: 240, max: Math.max(640, spec.widths?.min ?? 0), step: 40, ...spec.widths, open: spec.widths?.max === undefined } };
}

type TextOptions = {
  /** The longest value the component is meant to support. This is the promise being tested. */
  max?: number;
  min?: number;
  example?: string;
  profiles?: (ProfileId | Profile)[];
};
const textOf = (max: number, example: string, ids: ProfileId[]) => (o: TextOptions = {}): TextDomain => ({
  kind: 'text', max: o.max ?? max, min: o.min ?? 1, example: o.example ?? example,
  profiles: (o.profiles ?? ids).map((p) => (typeof p === 'string' ? profiles[p] : p)),
});

export const text = {
  title: textOf(80, 'Monthly summary', ['words', 'german', 'unbroken', 'japanese', 'arabic']),
  label: textOf(32, 'Save', ['words', 'german', 'japanese', 'arabic']),
  name: textOf(50, 'Ada Lovelace', ['names', 'unbroken', 'japanese', 'arabic']),
  email: textOf(64, 'ada@example.com', ['email']),
  money: textOf(18, '$42.00', ['money']),
  id: textOf(40, 'inv_9f3k', ['unbroken']),
};
export const oneOf = <const T extends readonly unknown[]>(...values: T): EnumDomain<T[number]> => ({ kind: 'enum', values });
export const bool = (): EnumDomain<boolean> => ({ kind: 'enum', values: [false, true] });
export const int = (min: number, max: number, example = min): IntDomain => ({ kind: 'int', min, max, example });
export { profiles };
export { rules, conditions } from './rules.ts';
export type { RuleId, ConditionId } from './rules.ts';
export type { Profile, ProfileId };
