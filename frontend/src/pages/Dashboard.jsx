import { api, money } from '../api.js';
import { useLoad, Page, Notice, Table } from '../ui.jsx';

export default function Dashboard() {
  const { data, error } = useLoad(() => api('/dashboard'));
  return (
    <Page title="Dashboard" sub="Today at a glance">
      <Notice msg={error && { type: 'err', text: error }} />
      {data && (
        <>
          <div className="grid cols-4">
            <div className="stat"><b>{data.appointments_today}</b><span>Appointments today</span></div>
            <div className="stat"><b>{data.admitted_now}</b><span>Patients admitted now</span></div>
            <div className="stat"><b>{money(data.amount_due)}</b><span>Unpaid on open bills</span></div>
          </div>
          <h2 style={{ margin: '24px 0 10px' }}>Bed availability by ward</h2>
          <Table
            cols={[
              { h: 'Ward', r: (r) => r.ward_type.toLowerCase() },
              { h: 'Available', num: 1, r: (r) => r.available },
              { h: 'Occupied', num: 1, r: (r) => r.occupied },
              { h: 'Maintenance', num: 1, r: (r) => r.maintenance },
              { h: 'Total', num: 1, r: (r) => r.total },
            ]}
            rows={data.beds}
          />
        </>
      )}
    </Page>
  );
}
