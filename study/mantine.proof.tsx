import '@mantine/core/styles.css';
import { Alert, Badge, Button, Card, MantineProvider, Tabs, Text, TextInput, Title } from '@mantine/core';
import { bool, oneOf, proof } from 'burstpoint';
import { alert, badge, button, card, field, noop, tabs, w } from './data';
const wrap = (c: any) => <MantineProvider>{c}</MantineProvider>;
const color = { success: 'green', info: 'blue', warning: 'yellow', error: 'red' };
export const all = [
  proof('Mantine Button', { wrap, widths: w, props: { ...button, variant: oneOf('filled', 'light', 'outline'), size: oneOf('xs', 'sm', 'lg'), loading: bool() }, render: ({ label, ...p }) => <Button {...p}>{label}</Button> }),
  proof('Mantine Badge', { wrap, widths: w, props: { ...badge, size: oneOf('sm', 'md', 'lg'), variant: oneOf('filled', 'light') }, render: ({ label, ...p }) => <Badge {...p}>{label}</Badge> }),
  proof('Mantine Alert', { wrap, widths: w, props: { ...alert, closable: bool() }, render: (p) => <Alert title={p.title} color={color[p.tone]} withCloseButton={p.closable} closeButtonLabel="Dismiss" onClose={noop}>{p.body}</Alert> }),
  proof('Mantine Card', { wrap, widths: w, props: card, render: (p) => <Card withBorder><Title order={3}>{p.title}</Title><Text>{p.body}</Text></Card> }),
  proof('Mantine TextInput', { wrap, widths: w, props: field, render: (p) => <TextInput label={p.label} error={p.error && 'Required'} /> }),
  proof('Mantine Tabs', { wrap, widths: w, props: tabs, render: (p) => <Tabs defaultValue="0"><Tabs.List>{[p.first, 'Billing', 'Members'].map((t, i) => <Tabs.Tab key={i} value={String(i)}>{t}</Tabs.Tab>)}</Tabs.List>{[0, 1, 2].map((i) => <Tabs.Panel key={i} value={String(i)}>Panel {i}</Tabs.Panel>)}</Tabs> }),
];
