const router = require('express').Router();
const fs = require('fs');
const path = require('path');
const { query } = require('./db');
const { wrap, auth, need } = require('./util');

// The seven queries live in database/queries.sql, split at "-- Qn" markers so the report page shows the real SQL.
let text = '';
try { text = fs.readFileSync(path.join(__dirname, '..', 'database', 'queries.sql'), 'utf8'); }
catch (e) { console.error('queries.sql not found; reports disabled', e.message); }
const parts = text.split(/^-- Q(\d)\s+/m);
const QUERIES = {};
for (let i = 1; i < parts.length; i += 2) {
  const body = parts[i + 1];
  const nl = body.indexOf('\n');
  QUERIES[parts[i]] = { title: body.slice(0, nl).trim(), sql: body.slice(nl + 1).trim().replace(/;$/, '') };
}

router.get('/reports', auth('ADMIN'), (_req, res) => {
  res.json(Object.entries(QUERIES).map(([n, q]) => ({ n: Number(n), title: q.title, sql: q.sql + ';' })));
});

router.get('/reports/:n', auth('ADMIN'), wrap(async (req, res) => {
  const q = QUERIES[req.params.n];
  need(q, 'Report number must be 1 to 7');
  const { rows } = await query(q.sql);
  res.json({ n: Number(req.params.n), title: q.title, rows });
}));

router.get('/audit', auth('ADMIN'), wrap(async (req, res) => {
  const { rows } = await query(
    `SELECT l.id, l.created_at, l.action, l.details, l.ip_address, u.name AS user_name, u.role
     FROM audit_logs l LEFT JOIN users u ON u.id=l.user_id ORDER BY l.id DESC LIMIT $1`, [Math.min(Number(req.query.limit) || 100, 500)]);
  res.json(rows);
}));

router.get('/dashboard', auth('ADMIN', 'RECEPTIONIST'), wrap(async (_req, res) => {
  const [beds, appts, due, adm] = await Promise.all([
    query('SELECT * FROM bed_occupancy_view ORDER BY ward_type'),
    query(`SELECT COUNT(*) AS n FROM appointments WHERE appointment_date=CURRENT_DATE AND status<>'CANCELLED'`),
    query(`SELECT COALESCE(SUM(total_amount-amount_paid),0) AS due FROM bills WHERE payment_status<>'PAID'`),
    query(`SELECT COUNT(*) AS n FROM admissions WHERE status='ADMITTED'`),
  ]);
  res.json({ beds: beds.rows, appointments_today: appts.rows[0].n, amount_due: due.rows[0].due, admitted_now: adm.rows[0].n });
}));

module.exports = router;
