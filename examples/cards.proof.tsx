import { bool, int, oneOf, proof, text } from 'burstpoint';
import { InvoiceRow, Meter, PlanCard } from './cards';

export const invoice = proof('Invoice row', {
  props: { customer: text.name(), amount: text.money({ max: 14 }), status: oneOf('Paid', 'Overdue', 'Awaiting approval') },
  render: (p) => <InvoiceRow {...p} />,
  widths: { min: 320, max: 720 },
});
export const plan = proof('Plan card', {
  props: { name: text.title({ max: 40, example: 'Team' }), price: text.money({ max: 14, example: '$29.00' }), cta: text.label({ example: 'Start trial' }) },
  render: (p) => <PlanCard {...p} />,
  widths: { min: 200, max: 400, step: 25 },
});
export const meter = proof('Storage meter', {
  props: { level: int(0, 100), tone: oneOf('ok', 'warn', 'high'), compact: bool() },
  render: (p) => <Meter {...p} />,
  widths: { min: 160, max: 320 },
});
