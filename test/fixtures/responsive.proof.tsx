import { oneOf, proof } from 'burstpoint';
const props = { n: oneOf(1) }, css = '.m{display:none;width:40px;height:40px}@media(min-width:800px) and (max-width:999px){.m{display:block}}';
export const menu = proof('menu', { props, render: () => <div><style>{css}</style><button className="m" /><p>Orders</p></div> });
export const fixed = proof('fixed', { props, viewport: 1200, render: () => <div><style>{css}</style><i className="m" /><p>Orders</p></div> });
export const container = proof('container', { props, render: () => <div style={{ containerType: 'inline-size', padding: '0 20px' }}><style>{'@container (width >= 400px){.q{color:#222}}'}</style><p className="q">Orders</p></div> });
