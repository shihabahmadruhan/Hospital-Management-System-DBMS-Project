import { useState } from 'react';
import { api, money } from '../api.js';
import { useLoad, Page, Table, Badge, Notice, Modal, Field } from '../ui.jsx';

export default function Manage() {
  const docs = useLoad(() => api('/doctors'));
  const deps = useLoad(() => api('/departments'));
  const users = useLoad(() => api('/users'));
  const [modal, setModal] = useState(null); // 'doctor' | 'department' | 'staff' | {edit: doctor}
  const [f, setF] = useState({});
  const [msg, setMsg] = useState(null);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  async function save(path, body, method = 'POST', text = 'Saved') {
    try { await api(path, { method, body }); setModal(null); setMsg({ type: 'ok', text }); docs.reload(); deps.reload(); users.reload(); }
    catch (e) { setMsg({ type: 'err', text: e.message }); }
  }
  const openModal = (m, init = {}) => { setF(init); setModal(m); setMsg(null); };

  return (
    <Page title="Doctors and staff" sub="Fees, daily limits, leave status, departments and staff accounts.">
      <Notice msg={msg} />
      <div className="row spread" style={{ marginBottom: 10 }}><h2>Doctors</h2><button className="btn" onClick={() => openModal('doctor', { department_id: deps.data?.[0]?.id, max_daily_patients: 20 })}>Add doctor</button></div>
      <Table rows={docs.data} cols={[
        { h: 'Name', r: (d) => d.name }, { h: 'Department', r: (d) => d.department }, { h: 'Specialization', r: (d) => d.specialization },
        { h: 'Fee', num: 1, r: (d) => money(d.consultation_fee) }, { h: 'Daily limit', num: 1, r: (d) => d.max_daily_patients }, { h: 'Status', r: (d) => <Badge v={d.status} /> },
        { h: '', r: (d) => <div className="row" style={{ gap: 6 }}>
          <button className="btn ghost sm" onClick={() => openModal({ edit: d }, { consultation_fee: d.consultation_fee, max_daily_patients: d.max_daily_patients })}>Edit fee and limit</button>
          <button className="btn ghost sm" onClick={() => save(`/doctors/${d.id}`, { status: d.status === 'AVAILABLE' ? 'ON_LEAVE' : 'AVAILABLE' }, 'PATCH', 'Doctor status updated')}>{d.status === 'AVAILABLE' ? 'Mark on leave' : 'Mark available'}</button></div> },
      ]} />

      <div className="row spread" style={{ margin: '26px 0 10px' }}><h2>Departments</h2><button className="btn" onClick={() => openModal('department', { floor_no: 1 })}>Add department</button></div>
      <Table rows={deps.data} cols={[{ h: 'Name', r: (d) => d.name }, { h: 'Floor', num: 1, r: (d) => d.floor_no }, { h: 'About', r: (d) => d.description }]} />

      <div className="row spread" style={{ margin: '26px 0 10px' }}><h2>User accounts</h2><button className="btn" onClick={() => openModal('staff', { role: 'RECEPTIONIST' })}>Add receptionist or admin</button></div>
      <Table rows={users.data} cols={[{ h: 'Name', r: (u) => u.name }, { h: 'Email', r: (u) => u.email }, { h: 'Phone', r: (u) => u.phone }, { h: 'Role', r: (u) => u.role.toLowerCase() }]} />

      {modal === 'doctor' && (
        <Modal title="Add doctor" onClose={() => setModal(null)}>
          <form onSubmit={(e) => { e.preventDefault(); save('/doctors', f, 'POST', 'Doctor added'); }}>
            <div className="formgrid">
              <Field label="Name"><input required value={f.name || ''} onChange={set('name')} /></Field>
              <Field label="Specialization"><input required value={f.specialization || ''} onChange={set('specialization')} /></Field>
              <Field label="Email"><input required type="email" value={f.email || ''} onChange={set('email')} /></Field>
              <Field label="Phone"><input required value={f.phone || ''} onChange={set('phone')} /></Field>
              <Field label="Department"><select value={f.department_id || ''} onChange={set('department_id')}>{deps.data?.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select></Field>
              <Field label="Consultation fee"><input required type="number" min="1" value={f.consultation_fee || ''} onChange={set('consultation_fee')} /></Field>
              <Field label="Daily patient limit"><input required type="number" min="1" value={f.max_daily_patients || ''} onChange={set('max_daily_patients')} /></Field>
              <Field label="First password"><input required minLength={6} type="password" value={f.password || ''} onChange={set('password')} /></Field>
            </div>
            <div className="row"><button className="btn">Add doctor</button><button type="button" className="btn ghost" onClick={() => setModal(null)}>Close</button></div>
          </form>
        </Modal>)}
      {modal?.edit && (
        <Modal title={`Edit ${modal.edit.name}`} onClose={() => setModal(null)}>
          <div className="formgrid">
            <Field label="Consultation fee"><input type="number" min="1" value={f.consultation_fee} onChange={set('consultation_fee')} /></Field>
            <Field label="Daily patient limit"><input type="number" min="1" value={f.max_daily_patients} onChange={set('max_daily_patients')} /></Field>
          </div>
          <p className="muted small">Existing bills keep the fee they were created with.</p>
          <div className="row"><button className="btn" onClick={() => save(`/doctors/${modal.edit.id}`, { consultation_fee: Number(f.consultation_fee), max_daily_patients: Number(f.max_daily_patients) }, 'PATCH', 'Doctor updated')}>Save</button><button className="btn ghost" onClick={() => setModal(null)}>Close</button></div>
        </Modal>)}
      {modal === 'department' && (
        <Modal title="Add department" onClose={() => setModal(null)}>
          <form onSubmit={(e) => { e.preventDefault(); save('/departments', f, 'POST', 'Department added'); }}>
            <Field label="Name"><input required value={f.name || ''} onChange={set('name')} /></Field>
            <Field label="Floor"><input required type="number" min="0" value={f.floor_no} onChange={set('floor_no')} /></Field>
            <Field label="Description"><input value={f.description || ''} onChange={set('description')} /></Field>
            <div className="row"><button className="btn">Add department</button><button type="button" className="btn ghost" onClick={() => setModal(null)}>Close</button></div>
          </form>
        </Modal>)}
      {modal === 'staff' && (
        <Modal title="Add staff account" onClose={() => setModal(null)}>
          <form onSubmit={(e) => { e.preventDefault(); save('/users', f, 'POST', 'Account created'); }}>
            <div className="formgrid">
              <Field label="Name"><input required value={f.name || ''} onChange={set('name')} /></Field>
              <Field label="Role"><select value={f.role} onChange={set('role')}><option value="RECEPTIONIST">Receptionist</option><option value="ADMIN">Admin</option></select></Field>
              <Field label="Email"><input required type="email" value={f.email || ''} onChange={set('email')} /></Field>
              <Field label="Phone"><input required value={f.phone || ''} onChange={set('phone')} /></Field>
            </div>
            <Field label="First password"><input required minLength={6} type="password" value={f.password || ''} onChange={set('password')} /></Field>
            <div className="row"><button className="btn">Create account</button><button type="button" className="btn ghost" onClick={() => setModal(null)}>Close</button></div>
          </form>
        </Modal>)}
    </Page>
  );
}
