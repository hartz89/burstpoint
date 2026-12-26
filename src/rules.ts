/** The invariants. Each is a sentence that should be true of almost any component, in every state. */
export const rules = {
  // Layout
  clipped: ['Layout', 'Text is never cut off'],
  spilled: ['Layout', 'Text stays inside its box'],
  escaped: ['Layout', 'Nothing runs outside the component'],
  collided: ['Layout', 'Text never overlaps other text'],
  crushed: ['Layout', 'Text is never squeezed into a sliver'],
  resized: ['Layout', 'Turning a state on does not change the size'],
  // Access
  contrast: ['Access', 'Text has enough contrast'],
  named: ['Access', 'Every control and image has a name'],
  aria: ['Access', 'Roles and ARIA attributes are valid'],
  target: ['Access', 'Targets are 24px, or well spaced'],
  // Controls
  unreachable: ['Controls', 'Nothing covers or hides a control'],
  keyboard: ['Controls', 'Whatever can be clicked can be focused'],
  focus: ['Controls', 'Keyboard focus is visible'],
  shifted: ['Controls', 'Focusing a control moves nothing'],
  // Behaviour
  threw: ['Behaviour', 'It never throws'],
  leaked: ['Behaviour', 'undefined, NaN and [object Object] never show'],
  missing: ['Behaviour', 'Every text prop reaches the page'],
  stale: ['Behaviour', 'Changing a prop gives the same result as starting with it'],
  unstable: ['Behaviour', 'The same props give the same result'],
  leaks: ['Behaviour', 'Unmounting cleans up listeners and timers'],
  // Yours
  custom: ['Yours', 'Your own invariants'],
} as const satisfies Record<string, readonly [string, string]>;

export type RuleId = keyof typeof rules;

/** What a user can change without asking the component. */
export const conditions = {
  default: 'as designed',
  spacing: 'with wider text spacing (WCAG 1.4.12)',
  large: 'with text at 200%',
  rtl: 'in a right-to-left page',
  dark: 'in dark mode',
  clicks: 'after clicking',
} as const;
export type ConditionId = keyof typeof conditions;
