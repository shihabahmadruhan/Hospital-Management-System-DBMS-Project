const router = require('express').Router();
const bcrypt = require('bcryptjs');
const { query, tx, audit } = require('./db');
const { HttpError, wrap, sign, auth, need, ip, isDate } = require('./util');

const GENDERS = ['MALE', 'FEMALE', 'OTHER'];
const BLOOD = ['A_POS', 'A_NEG', 'B_POS', 'B_NEG', 'AB_POS', 'AB_NEG', 'O_POS', 'O_NEG'];

// Creates user + patient profile in one transaction
async function createPatient(client, b, password) {
  need(b.name && b.email && b.phone, 'name, email and phone are required');
  need(isDate(b.date_of_birth), 'date_of_birth must be YYYY-MM-DD');
  need(GENDERS.includes(b.gender), 'gender must be MALE, FEMALE or OTHER');
  need(!b.blood_group || BLOOD.includes(b.blood_group), 'invalid blood_group');
  need(b.emergency_contact, 'emergency_contact is required');
  const hash = await bcrypt.hash(password, 10);
  const u = await client.query(
    `INSERT INTO users (name,email,phone,password,role) VALUES ($1,$2,$3,$4,'PATIENT') RETURNING id,name,email,role`,
    [b.name.trim(), b.email.trim().toLowerCase(), b.phone.trim(), hash]);
  const p = await client.query(
    `INSERT INTO patients (user_id,date_of_birth,gender,blood_group,address,emergency_contact)
     VALUES ($1,$2,$3,$4,$5,$6) RETURNING id`,
    [u.rows[0].id, b.date_of_birth, b.gender, b.blood_group || null, b.address || null, b.emergency_contact]);
  return { user: u.rows[0], patientId: p.rows[0].id };
}

router.post('/register', wrap(async (req, res) => {
  need(req.body.password && req.body.password.length >= 6, 'Password must be at least 6 characters');
  const r = await tx((c) => createPatient(c, req.body, req.body.password));
  res.status(201).json({ token: sign(r.user), user: r.user });
}));

router.post('/login', wrap(async (req, res) => {
  const { email, password } = req.body;
  need(email && password, 'email and password are required');
  const { rows } = await query('SELECT * FROM users WHERE email=$1', [email.trim().toLowerCase()]);
  const u = rows[0];
  const ok = u && (await bcrypt.compare(password, u.password));
  if (!ok) {
    await tx((c) => audit(c, u ? u.id : null, 'LOGIN', `failed login for ${email}`, ip(req)));
    throw new HttpError(401, 'Wrong email or password');
  }
  await tx((c) => audit(c, u.id, 'LOGIN', 'login ok', ip(req)));
  res.json({ token: sign(u), user: { id: u.id, name: u.name, email: u.email, role: u.role } });
}));

router.get('/me', auth(), wrap(async (req, res) => {
  const { rows } = await query(
    `SELECT u.id,u.name,u.email,u.phone,u.role,p.id AS patient_id,d.id AS doctor_id
     FROM users u LEFT JOIN patients p ON p.user_id=u.id LEFT JOIN doctors d ON d.user_id=u.id WHERE u.id=$1`,
    [req.user.id]);
  res.json(rows[0]);
}));

module.exports = { router, createPatient };
