import { useState } from 'react';
import { batches, orders, stats, user, type Order } from './data';

const nav = ['Orders', 'Kiln', 'Glazes', 'Customers'];
export function App() {
  const [tab, setTab] = useState('All');
  const list = orders.filter((o) => tab === 'All' || o.status === tab);
  return (
    <div className="app">
      <Sidebar name={user.name} studio={user.studio} />
      <main>
        <header className="top"><h1>Orders</h1><button className="btn">Export</button><button className="btn primary">New order</button></header>
        <div className="stats">{stats.map((s) => <Stat key={s.label} {...s} />)}</div>
        <div className="split">
          <section className="card">
            <div className="tabs" role="group" aria-label="Status">{['All', 'Firing', 'Packed', 'Shipped'].map((t) => <button key={t} aria-pressed={t === tab} onClick={() => setTab(t)}>{t}</button>)}</div>
            {list.map((o) => <OrderRow key={o.id} order={o} />)}
          </section>
          <aside>
            <h2>In the kiln</h2>
            {batches.map((b) => <Batch key={b.glaze} {...b} />)}
            <Notice title="Clay delivery" body="Two pallets arrive on Thursday." action="Track" />
          </aside>
        </div>
      </main>
    </div>
  );
}
function Sidebar({ name, studio }: { name: string; studio: string }) {
  return (
    <nav className="side" aria-label="Main">
      <strong className="brand">{studio}</strong>
      <ul>{nav.map((n, i) => <li key={n}><a href="#orders" aria-current={i === 0 ? 'page' : undefined}>{n}</a></li>)}</ul>
      <div className="me"><span className="pic" aria-hidden="true">{name[0]}</span><span>{name}</span></div>
    </nav>
  );
}
function Stat({ label, value }: { label: string; value: string }) {
  return <div className="stat"><span>{label}</span><b>{value}</b></div>;
}
function OrderRow({ order }: { order: Order }) {
  return (
    <div className="row">
      <div className="who"><b>{order.customer.name}</b><small>{order.customer.city}</small></div>
      <div className="item">{order.item}</div>
      <Status status={order.status} />
      <div className="total">{order.total}</div>
    </div>
  );
}
function Status({ status }: { status: Order['status'] }) {
  return <span className="status" data-s={status}>{status}</span>;
}
function Batch({ glaze, temp, ready }: { glaze: string; temp: string; ready: string }) {
  return <div className="batch"><i data-g={glaze} /><b>{glaze}</b><span>{temp}</span><em>{ready}</em></div>;
}
function Notice({ title, body, action }: { title: string; body: string; action: string }) {
  return <div className="notice"><div><b>{title}</b><p>{body}</p></div><button className="btn">{action}</button></div>;
}
