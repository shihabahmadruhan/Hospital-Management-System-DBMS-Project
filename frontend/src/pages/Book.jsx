import { useState, useEffect } from 'react';
import { api, money, isoToday, fmtDate } from '../api.js';
import { useLoad, Page, Field, Notice } from '../ui.jsx';

export default function Book({ user }) {
  const staff = user.role !== 'PATIENT';
  const deps = useLoad(() => api('/departments'));
  const [dept, setDept] = useState('');
  const docs = useLoad(() => api('/doctors' + (dept ? `?department_id=${dept}` : '')), [dept]);
  const pats = useLoad(() => (staff ? api('/patients') : Promise.resolve([])), [staff]);
  const [doctorId, setDoctorId] = useState('');
  const [patientId, setPatientId] = useState('');
  const [date, setDate] = useState(isoToday(1));
  const [slots, setSlots] = useState(null);
  const [slot, setSlot] = useState('');
  const [msg, setMsg] = useState(null);
  const [ticket, setTicket] = useState(null);
  const doctor = docs.data?.find((d) => String(d.id) === String(doctorId));

  async function loadSlots() {
    setSlot('');
    if (!doctorId || !date) return setSlots(null);
    try { setSlots(await api(`/doctors/${doctorId}/slots?date=${date}`)); setMsg(null); }
    catch (e) { setMsg({ type: 'err', text: e.message }); }
  }
  useEffect(() => { loadSlots(); /* eslint-disable-next-line */ }, [doctorId, date]);

  async function confirm() {
    setMsg(null);
    try {
      const a = await api('/appointments', { method: 'POST', body: { doctor_id: Number(doctorId), appointment_date: date, time_slot: slot, ...(staff ? { patient_id: Number(patientId) } : {}) } });
      setTicket({ a, doctor, date, slot });
      loadSlots();
    } catch (e) { setMsg({ type: 'err', text: e.message }); loadSlots(); }
  }

  if (ticket) {
    return (
      <Page title="Appointment confirmed" sub="Keep this queue number. It restarts at 1 for each doctor every day.">
        <div className="ticket" aria-label={`Token number ${ticket.a.token_no}`}>
          <div className="info">
            <h3>{ticket.doctor.name}</h3>
            <p className="muted">{ticket.doctor.department}</p>
            <p><b>{fmtDate(ticket.date)}</b> at <b>{ticket.slot}</b></p>
            <p className="small muted">Consultation fee {money(ticket.doctor.consultation_fee)}, billed after the visit.</p>
          </div>
          <div className="stub"><small>Your token</small><b>{ticket.a.token_no}</b></div>
        </div>
        <div className="row" style={{ marginTop: 18 }}>
          <button className="btn" onClick={() => { setTicket(null); setSlot(''); }}>Book another visit</button>
          <a className="btn ghost" href="#appointments">View appointments</a>
        </div>
      </Page>
    );
  }

  return (
    <Page title={staff ? 'Book for a patient' : 'Book a visit'} sub="Choose a doctor and date, then pick a free time.">
      <Notice msg={msg} />
      <div className="card">
        <div className="formgrid">
          {staff && (
            <Field label="Patient">
              <select value={patientId} onChange={(e) => setPatientId(e.target.value)}>
                <option value="">Select a patient</option>
                {pats.data?.map((p) => <option key={p.id} value={p.id}>{p.name} ({p.phone})</option>)}
              </select>
            </Field>
          )}
          <Field label="Department">
            <select value={dept} onChange={(e) => { setDept(e.target.value); setDoctorId(''); }}>
              <option value="">All departments</option>
              {deps.data?.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
            </select>
          </Field>
          <Field label="Doctor">
            <select value={doctorId} onChange={(e) => setDoctorId(e.target.value)}>
              <option value="">Select a doctor</option>
              {docs.data?.map((d) => <option key={d.id} value={d.id} disabled={d.status !== 'AVAILABLE'}>{d.name} ({d.specialization}){d.status !== 'AVAILABLE' ? ' - on leave' : ''}</option>)}
            </select>
          </Field>
          <Field label="Date"><input type="date" min={isoToday()} value={date} onChange={(e) => setDate(e.target.value)} /></Field>
        </div>
        {doctor && <p className="muted small">Fee {money(doctor.consultation_fee)}. Up to {doctor.max_daily_patients} patients per day.</p>}
      </div>

      {slots && (
        <div className="card">
          <div className="row spread" style={{ marginBottom: 10 }}>
            <h2>Free times on {fmtDate(date)}</h2>
            <span className="muted small">{slots.booked} of {slots.daily_limit} places taken</span>
          </div>
          {slots.free.length === 0
            ? <p className="muted">{slots.doctor_status !== 'AVAILABLE' ? 'This doctor is on leave.' : slots.booked >= slots.daily_limit ? 'This doctor is fully booked for the day. Try another date.' : 'No free times on this date.'}</p>
            : <div className="slots">{slots.free.map((s) => <button key={s} className="slot" aria-pressed={slot === s} onClick={() => setSlot(s)}>{s}</button>)}</div>}
          <div style={{ marginTop: 16 }}>
            <button className="btn" disabled={!slot || (staff && !patientId)} onClick={confirm}>Confirm booking{slot ? ` at ${slot}` : ''}</button>
          </div>
        </div>
      )}
    </Page>
  );
}
