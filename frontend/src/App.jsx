import { useState, useEffect } from 'react';
import { session } from './api.js';
import Login from './Login.jsx';
import Dashboard from './pages/Dashboard.jsx';
import Book from './pages/Book.jsx';
import Appointments from './pages/Appointments.jsx';
import Bills from './pages/Bills.jsx';
import Beds from './pages/Beds.jsx';
import Patients from './pages/Patients.jsx';
import Manage from './pages/Manage.jsx';
import Reports from './pages/Reports.jsx';
import Audit from './pages/Audit.jsx';

const NAV = {
  PATIENT: [['book', 'Book a visit', Book], ['appointments', 'My appointments', Appointments], ['bills', 'My bills', Bills]],
  DOCTOR: [['appointments', 'My patients today', Appointments]],
  RECEPTIONIST: [['dashboard', 'Dashboard', Dashboard], ['appointments', 'Appointments', Appointments], ['book', 'Book for a patient', Book],
    ['patients', 'Patients', Patients], ['beds', 'Beds and admissions', Beds], ['bills', 'Billing', Bills]],
  ADMIN: [['dashboard', 'Dashboard', Dashboard], ['appointments', 'Appointments', Appointments], ['book', 'Book for a patient', Book],
    ['patients', 'Patients', Patients], ['beds', 'Beds and admissions', Beds], ['bills', 'Billing', Bills],
    ['manage', 'Doctors and staff', Manage], ['reports', 'Reports', Reports], ['audit', 'Audit log', Audit]],
};

export default function App() {
  const [s, setS] = useState(session.get());
  const [route, setRoute] = useState(window.location.hash.slice(1));
  useEffect(() => {
    const h = () => setRoute(window.location.hash.slice(1));
    window.addEventListener('hashchange', h);
    return () => window.removeEventListener('hashchange', h);
  }, []);

  if (!s) return <Login onLogin={(v) => { session.set(v); window.location.hash = ''; setS(v); }} />;

  const nav = NAV[s.user.role];
  const current = nav.find((n) => n[0] === route) || nav[0];
  const Page = current[2];
  const logout = () => { session.clear(); setS(null); };

  return (
    <div className="shell">
      <nav className="rail" aria-label="Main">
        <div className="brand">
          <svg width="26" height="26" viewBox="0 0 26 26" aria-hidden="true"><rect width="26" height="26" rx="6" fill="#fff"/><path d="M10 5h6v5h5v6h-5v5h-6v-5H5v-6h5z" fill="#0A4349"/></svg>
          Hospital Management
        </div>
        {nav.map(([k, label]) => (
          <a key={k} href={`#${k}`} aria-current={current[0] === k ? 'page' : undefined}>{label}</a>
        ))}
        <div className="who">
          <b>{s.user.name}</b>{s.user.role.toLowerCase()}
          <div><a href="#" onClick={(e) => { e.preventDefault(); logout(); }} style={{ padding: '6px 0', color: '#fff', textDecoration: 'underline' }}>Log out</a></div>
        </div>
      </nav>
      <main className="main"><Page user={s.user} /></main>
    </div>
  );
}
