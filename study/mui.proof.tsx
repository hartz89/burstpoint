import { Alert, AlertTitle, Button, Card, CardContent, CardHeader, Chip, Tab, Tabs, TextField, createTheme, ThemeProvider } from '@mui/material';
import { bool, oneOf, proof } from 'burstpoint';
import { alert, badge, button, card, field, noop, tabs, w } from './data';
const theme = createTheme();
const wrap = (c: any) => <ThemeProvider theme={theme}>{c}</ThemeProvider>;
export const all = [
  proof('MUI Button', { wrap, widths: w, props: { ...button, variant: oneOf('contained', 'outlined', 'text'), size: oneOf('small', 'medium', 'large'), loading: bool() },
    render: ({ label, ...p }) => <Button {...p}>{label}</Button> }),
  proof('MUI Chip', { wrap, widths: w, props: { ...badge, size: oneOf('small', 'medium'), color: oneOf('default', 'primary', 'warning'), removable: bool() },
    render: ({ removable, ...p }) => <Chip {...p} onDelete={removable ? noop : undefined} /> }),
  proof('MUI Alert', { wrap, widths: w, props: { ...alert, closable: bool() },
    render: (p) => <Alert severity={p.tone} onClose={p.closable ? noop : undefined}><AlertTitle>{p.title}</AlertTitle>{p.body}</Alert> }),
  proof('MUI Card', { wrap, widths: w, props: card, render: (p) => <Card variant="outlined"><CardHeader title={p.title} /><CardContent>{p.body}</CardContent></Card> }),
  proof('MUI TextField', { wrap, widths: w, props: field, render: (p) => <TextField label={p.label} error={p.error} helperText={p.error ? 'Required' : undefined} fullWidth /> }),
  proof('MUI Tabs', { wrap, widths: w, props: tabs, render: (p) => <Tabs value={0} variant="scrollable">{[p.first, 'Billing', 'Members'].map((t, i) => <Tab key={i} label={t} />)}</Tabs> }),
];
