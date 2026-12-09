import { useState } from 'react';
import { api } from './api.js';
import { Field, Notice } from './ui.jsx';

const DEMOS = [['Patient', 'patient1@hms.test'], ['Doctor', 'rahman@hms.test'], ['Receptionist', 'reception@hms.test'], ['Admin', 'admin@hms.test']];

export default function Login({ onLogin }) {
  const [tab, setTab] = useState('login');
  const [f, setF] = useState({ email: '', password: '', name: '', phone: '', date_of_birth: '', gender: 'MALE', blood_group: '', emergency_contact: '', address: '' });
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  async function submit(e) {
    e.preventDefault(); setBusy(true); setMsg(null);
    try {
      const body = tab === 'login' ? { email: f.email, password: f.password } : { ...f, blood_group: f.blood_group || null };
      onLogin(await api(tab === 'login' ? '/auth/login' : '/auth/register', { method: 'POST', body }));
    } catch (err) { setMsg({ type: 'err', text: err.message }); }
    setBusy(false);
  }

  return (
    <div className="auth">
      <section className="hero">
        <h1>One doctor, one slot. One bed, one patient.</h1>
        <p>Appointments get a queue number, beds stay accurate after every admission and discharge, and every bill is calculated from stored fees. The database enforces the rules, not just the screens.</p>
      </section>
      <section className="panel">
        <div className="tabs" role="tablist">
          <button role="tab" aria-selected={tab === 'login'} onClick={() => setTab('login')}>Log in</button>
          <button role="tab" aria-selected={tab === 'register'} onClick={() => setTab('register')}>Register as patient</button>
        </div>
        <Notice msg={msg} />
        <form onSubmit={submit}>
          {tab === 'register' && (
            <>
              <Field label="Full name"><input required value={f.name} onChange={set('name')} /></Field>
              <div className="formgrid">
                <Field label="Phone"><input required value={f.phone} onChange={set('phone')} inputMode="tel" /></Field>
                <Field label="Date of birth"><input required type="date" value={f.date_of_birth} onChange={set('date_of_birth')} /></Field>
                <Field label="Gender"><select value={f.gender} onChange={set('gender')}><option value="MALE">Male</option><option value="FEMALE">Female</option><option value="OTHER">Other</option></select></Field>
                <Field label="Blood group (optional)">
                  <select value={f.blood_group} onChange={set('blood_group')}><option value="">Not sure</option>
                    {['A_POS', 'A_NEG', 'B_POS', 'B_NEG', 'AB_POS', 'AB_NEG', 'O_POS', 'O_NEG'].map((b) => <option key={b} value={b}>{b.replace('_POS', '+').replace('_NEG', '-')}</option>)}
                  </select></Field>
              </div>
              <Field label="Emergency contact number"><input required value={f.emergency_contact} onChange={set('emergency_contact')} inputMode="tel" /></Field>
              <Field label="Address (optional)"><input value={f.address} onChange={set('address')} /></Field>
            </>
          )}
          <Field label="Email"><input required type="email" value={f.email} onChange={set('email')} autoComplete="email" /></Field>
          <Field label="Password"><input required type="password" minLength={6} value={f.password} onChange={set('password')} autoComplete={tab === 'login' ? 'current-password' : 'new-password'} /></Field>
          <button className="btn" disabled={busy} style={{ width: '100%' }}>{busy ? 'Please wait' : tab === 'login' ? 'Log in' : 'Create account'}</button>
        </form>
        {tab === 'login' && (
          <div className="demo">
            <span className="small muted">Demo accounts (password: password123)</span>
            <div className="row">
              {DEMOS.map(([l, e]) => <button key={e} type="button" className="btn ghost sm" onClick={() => setF({ ...f, email: e, password: 'password123' })}>{l}</button>)}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
