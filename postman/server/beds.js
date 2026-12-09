const router = require('express').Router();
const { query, tx, audit } = require('./db');
const { HttpError, wrap, auth, need, ip } = require('./util');

/* ---------- beds ---------- */
router.get('/beds', auth('ADMIN', 'RECEPTIONIST', 'DOCTOR'), wrap(async (_req, res) => {
  const { rows } = await query(
    `SELECT b.*, ad.id AS admission_id, u.name AS patient
     FROM beds b LEFT JOIN admissions ad ON ad.bed_id=b.id AND ad.status='ADMITTED'
     LEFT JOIN patients p ON p.id=ad.patient_id LEFT JOIN users u ON u.id=p.user_id
     ORDER BY b.ward_type, b.bed_number`);
  res.json(rows);
}));

router.get('/beds/occupancy', auth('ADMIN', 'RECEPTIONIST', 'DOCTOR'), wrap(async (_req, res) => {
  const { rows } = await query('SELECT * FROM bed_occupancy_view ORDER BY ward_type');
  res.json(rows);
}));

router.post('/beds', auth('ADMIN'), wrap(async (req, res) => {
  const { bed_number, ward_type, daily_charge } = req.body;
  need(bed_number && ward_type && Number(daily_charge) > 0, 'bed_number, ward_type and a positive daily_charge are required');
  const { rows } = await query('INSERT INTO beds (bed_number,ward_type,daily_charge) VALUES ($1,$2,$3) RETURNING *',
    [bed_number, ward_type, daily_charge]);
  res.status(201).json(rows[0]);
}));

// Admin toggles maintenance. Occupied beds cannot be touched (trigger owns OCCUPIED/AVAILABLE for stays).
router.patch('/beds/:id', auth('ADMIN'), wrap(async (req, res) => {
  const { status, daily_charge } = req.body;
  need(!status || ['AVAILABLE', 'MAINTENANCE'].includes(status), 'status can only be set to AVAILABLE or MAINTENANCE');
  const r = await tx(async (c) => {
    const b = await c.query('SELECT status FROM beds WHERE id=$1 FOR UPDATE', [req.params.id]);
    if (!b.rows[0]) throw new HttpError(404, 'Bed not found');
    if (b.rows[0].status === 'OCCUPIED' && status) throw new HttpError(409, 'Bed is occupied; discharge the patient first');
    const u = await c.query(
      `UPDATE beds SET status=COALESCE($2::"BedStatus",status), daily_charge=COALESCE($3,daily_charge) WHERE id=$1 RETURNING *`,
      [req.params.id, status ?? null, daily_charge ?? null]);
    return u.rows[0];
  });
  res.json(r);
}));

/* ---------- admissions ---------- */
const ADM_SQL = `
  SELECT ad.id, ad.patient_id, pu.name AS patient, ad.bed_id, b.bed_number, b.ward_type, b.daily_charge,
         ad.doctor_id, du.name AS doctor, ad.admitted_at, ad.discharged_at, ad.reason, ad.status,
         bl.id AS bill_id, bl.total_amount, bl.payment_status
  FROM admissions ad
  JOIN patients p ON p.id=ad.patient_id JOIN users pu ON pu.id=p.user_id
  JOIN beds b ON b.id=ad.bed_id JOIN doctors doc ON doc.id=ad.doctor_id JOIN users du ON du.id=doc.user_id
  LEFT JOIN bills bl ON bl.admission_id=ad.id`;

router.get('/admissions', auth('ADMIN', 'RECEPTIONIST', 'DOCTOR'), wrap(async (req, res) => {
  const active = req.query.status === 'ADMITTED';
  const { rows } = await query(`${ADM_SQL} ${active ? "WHERE ad.status='ADMITTED'" : ''} ORDER BY ad.admitted_at DESC LIMIT 200`);
  res.json(rows);
}));

// Admit: the trigger rejects unavailable beds, unique indexes reject double admissions, trigger marks bed OCCUPIED
router.post('/admissions', auth('ADMIN', 'RECEPTIONIST'), wrap(async (req, res) => {
  const { patient_id, bed_id, doctor_id, reason } = req.body;
  need(patient_id && bed_id && doctor_id && reason, 'patient_id, bed_id, doctor_id and reason are required');
  const r = await tx(async (c) => {
    const a = await c.query(
      `INSERT INTO admissions (patient_id,bed_id,doctor_id,reason) VALUES ($1,$2,$3,$4) RETURNING *`,
      [patient_id, bed_id, doctor_id, reason]);
    await audit(c, req.user.id, 'PATIENT_ADMITTED', `patient ${patient_id} to bed ${bed_id}, admission ${a.rows[0].id}`, ip(req));
    return a.rows[0];
  });
  res.status(201).json(r);
}));

// Discharge (Listing 11): status change (trigger frees the bed) + bill + audit
router.patch('/admissions/:id/discharge', auth('ADMIN', 'RECEPTIONIST'), wrap(async (req, res) => {
  const r = await tx(async (c) => {
    const u = await c.query(
      `UPDATE admissions SET status='DISCHARGED', discharged_at=NOW() WHERE id=$1 AND status='ADMITTED' RETURNING *`, [req.params.id]);
    if (!u.rows[0]) throw new HttpError(409, 'Admission not found or already discharged');
    const bill = await c.query(
      `INSERT INTO bills (admission_id,total_amount)
       SELECT ad.id, GREATEST(1, ad.discharged_at::date - ad.admitted_at::date) * bd.daily_charge
       FROM admissions ad JOIN beds bd ON bd.id=ad.bed_id WHERE ad.id=$1 RETURNING id,total_amount`, [req.params.id]);
    await audit(c, req.user.id, 'PATIENT_DISCHARGED', `admission ${req.params.id}`, ip(req));
    await audit(c, req.user.id, 'BILL_GENERATED', `bill ${bill.rows[0].id} for admission ${req.params.id}, total ${bill.rows[0].total_amount}`, ip(req));
    return { ...u.rows[0], bill_id: bill.rows[0].id, total_amount: bill.rows[0].total_amount };
  });
  res.json(r);
}));

module.exports = router;
