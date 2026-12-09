import { api, fmtDateTime } from '../api.js';
import { useLoad, Page, Table, Notice, Badge } from '../ui.jsx';

export default function Audit() {
  const { data, error, reload } = useLoad(() => api('/audit?limit=200'));
  return (
    <Page title="Audit log" sub="Who did what, and when. Entries are written in the same transaction as the action."
      actions={<button className="btn ghost" onClick={reload}>Refresh</button>}>
      <Notice msg={error && { type: 'err', text: error }} />
      <Table rows={data} cols={[
        { h: 'When', r: (l) => fmtDateTime(l.created_at) },
        { h: 'User', r: (l) => (l.user_name ? `${l.user_name} (${l.role.toLowerCase()})` : 'unknown') },
        { h: 'Action', r: (l) => <Badge v={l.action} /> }, { h: 'Details', r: (l) => l.details }, { h: 'IP', r: (l) => l.ip_address },
      ]} />
    </Page>
  );
}
