import 'bootstrap/dist/css/bootstrap.css';
import { Alert, Badge, Button, Card, Form, Tab, Tabs } from 'react-bootstrap';
import { bool, oneOf, proof } from 'burstpoint';
import { alert, badge, button, card, field, noop, tabs, w } from './data';
export const all = [
  proof('Bootstrap Button', { widths: w, props: { ...button, variant: oneOf('primary', 'secondary', 'outline-primary', 'warning'), size: oneOf('sm', 'lg') }, render: ({ label, ...p }) => <Button {...p}>{label}</Button> }),
  proof('Bootstrap Badge', { widths: w, props: { ...badge, bg: oneOf('primary', 'secondary', 'success', 'danger') }, render: ({ label, ...p }) => <Badge {...p}>{label}</Badge> }),
  proof('Bootstrap Alert', { widths: w, props: { ...alert, closable: bool() }, render: (p) => <Alert variant={p.tone === 'error' ? 'danger' : p.tone} dismissible={p.closable} onClose={noop}><Alert.Heading>{p.title}</Alert.Heading>{p.body}</Alert> }),
  proof('Bootstrap Card', { widths: w, props: card, render: (p) => <Card><Card.Body><Card.Title>{p.title}</Card.Title><Card.Text>{p.body}</Card.Text></Card.Body></Card> }),
  proof('Bootstrap Form control', { widths: w, props: field, render: (p) => <Form.Group controlId="e"><Form.Label>{p.label}</Form.Label><Form.Control isInvalid={p.error} /><Form.Control.Feedback type="invalid">Required</Form.Control.Feedback></Form.Group> }),
  proof('Bootstrap Tabs', { widths: w, props: tabs, render: (p) => <Tabs id="t" defaultActiveKey="0">{[p.first, 'Billing', 'Members'].map((t, i) => <Tab key={i} eventKey={String(i)} title={t}>Panel {i}</Tab>)}</Tabs> }),
];
