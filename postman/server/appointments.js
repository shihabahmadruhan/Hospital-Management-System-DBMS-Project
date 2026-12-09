const router = require('express').Router();
const { query, tx, audit } = require('./db');
const { HttpError, wrap, auth, need, isDate, isTime, today, ip } = require('./util');

/* ---------- slot generation (no schedule table: fixed length from env) ---------- */
function allSlots() {
  const toMin = (s) => { const [h, m] = s.split(':').map(Number); return h * 60 + m; };
  const start = toMin(process.env.CLINIC_START || '09:00');
  const end = toMin(process.env.CLINIC_END || '17:00');
  const len = Number(process.env.SLOT_MINUTES || 20);
  const out = [];
  for (let t = start; t + len <= end; t += len)
    out.push(`${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`);
  return out;
}

router.get('/doctors/:id/slots', auth(), wrap(async (req, res) => {
  const date = req.query.date;
  need(isDate(date), 'date=YYYY-MM-DD is required');
  const d = await query('SELECT status,max_daily_patients FROM doctors WHERE id=$1', [req.params.id]);
  if (!d.rows[0]) throw new HttpError(404, 'Doctor not found');
  const taken = await query(
    `SELECT to_char(time_slot,'HH24:MI') AS t FROM appointments
     WHERE doctor_id=$1 AND appointment_date=$2 AND status<>'CANCELLED'`, [req.params.id, date]);
  const takenSet = new Set(taken.rows.map((r) => r.t));
  const full = takenSet.size >= d.rows[0].max_daily_patients;
  res.json({
    date, doctor_status: d.rows[0].status, booked: takenSet.size, daily_limit: d.rows[0].max_daily_patients,
    free: d.rows[0].status === 'AVAILABLE' && !full && date >= today() ? allSlots().filter((s) => !takenSet.has(s)) : [],
  });
}));

/* ---------- booking transaction (Listing 10 in the proposal) ---------- */
async function book(c, { patientId, doctorId, date, slot, actorId, ipAddr }) {
  need(isDate(date), 'appointment_date must be YYYY-MM-DD');
  need(isTime(slot), 'time_slot must be HH:MM');
  need(date >= today(), 'Booking dates in the past are not allowed');
  need(allSlots().includes(slot.slice(0, 5)), `time_slot must be one of the clinic slots (${allSlots()[0]}-${process.env.CLINIC_END || '17:00'})`);
  // 1. lock doctor row so simultaneous bookings for this doctor queue up
  const d = await c.query('SELECT status, max_daily_patients FROM doctors WHERE id=$1 FOR UPDATE', [doctorId]);
  if (!d.rows[0]) throw new HttpError(404, 'Doctor not found');
  if (d.rows[0].status !== 'AVAILABLE') throw new HttpError(409, 'Doctor is on leave');
  // 2. daily limit
  const cnt = await c.query(
    `SELECT COUNT(*) AS n FROM appointments WHERE doctor_id=$1 AND appointment_date=$2 AND status<>'CANCELLED'`, [doctorId, date]);
  if (cnt.rows[0].n >= d.rows[0].max_daily_patients) throw new HttpError(409, "Doctor's daily limit is reached for that date");
  // 3. next token (restarts at 1 for every doctor and date; cancelled tokens are not reused)
  const t = await c.query(
    'SELECT COALESCE(MAX(token_no),0)+1 AS next_token FROM appointments WHERE doctor_id=$1 AND appointment_date=$2', [doctorId, date]);
  // 4. insert: partial unique indexes reject a taken slot (-> 409)
  const a = await c.query(
    `INSERT INTO appointments (patient_id,doctor_id,appointment_date,time_slot,token_no)
     VALUES ($1,$2,$3,$4,$5) RETURNING *`, [patientId, doctorId, date, slot, t.rows[0].next_token]);
  // 5. audit entry in the same transaction
  await audit(c, actorId, 'APPOINTMENT_BOOKED', `doctor ${doctorId} on ${date} ${slot} token ${a.rows[0].token_no}`, ipAddr);
  return a.rows[0];
}

async function patientIdOf(userId) {
  const { rows } = await query('SELECT id FROM patients WHERE user_id=$1', [userId]);
  if (!rows[0]) throw new HttpError(400, 'No patient profile for this account');
  return rows[0].id;
}

router.post('/appointments', auth('PATIENT', 'RECEPTIONIST', 'ADMIN'), wrap(async (req, res) => {
  const b = req.body;
  need(b.doctor_id, 'doctor_id is required');
  const patientId = req.user.role === 'PATIENT' ? await patientIdOf(req.user.id) : b.patient_id;
  need(patientId, 'patient_id is required');
  const a = await tx((c) => book(c, {
    patientId, doctorId: b.doctor_id, date: b.appointment_date, slot: b.time_slot, actorId: req.user.id, ipAddr: ip(req) }));
  res.status(201).json(a);
}));

const LIST_SQL = `
  SELECT a.id, a.appointment_date, to_char(a.time_slot,'HH24:MI') AS time_slot, a.token_no, a.status, a.diagnosis,
         a.patient_id, pu.name AS patient, a.doctor_id, du.name AS doctor, dep.name AS department,
         doc.consultation_fee, b.id AS bill_id, b.payment_status
  FROM appointments a
  JOIN patients p ON p.id=a.patient_id JOIN users pu ON pu.id=p.user_id
  JOIN doctors doc ON doc.id=a.doctor_id JOIN users du ON du.id=doc.user_id
  JOIN departments dep ON dep.id=doc.department_id
  LEFT JOIN bills b ON b.appointment_id=a.id`;

router.get('/appointments', auth(), wrap(async (req, res) => {
  const where = []; const params = [];
  if (req.user.role === 'PATIENT') { params.push(req.user.id); where.push(`p.user_id=$${params.length}`); }
  if (req.user.role === 'DOCTOR') { params.push(req.user.id); where.push(`doc.user_id=$${params.length}`); }
  if (req.query.date) { params.push(req.query.date); where.push(`a.appointment_date=$${params.length}`); }
  if (req.query.status) { params.push(req.query.status); where.push(`a.status=$${params.length}::"AppointmentStatus"`); }
  const { rows } = await query(
    `${LIST_SQL} ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
     ORDER BY a.appointment_date DESC, a.time_slot LIMIT 300`, params);
  res.json(rows);
}));

// Load one appointment and check that this user may act on it
async function loadFor(c, id, user, { lock = true } = {}) {
  const { rows } = await c.query(
    `SELECT a.*, p.user_id AS patient_user, doc.user_id AS doctor_user, doc.consultation_fee
     FROM appointments a JOIN patients p ON p.id=a.patient_id JOIN doctors doc ON doc.id=a.doctor_id
     WHERE a.id=$1 ${lock ? 'FOR UPDATE OF a' : ''}`, [id]);
  const a = rows[0];
  if (!a) throw new HttpError(404, 'Appointment not found');
  if (user.role === 'PATIENT' && a.patient_user !== user.id) throw new HttpError(403, 'Not your appointment');
  if (user.role === 'DOCTOR' && a.doctor_user !== user.id) throw new HttpError(403, 'Not your appointment');
  return a;
}

router.patch('/appointments/:id/cancel', auth('PATIENT', 'RECEPTIONIST', 'ADMIN'), wrap(async (req, res) => {
  const r = await tx(async (c) => {
    const a = await loadFor(c, req.params.id, req.user);
    if (!['BOOKED', 'CHECKED_IN'].includes(a.status)) throw new HttpError(409, `Cannot cancel a ${a.status} appointment`);
    const u = await c.query(`UPDATE appointments SET status='CANCELLED' WHERE id=$1 RETURNING *`, [a.id]);
    await audit(c, req.user.id, 'APPOINTMENT_CANCELLED', `appointment ${a.id}`, ip(req));
    return u.rows[0];
  });
  res.json(r);
}));

// Reschedule = cancel + new booking in ONE transaction
router.post('/appointments/:id/reschedule', auth('PATIENT', 'RECEPTIONIST', 'ADMIN'), wrap(async (req, res) => {
  const r = await tx(async (c) => {
    const a = await loadFor(c, req.params.id, req.user);
    if (!['BOOKED', 'CHECKED_IN'].includes(a.status)) throw new HttpError(409, `Cannot reschedule a ${a.status} appointment`);
    await c.query(`UPDATE appointments SET status='CANCELLED' WHERE id=$1`, [a.id]);
    await audit(c, req.user.id, 'APPOINTMENT_CANCELLED', `appointment ${a.id} (rescheduled)`, ip(req));
    return book(c, { patientId: a.patient_id, doctorId: req.body.doctor_id || a.doctor_id,
      date: req.body.appointment_date, slot: req.body.time_slot, actorId: req.user.id, ipAddr: ip(req) });
  });
  res.status(201).json(r);
}));

router.patch('/appointments/:id/check-in', auth('RECEPTIONIST', 'ADMIN'), wrap(async (req, res) => {
  const r = await tx(async (c) => {
    const a = await loadFor(c, req.params.id, req.user);
    if (a.status !== 'BOOKED') throw new HttpError(409, `Cannot check in a ${a.status} appointment`);
    const u = await c.query(`UPDATE appointments SET status='CHECKED_IN' WHERE id=$1 RETURNING *`, [a.id]);
    await audit(c, req.user.id, 'STATUS_CHANGED', `appointment ${a.id} BOOKED -> CHECKED_IN`, ip(req));
    return u.rows[0];
  });
  res.json(r);
}));

router.patch('/appointments/:id/no-show', auth('RECEPTIONIST', 'ADMIN', 'DOCTOR'), wrap(async (req, res) => {
  const r = await tx(async (c) => {
    const a = await loadFor(c, req.params.id, req.user);
    if (!['BOOKED', 'CHECKED_IN'].includes(a.status)) throw new HttpError(409, `Cannot mark a ${a.status} appointment`);
    const u = await c.query(`UPDATE appointments SET status='NO_SHOW' WHERE id=$1 RETURNING *`, [a.id]);
    await audit(c, req.user.id, 'STATUS_CHANGED', `appointment ${a.id} -> NO_SHOW`, ip(req));
    return u.rows[0];
  });
  res.json(r);
}));

// Doctor completes the visit: diagnosis + visit bill in one transaction
router.patch('/appointments/:id/complete', auth('DOCTOR', 'ADMIN'), wrap(async (req, res) => {
  const r = await tx(async (c) => {
    const a = await loadFor(c, req.params.id, req.user);
    if (!['BOOKED', 'CHECKED_IN'].includes(a.status)) throw new HttpError(409, `Cannot complete a ${a.status} appointment`);
    const u = await c.query(
      `UPDATE appointments SET status='COMPLETED', diagnosis=$2 WHERE id=$1 RETURNING *`, [a.id, req.body.diagnosis || null]);
    const bill = await c.query(
      `INSERT INTO bills (appointment_id,total_amount) VALUES ($1,$2) RETURNING id,total_amount`, [a.id, a.consultation_fee]);
    await audit(c, req.user.id, 'STATUS_CHANGED', `appointment ${a.id} -> COMPLETED`, ip(req));
    await audit(c, req.user.id, 'BILL_GENERATED', `bill ${bill.rows[0].id} for appointment ${a.id}, total ${bill.rows[0].total_amount}`, ip(req));
    return { ...u.rows[0], bill_id: bill.rows[0].id };
  });
  res.json(r);
}));

module.exports = router;
