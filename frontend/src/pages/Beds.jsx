import { useState } from 'react';
import { api, money, fmtDateTime } from '../api.js';
import { useLoad, Page, Table, Badge, Notice, Modal, Field } from '../ui.jsx';

const WARDS = ['GENERAL', 'CABIN', 'ICU', 'EMERGENCY'];

export default function Beds({ user }) {
  const beds = useLoad(() => api('/beds'));
  const adm = useLoad(() => api('/admissions?status=ADMITTED'));
  const pats = useLoad(() => api('/patients'));
  const docs = useLoad(() => api('/doctors'));
  const [admit, setAdmit] = useState(null);
  const [f, setF] = useState({ patient_id: '', doctor_id: '', reason: '' });
  const [msg, setMsg] = useState(null);
  const reloadAll = () => { beds.reload(); adm.reload(); };

  async function act(text, fn) {
    setMsg(null);
    try { const r = await fn(); setMsg({ type: 'ok', text: typeof text === 'function' ? text(r) : text }); reloadAll(); }
    catch (e) { setMsg({ type: 'err', text: e.message }); reloadAll(); }
  }

  return (
    <Page title="Beds and admissions" sub="A bed holds one patient at a time. Status changes automatically on admission and discharge.">
      <Notice msg={msg || (beds.error && { type: 'err', text: beds.error })} />
      <div className="card">
        {WARDS.map((w) => {
          const list = beds.data?.filter((b) => b.ward_type === w) || [];
          if (!list.length) return null;
          return (
            <div className="wardgroup" key={w}>
              <h2>{w.charAt(0) + w.slice(1).toLowerCase()} ward <span className="muted small">{list.filter((b) => b.status === 'AVAILABLE').length} of {list.length} free</span></h2>
              <div className="beds">
                {list.map((b) => (
                  <div className={`bed ${b.status}`} key={b.id}>
                    <b>{b.bed_number}</b>
                    <span className="small">{money(b.daily_charge)} per day</span>
                    <div className="small"><Badge v={b.status} />{b.patient && <span> {b.patient}</span>}</div>
                    <div className="actions">
                      {b.status === 'AVAILABLE' && <button className="btn sm" onClick={() => { setAdmit(b); setF({ patient_id: '', doctor_id: '', reason: '' }); }}>Admit</button>}
                      {b.status === 'OCCUPIED' && <button className="btn ghost sm" onClick={() => act((r) => `Discharged. Bill of ${money(r.total_amount)} created.`, () => api(`/admissions/${b.admission_id}/discharge`, { method: 'PATCH' }))}>Discharge</button>}
                      {user.role === 'ADMIN' && b.status !== 'OCCUPIED' && <button className="btn ghost sm" onClick={() => act('Bed updated', () => api(`/beds/${b.id}`, { method: 'PATCH', body: { status: b.status === 'AVAILABLE' ? 'MAINTENANCE' : 'AVAILABLE' } }))}>{b.status === 'AVAILABLE' ? 'Maintenance' : 'Back in use'}</button>}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          );
        })}
      </div>

      <h2 style={{ margin: '24px 0 10px' }}>Currently admitted</h2>
      <Table rows={adm.data} empty="No admitted patients."
        cols={[
          { h: 'Patient', r: (a) => a.patient }, { h: 'Bed', r: (a) => `${a.bed_number} (${a.ward_type.toLowerCase()})` },
          { h: 'Attending doctor', r: (a) => a.doctor }, { h: 'Admitted', r: (a) => fmtDateTime(a.admitted_at) }, { h: 'Reason', r: (a) => a.reason },
        ]} />

      {admit && (
        <Modal title={`Admit to ${admit.bed_number}`} onClose={() => setAdmit(null)}>
          <Field label="Patient"><select value={f.patient_id} onChange={(e) => setF({ ...f, patient_id: e.target.value })}><option value="">Select a patient</option>{pats.data?.map((p) => <option key={p.id} value={p.id}>{p.name} ({p.phone})</option>)}</select></Field>
          <Field label="Attending doctor"><select value={f.doctor_id} onChange={(e) => setF({ ...f, doctor_id: e.target.value })}><option value="">Select a doctor</option>{docs.data?.map((d) => <option key={d.id} value={d.id}>{d.name} ({d.department})</option>)}</select></Field>
          <Field label="Reason for admission"><textarea value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })} /></Field>
          <div className="row"><button className="btn" disabled={!f.patient_id || !f.doctor_id || !f.reason.trim()}
            onClick={() => { const b = admit; setAdmit(null); act(`Patient admitted to ${b.bed_number}`, () => api('/admissions', { method: 'POST', body: { ...f, patient_id: Number(f.patient_id), doctor_id: Number(f.doctor_id), bed_id: b.id } })); }}>Admit patient</button>
            <button className="btn ghost" onClick={() => setAdmit(null)}>Close</button></div>
        </Modal>)}
    </Page>
  );
}
