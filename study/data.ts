import { bool, oneOf, text } from 'burstpoint';
// The same promises for every library, so that results can be compared.
export const button = { label: text.label({ max: 32, example: 'Save changes' }), disabled: bool() };
export const badge = { label: text.label({ max: 24, example: 'In review' }) };
export const alert = { title: text.title({ max: 60, example: 'Payment failed' }), body: text.title({ max: 80, example: 'Your card was declined.' }), tone: oneOf('success', 'info', 'warning', 'error') };
export const card = { title: text.title({ max: 60, example: 'Monthly summary' }), body: text.title({ max: 80, example: 'Revenue is up this month.' }) };
export const field = { label: text.label({ max: 40, example: 'Work email' }), error: bool() };
export const tabs = { first: text.label({ max: 24, example: 'Overview' }) };
export const w = { min: 280, max: 480, step: 100 };
export const noop = () => {};
