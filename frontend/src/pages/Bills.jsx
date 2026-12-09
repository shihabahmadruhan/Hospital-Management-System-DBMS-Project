import { useState } from 'react';
import { api, money, fmtDate } from '../api.js';
import { useLoad, Page, Table, Badge, Notice, Modal, Field } from '../ui.jsx';

export default function Bills({ user }) {
  const staff = user.role !== 'PATIENT';
  const [status, setStatus] = useState(staff ? 'UNPAID' : '');
  const { data, error, reload } = useLoad(() => api('/bills' + (status ? `?status=${status}` : '')), [status]);
  const [pay, setPay] = useState(null);
  const [amount, setAmount] = useState('');
  const [msg, setMsg] = useState(null);

  async function submit() {
    try { await api(`/bills/${pay.id}/payments`, { method: 'POST', body: { amount: Number(amount) } }); setPay(null); setMsg({ type: 'ok', text: 'Payment recorded' }); reload(); }
    catch (e) { setMsg({ type: 'err', text: e.message }); }
  }
  const cols = [
    { h: 'Bill', num: 1, r: (b) => `#${b.id}` },
    { h: 'Date', r: (b) => fmtDate(b.created_at) },
    ...(staff ? [{ h: 'Patient', r: (b) => b.patient }] : []),
    { h: 'For', r: (b) => (b.kind === 'VISIT' ? 'Doctor visit' : 'Hospital stay') },
    { h: 'Total', num: 1, r: (b) => money(b.total_amount) },
    { h: 'Paid', num: 1, r: (b) => money(b.amount_paid) },
    { h: 'Due', num: 1, r: (b) => <b>{money(b.amount_due)}</b> },
    { h: 'Status', r: (b) => <Badge v={b.payment_status} /> },
    ...(staff ? [{ h: '', r: (b) => b.payment_status !== 'PAID' && <button className="btn sm" onClick={() => { setPay(b); setAmount(String(b.amount_due)); setMsg(null); }}>Record payment</button> }] : []),
  ];
  return (
    <Page title={staff ? 'Billing' : 'My bills'} sub={staff ? 'Payments are recorded at the desk.' : 'Amounts are calculated from the doctor fee or the bed charge.'}
      actions={<select aria-label="Filter by payment status" value={status} onChange={(e) => setStatus(e.target.value)} style={{ width: 160 }}>
        <option value="">All bills</option><option value="UNPAID">Unpaid</option><option value="PARTIAL">Partly paid</option><option value="PAID">Paid</option></select>}>
      <Notice msg={msg || (error && { type: 'err', text: error })} />
      <Table cols={cols} rows={data} empty="No bills found." />
      {pay && (
        <Modal title={`Record payment for bill #${pay.id}`} onClose={() => setPay(null)}>
          <p className="muted">{pay.patient}. Amount due: <b>{money(pay.amount_due)}</b></p>
          <Field label="Amount received"><input type="number" min="1" step="0.01" max={pay.amount_due} value={amount} onChange={(e) => setAmount(e.target.value)} autoFocus /></Field>
          <div className="row"><button className="btn" onClick={submit}>Save payment</button><button className="btn ghost" onClick={() => setPay(null)}>Close</button></div>
        </Modal>)}
    </Page>
  );
}
