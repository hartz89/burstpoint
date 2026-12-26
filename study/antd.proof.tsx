import { Alert, Button, Card, Form, Input, Tabs, Tag } from 'antd';
import { bool, oneOf, proof } from 'burstpoint';
import { alert, badge, button, card, field, tabs, w } from './data';
export const all = [
  proof('Ant Button', { widths: w, props: { ...button, variant: oneOf('primary', 'default', 'text'), size: oneOf('small', 'middle', 'large'), loading: bool() },
    render: ({ label, variant, ...p }) => <Button type={variant} {...p}>{label}</Button> }),
  proof('Ant Tag', { widths: w, props: { ...badge, color: oneOf(undefined, 'blue', 'orange'), removable: bool() }, render: (p) => <Tag color={p.color} closable={p.removable}>{p.label}</Tag> }),
  proof('Ant Alert', { widths: w, props: { ...alert, closable: bool() }, render: (p) => <Alert title={p.title} description={p.body} type={p.tone} showIcon closable={p.closable} /> }),
  proof('Ant Card', { widths: w, props: card, render: (p) => <Card title={p.title}>{p.body}</Card> }),
  proof('Ant Form item', { widths: w, props: field, render: (p) => <Form layout="vertical"><Form.Item label={p.label} htmlFor="e" validateStatus={p.error ? 'error' : undefined} help={p.error ? 'Required' : undefined}><Input id="e" /></Form.Item></Form> }),
  proof('Ant Tabs', { widths: w, props: tabs, render: (p) => <Tabs items={[p.first, 'Billing', 'Members'].map((label, i) => ({ key: String(i), label }))} /> }),
];
