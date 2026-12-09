import { useState, useEffect, useCallback } from 'react';

export function Badge({ v }) {
  const tone = { PAID: 'green', COMPLETED: 'green', AVAILABLE: 'green', ADMITTED: 'amber', PARTIAL: 'amber', BOOKED: '', CHECKED_IN: 'amber',
    UNPAID: 'red', CANCELLED: 'grey', NO_SHOW: 'red', DISCHARGED: 'grey', ON_LEAVE: 'red', OCCUPIED: 'red', MAINTENANCE: 'amber' }[v] ?? '';
  return <span className={`badge ${tone}`}>{String(v).replace('_', ' ').toLowerCase()}</span>;
}

export function Field({ label, children }) {
  return <div className="field"><label>{label}</label>{children}</div>;
}

export function Modal({ title, onClose, children }) {
  useEffect(() => {
    const h = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [onClose]);
  return (
    <div className="scrim" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal" role="dialog" aria-modal="true" aria-label={title}>
        <h2>{title}</h2>
        {children}
      </div>
    </div>
  );
}

export function Notice({ msg }) {
  if (!msg) return null;
  return <div className={`notice ${msg.type === 'ok' ? 'ok' : 'err'}`} role={msg.type === 'ok' ? 'status' : 'alert'}>{msg.text}</div>;
}

// Small data loader: { data, loading, error, reload }
export function useLoad(fn, deps = []) {
  const [state, set] = useState({ data: null, loading: true, error: null });
  const run = useCallback(async () => {
    set((s) => ({ ...s, loading: true, error: null }));
    try { set({ data: await fn(), loading: false, error: null }); }
    catch (e) { set({ data: null, loading: false, error: e.message }); }
    // eslint-disable-next-line
  }, deps);
  useEffect(() => { run(); }, [run]);
  return { ...state, reload: run };
}

export function Table({ cols, rows, empty = 'Nothing here yet.' }) {
  if (!rows || rows.length === 0) return <div className="tablewrap"><div className="empty">{empty}</div></div>;
  return (
    <div className="tablewrap">
      <table>
        <thead><tr>{cols.map((c) => <th key={c.h} className={c.num ? 'num' : ''}>{c.h}</th>)}</tr></thead>
        <tbody>{rows.map((r, i) => <tr key={r.id ?? i}>{cols.map((c) => <td key={c.h} className={c.num ? 'num' : ''}>{c.r(r)}</td>)}</tr>)}</tbody>
      </table>
    </div>
  );
}

export const Page = ({ title, sub, actions, children }) => (
  <>
    <div className="pagehead"><div><h1>{title}</h1>{sub && <p>{sub}</p>}</div><div className="row">{actions}</div></div>
    {children}
  </>
);
