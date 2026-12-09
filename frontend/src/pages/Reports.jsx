import { useState } from 'react';
import { api } from '../api.js';
import { useLoad, Page, Notice } from '../ui.jsx';

const WHY = {
  1: 'Send new patients to another doctor before one doctor is overloaded.',
  2: 'See where space is left, by ward.',
  3: 'Review long stays and the running charge.',
  4: 'Compare departments and months (month of bill creation).',
  5: 'See workload differences inside a department.',
  6: 'Find doctors whose slots are wasted by no-shows.',
  7: 'Know whom accounts staff should follow up.',
};

export default function Reports() {
  const list = useLoad(() => api('/reports'));
  const [n, setN] = useState(1);
  const [showSql, setShowSql] = useState(false);
  const res = useLoad(() => api(`/reports/${n}`), [n]);
  const cur = list.data?.find((r) => r.n === n);
  const cols = res.data?.rows?.[0] ? Object.keys(res.data.rows[0]) : [];
  const fmt = (v) => (v instanceof Object ? String(v) : typeof v === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(v) ? v.slice(0, 10) : String(v ?? ''));

  return (
    <Page title="Reports" sub="Seven advanced SQL queries, run live on the database.">
      <div className="row" style={{ marginBottom: 14 }} role="tablist">
        {[1, 2, 3, 4, 5, 6, 7].map((i) => <button key={i} role="tab" aria-selected={n === i} className={`btn sm ${n === i ? '' : 'ghost'}`} onClick={() => { setN(i); setShowSql(false); }}>Query {i}</button>)}
      </div>
      <div className="card">
        <h2>{cur?.title}</h2>
        <p className="muted">{WHY[n]}</p>
        <Notice msg={res.error && { type: 'err', text: res.error }} />
        {res.data && (res.data.rows.length === 0 ? <p className="muted">No rows for this report right now.</p> : (
          <div className="tablewrap" style={{ marginTop: 12 }}><table>
            <thead><tr>{cols.map((c) => <th key={c}>{c.replace(/_/g, ' ')}</th>)}</tr></thead>
            <tbody>{res.data.rows.map((r, i) => <tr key={i}>{cols.map((c) => <td key={c}>{fmt(r[c])}</td>)}</tr>)}</tbody></table></div>))}
        <div style={{ marginTop: 12 }}><button className="btn ghost sm" onClick={() => setShowSql(!showSql)}>{showSql ? 'Hide SQL' : 'Show SQL'}</button></div>
        {showSql && cur && <pre className="sql">{cur.sql}</pre>}
      </div>
    </Page>
  );
}
