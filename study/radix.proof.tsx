import '@radix-ui/themes/styles.css';
import { Badge, Button, Callout, Card, Heading, Tabs, Text, TextField, Theme } from '@radix-ui/themes';
import { bool, oneOf, proof } from 'burstpoint';
import { alert, badge, button, card, field, tabs, w } from './data';
const wrap = (c: any) => <Theme>{c}</Theme>;
const color = { success: 'green', info: 'blue', warning: 'amber', error: 'red' } as const;
export const all = [
  proof('Radix Button', { wrap, widths: w, props: { ...button, variant: oneOf('solid', 'soft', 'outline'), size: oneOf('1', '2', '3'), loading: bool() }, render: ({ label, ...p }) => <Button {...p}>{label}</Button> }),
  proof('Radix Badge', { wrap, widths: w, props: { ...badge, size: oneOf('1', '2'), color: oneOf('blue', 'amber', 'gray') }, render: ({ label, ...p }) => <Badge {...p}>{label}</Badge> }),
  proof('Radix Callout', { wrap, widths: w, props: alert, render: (p) => <Callout.Root color={color[p.tone]}><Callout.Text><strong>{p.title}</strong> {p.body}</Callout.Text></Callout.Root> }),
  proof('Radix Card', { wrap, widths: w, props: card, render: (p) => <Card><Heading as="h3" size="4">{p.title}</Heading><Text as="p">{p.body}</Text></Card> }),
  proof('Radix TextField', { wrap, widths: w, props: field, render: (p) => <Text as="label">{p.label}<TextField.Root color={p.error ? 'red' : undefined} /></Text> }),
  proof('Radix Tabs', { wrap, widths: w, props: tabs, render: (p) => <Tabs.Root defaultValue="0"><Tabs.List>{[p.first, 'Billing', 'Members'].map((t, i) => <Tabs.Trigger key={i} value={String(i)}>{t}</Tabs.Trigger>)}</Tabs.List>{[0, 1, 2].map((i) => <Tabs.Content key={i} value={String(i)}>Panel {i}</Tabs.Content>)}</Tabs.Root> }),
];
