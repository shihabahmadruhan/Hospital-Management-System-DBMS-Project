import { useState } from 'react';
import { api, fmtDate, isoToday, money } from '../api.js';
import { useLoad, Page, Table, Badge, Notice, Modal, Field } from '../ui.jsx';

export default function Appointments({ user }) {
  const role = user.role;
  const [date, setDate] = useState(role === 'DOCTOR' ? isoToday() : '');
  const [status, setStatus] = useState('');
  const { data, error, reload } = useLoad(() => api(`/appointments?${date ? `date=${date}&` : ''}${status ? `status=${status}` : ''}`), [date, status]);
  const [msg, setMsg] = useState(null);
  const [complete, setComplete] = useState(null);
  const [diagnosis, setDiagnosis] = useState('');
  const [resched, setResched] = useState(null);
  const [rs, setRs] = useState({ date: isoToday(1), slot: '', slots: [] });

  async function act(label, fn) {
    setMsg(null);
    try { await fn(); setMsg({ type: 'ok', text: label }); reload(); } catch (e) { setMsg({ type: 'err', text: e.message }); }
  }
  const patch = (id, what) => api(`/appointments/${id}/${what}`, { method: 'PATCH', body: {} });
  const open = (a) => ['BOOKED', 'CHECKED_IN'].includes(a.status);

  async function loadSlots(a, d) {
    const r = await api(`/doctors/${a.doctor_id}/slots?date=${d}`);
    setRs({ date: d, slot: '', slots: r.free });
  }

  const cols = [
    { h: 'Date', r: (a) => fmtDate(a.appointment_date) },
    { h: 'Time', r: (a) => a.time_slot },
    { h: 'Token', num: 1, r: (a) => <b>{a.token_no}</b> },
    ...(role !== 'PATIENT' ? [{ h: 'Patient', r: (a) => a.patient }] : []),
    ...(role !== 'DOCTOR' ? [{ h: 'Doctor', r: (a) => `${a.doctor}` }] : []),
    { h: 'Status', r: (a) => <Badge v={a.status} /> },
    { h: 'Diagnosis', r: (a) => (a.diagnosis ? <span title={a.diagnosis}>{a.diagnosis.slice(0, 28)}{a.diagnosis.length > 28 ? '...' : ''}</span> : '') },
    { h: 'Actions', r: (a) => (
      <div className="row" style={{ gap: 6 }}>
        {role === 'RECEPTIONIST' || role === 'ADMIN' ? open(a) && a.status === 'BOOKED' && <button className="btn ghost sm" onClick={() => act('Checked in', () => patch(a.id, 'check-in'))}>Check in</button> : null}
        {(role === 'DOCTOR' || role === 'ADMIN') && open(a) && <button className="btn sm" onClick={() => { setComplete(a); setDiagnosis(''); }}>Complete visit</button>}
        {open(a) && role !== 'PATIENT' && <button className="btn ghost sm" onClick={() => act('Marked as no-show', () => patch(a.id, 'no-show'))}>No-show</button>}
        {open(a) && role !== 'DOCTOR' && <button className="btn ghost sm" onClick={() => { setResched(a); loadSlots(a, isoToday(1)); }}>Reschedule</button>}
        {open(a) && role !== 'DOCTOR' && <button className="btn danger sm" onClick={() => act('Appointment cancelled', () => patch(a.id, 'cancel'))}>Cancel</button>}
      </div>) },
  ];

  return (
    <Page title={role === 'PATIENT' ? 'My appointments' : role === 'DOCTOR' ? 'My patients' : 'Appointments'}
      sub={role === 'DOCTOR' ? 'Complete a visit to save the diagnosis and create the bill.' : undefined}
      actions={<>
        <input aria-label="Filter by date" type="date" value={date} onChange={(e) => setDate(e.target.value)} style={{ width: 160 }} />
        <select aria-label="Filter by status" value={status} onChange={(e) => setStatus(e.target.value)} style={{ width: 150 }}>
          <option value="">Any status</option>{['BOOKED', 'CHECKED_IN', 'COMPLETED', 'CANCELLED', 'NO_SHOW'].map((s) => <option key={s} value={s}>{s.replace('_', ' ').toLowerCase()}</option>)}
        </select>
        {date && <button className="btn ghost sm" onClick={() => setDate('')}>All dates</button>}
      </>}>
      <Notice msg={msg || (error && { type: 'err', text: error })} />
      <Table cols={cols} rows={data} empty="No appointments match these filters." />

      {complete && (
        <Modal title={`Complete visit for ${complete.patient}`} onClose={() => setComplete(null)}>
          <Field label="Diagnosis note"><textarea value={diagnosis} onChange={(e) => setDiagnosis(e.target.value)} autoFocus /></Field>
          <p className="muted small">A bill of {money(complete.consultation_fee)} is created when you save.</p>
          <div className="row"><button className="btn" onClick={() => { const a = complete; setComplete(null); act('Visit completed and bill created', () => api(`/appointments/${a.id}/complete`, { method: 'PATCH', body: { diagnosis } })); }}>Save and complete</button>
            <button className="btn ghost" onClick={() => setComplete(null)}>Close</button></div>
        </Modal>)}

      {resched && (
        <Modal title={`Reschedule with ${resched.doctor}`} onClose={() => setResched(null)}>
          <Field label="New date"><input type="date" min={isoToday()} value={rs.date} onChange={(e) => loadSlots(resched, e.target.value)} /></Field>
          <div className="slots" style={{ marginBottom: 14 }}>{rs.slots.map((s) => <button key={s} className="slot" aria-pressed={rs.slot === s} onClick={() => setRs({ ...rs, slot: s })}>{s}</button>)}</div>
          {rs.slots.length === 0 && <p className="muted">No free times on this date.</p>}
          <div className="row"><button className="btn" disabled={!rs.slot} onClick={() => { const a = resched; setResched(null); act('Appointment moved', () => api(`/appointments/${a.id}/reschedule`, { method: 'POST', body: { appointment_date: rs.date, time_slot: rs.slot } })); }}>Move appointment</button>
            <button className="btn ghost" onClick={() => setResched(null)}>Close</button></div>
        </Modal>)}
    </Page>
  );
}
