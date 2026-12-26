import './cards.css';

export function InvoiceRow({ customer, amount, status }: { customer: string; amount: string; status: 'Paid' | 'Overdue' | 'Awaiting approval' }) {
  return (
    <div className="invoice">
      <span className="invoice-avatar" aria-hidden="true">{customer.trim()[0]}</span>
      <span className="invoice-main"><span className="invoice-name">{customer}</span><span className="invoice-date">Due 14 March</span></span>
      <span className="invoice-status" data-status={status}>{status}</span>
      <span className="invoice-amount">{amount}</span>
    </div>
  );
}
export function PlanCard({ name, price, cta }: { name: string; price: string; cta: string }) {
  return (
    <section className="plan"><h3>{name}</h3><p className="plan-price">{price}<small> per month</small></p><button type="button">{cta}</button></section>
  );
}
export function Meter({ level, tone, compact }: { level: number; tone: 'ok' | 'warn' | 'high'; compact: boolean }) {
  return <div className="meter" data-tone={tone} data-compact={compact}><span>Storage used</span><b>{level}%</b></div>;
}
