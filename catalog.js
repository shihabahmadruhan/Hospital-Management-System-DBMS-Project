// Departments, doctors, patients, staff accounts
const router = require('express').Router();
const bcrypt = require('bcryptjs');
const { query, tx } = require('./db');
const { HttpError, wrap, auth, need, isDate } = require('./util');
const { createPatient } = require('./auth');

/* ---------- departments ---------- */
router.get('/departments', wrap(async (_req, res) => {
  const { rows } = await query('SELECT * FROM departments ORDER BY name');
  res.json(rows);
}));
router.post('/departments', auth('ADMIN'), wrap(async (req, res) => {
  const { name, description, floor_no } = req.body;
  need(name, 'name is required');
  const { rows } = await query('INSERT INTO departments (name,description,floor_no) VALUES ($1,$2,$3) RETURNING *',
    [name.trim(), description || null, Number(floor_no ?? 0)]);
  res.status(201).json(rows[0]);
}));
router.put('/departments/:id', auth('ADMIN'), wrap(async (req, res) => {
  const { name, description, floor_no } = req.body;
  const { rows } = await query(
    `UPDATE departments SET name=COALESCE($2,name), description=COALESCE($3,description), floor_no=COALESCE($4,floor_no)
     WHERE id=$1 RETURNING *`, [req.params.id, name, description, floor_no]);
  if (!rows[0]) throw new HttpError(404, 'Department not found');
  res.json(rows[0]);
}));

/* ---------- doctors ---------- */
const DOCTOR_SQL = `
  SELECT doc.id, u.name, u.email, doc.department_id, d.name AS department, doc.specialization,
         doc.consultation_fee, doc.max_daily_patients, doc.status
  FROM doctors doc JOIN users u ON u.id=doc.user_id JOIN departments d ON d.id=doc.department_id`;

router.get('/doctors', auth(), wrap(async (req, res) => {
  const { rows } = await query(
    `${DOCTOR_SQL} WHERE ($1::int IS NULL OR doc.department_id=$1) ORDER BY d.name, u.name`,
    [req.query.department_id ? Number(req.query.department_id) : null]);
  res.json(rows);
}));

// Admin creates a doctor: user row + doctor row in one transaction
router.post('/doctors', auth('ADMIN'), wrap(async (req, res) => {
  const b = req.body;
  need(b.name && b.email && b.phone && b.password, 'name, email, phone, password are required');
  need(b.department_id && b.specialization, 'department_id and specialization are required');
  need(Number(b.consultation_fee) > 0, 'consultation_fee must be positive');
  const r = await tx(async (c) => {
    const hash = await bcrypt.hash(b.password, 10);
    const u = await c.query(`INSERT INTO users (name,email,phone,password,role) VALUES ($1,$2,$3,$4,'DOCTOR') RETURNING id`,
      [b.name.trim(), b.email.trim().toLowerCase(), b.phone.trim(), hash]);
    const d = await c.query(
      `INSERT INTO doctors (user_id,department_id,specialization,consultation_fee,max_daily_patients)
       VALUES ($1,$2,$3,$4,COALESCE($5,20)) RETURNING id`,
      [u.rows[0].id, b.department_id, b.specialization, b.consultation_fee, b.max_daily_patients ?? null]);
    return d.rows[0].id;
  });
  const { rows } = await query(`${DOCTOR_SQL} WHERE doc.id=$1`, [r]);
  res.status(201).json(rows[0]);
}));

router.patch('/doctors/:id', auth('ADMIN'), wrap(async (req, res) => {
  const { consultation_fee, max_daily_patients, status, department_id, specialization } = req.body;
  const { rowCount } = await query(
    `UPDATE doctors SET consultation_fee=COALESCE($2,consultation_fee), max_daily_patients=COALESCE($3,max_daily_patients),
       status=COALESCE($4::"DoctorStatus",status), department_id=COALESCE($5,department_id),
       specialization=COALESCE($6,specialization) WHERE id=$1`,
    [req.params.id, consultation_fee ?? null, max_daily_patients ?? null, status ?? null, department_id ?? null, specialization ?? null]);
  if (!rowCount) throw new HttpError(404, 'Doctor not found');
  const { rows } = await query(`${DOCTOR_SQL} WHERE doc.id=$1`, [req.params.id]);
  res.json(rows[0]);
}));

/* ---------- patients (staff) ---------- */
router.get('/patients', auth('ADMIN', 'RECEPTIONIST', 'DOCTOR'), wrap(async (req, res) => {
  const q = `%${(req.query.q || '').trim()}%`;
  const { rows } = await query(
    `SELECT p.id, u.name, u.email, u.phone, p.date_of_birth, p.gender, p.blood_group, p.emergency_contact
     FROM patients p JOIN users u ON u.id=p.user_id
     WHERE u.name ILIKE $1 OR u.phone ILIKE $1 OR u.email ILIKE $1 ORDER BY u.name LIMIT 100`, [q]);
  res.json(rows);
}));

// Walk-in patient registered by the receptionist (default password = phone number)
router.post('/patients', auth('ADMIN', 'RECEPTIONIST'), wrap(async (req, res) => {
  need(req.body.phone, 'phone is required');
  const r = await tx((c) => createPatient(c, req.body, req.body.phone));
  res.status(201).json({ patient_id: r.patientId, user: r.user, note: 'Initial password is the phone number' });
}));

/* ---------- users (admin) ---------- */
router.get('/users', auth('ADMIN'), wrap(async (_req, res) => {
  const { rows } = await query('SELECT id,name,email,phone,role,created_at FROM users ORDER BY id');
  res.json(rows);
}));
router.post('/users', auth('ADMIN'), wrap(async (req, res) => {
  const { name, email, phone, password, role } = req.body;
  need(['ADMIN', 'RECEPTIONIST'].includes(role), 'Use this route for ADMIN or RECEPTIONIST accounts (doctors: POST /doctors)');
  need(name && email && phone && password, 'name, email, phone, password are required');
  const hash = await bcrypt.hash(password, 10);
  const { rows } = await query(
    `INSERT INTO users (name,email,phone,password,role) VALUES ($1,$2,$3,$4,$5) RETURNING id,name,email,role`,
    [name.trim(), email.trim().toLowerCase(), phone.trim(), hash, role]);
  res.status(201).json(rows[0]);
}));

module.exports = router;
