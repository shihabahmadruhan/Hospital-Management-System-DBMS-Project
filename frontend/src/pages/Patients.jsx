import { useState } from 'react';
import { api, fmtDate } from '../api.js';
import { useLoad, Page, Table, Notice, Modal, Field } from '../ui.jsx';

const blank = { name: '', phone: '', email: '', date_of_birth: '', gender: 'MALE', blood_group: '', emergency_contact: '', address: '' };

export default function Patients() {
  const [q, setQ] = useState('');
  const { data, error, reload } = useLoad(() => api(`/patients?q=${encodeURIComponent(q)}`), [q]);
  const [open, setOpen] = useState(false);
  const [f, setF] = useState(blank);
  const [msg, setMsg] = useState(null);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  async function save(e) {
    e.preventDefault();
    try {
      const r = await api('/patients', { method: 'POST', body: { ...f, blood_group: f.blood_group || null } });
      setOpen(false); setF(blank); setMsg({ type: 'ok', text: `${r.user.name} registered. ${r.note}.` }); reload();
    } catch (err) { setMsg({ type: 'err', text: err.message }); }
  }

  return (
    <Page title="Patients" sub="Register walk-in patients at the desk." actions={<>
      <input aria-label="Search patients" placeholder="Search name, phone or email" value={q} onChange={(e) => setQ(e.target.value)} style={{ width: 240 }} />
      <button className="btn" onClick={() => { setOpen(true); setMsg(null); }}>Register walk-in</button></>}>
      <Notice msg={msg || (error && { type: 'err', text: error })} />
      <Table rows={data} empty="No patients found."
        cols={[{ h: 'Name', r: (p) => p.name }, { h: 'Phone', r: (p) => p.phone }, { h: 'Email', r: (p) => p.email },
          { h: 'Date of birth', r: (p) => fmtDate(p.date_of_birth) }, { h: 'Gender', r: (p) => p.gender.toLowerCase() },
          { h: 'Blood group', r: (p) => (p.blood_group || '').replace('_POS', '+').replace('_NEG', '-') }, { h: 'Emergency contact', r: (p) => p.emergency_contact }]} />
      {open && (
        <Modal title="Register walk-in patient" onClose={() => setOpen(false)}>
          <form onSubmit={save}>
            <Field label="Full name"><input required value={f.name} onChange={set('name')} /></Field>
            <div className="formgrid">
              <Field label="Phone"><input required value={f.phone} onChange={set('phone')} /></Field>
              <Field label="Email"><input required type="email" value={f.email} onChange={set('email')} /></Field>
              <Field label="Date of birth"><input required type="date" value={f.date_of_birth} onChange={set('date_of_birth')} /></Field>
              <Field label="Gender"><select value={f.gender} onChange={set('gender')}><option value="MALE">Male</option><option value="FEMALE">Female</option><option value="OTHER">Other</option></select></Field>
              <Field label="Blood group"><select value={f.blood_group} onChange={set('blood_group')}><option value="">Not known</option>{['A_POS', 'A_NEG', 'B_POS', 'B_NEG', 'AB_POS', 'AB_NEG', 'O_POS', 'O_NEG'].map((b) => <option key={b} value={b}>{b.replace('_POS', '+').replace('_NEG', '-')}</option>)}</select></Field>
              <Field label="Emergency contact"><input required value={f.emergency_contact} onChange={set('emergency_contact')} /></Field>
            </div>
            <Field label="Address"><input value={f.address} onChange={set('address')} /></Field>
            <p className="muted small">The patient's first password is their phone number.</p>
            <div className="row"><button className="btn">Register patient</button><button type="button" className="btn ghost" onClick={() => setOpen(false)}>Close</button></div>
          </form>
        </Modal>)}
    </Page>
  );
}
