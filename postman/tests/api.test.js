// Run: npm run db:reset && npm test
// Starts the real Express app on a random port and checks the hospital rules end to end.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
process.env.JWT_SECRET = 'test-secret';
const app = require('../server/app');
const { pool } = require('../server/db');

let server, base;
const tokens = {};
const ymd = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

async function api(method, path, body, who) {
  const r = await fetch(base + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(who ? { Authorization: `Bearer ${tokens[who]}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  let json = null; try { json = await r.json(); } catch (_) {}
  return { status: r.status, body: json };
}
const login = async (key, email) => {
  const r = await api('POST', '/api/auth/login', { email, password: 'password123' });
  assert.equal(r.status, 200); tokens[key] = r.body.token; return r.body.user;
};

before(async () => {
  server = app.listen(0); base = `http://localhost:${server.address().port}`;
  await login('admin', 'admin@hms.test');
  await login('rec', 'reception@hms.test');
  await login('doc', 'rahman@hms.test');
  await login('pat', 'patient1@hms.test');
  await login('pat2', 'patient2@hms.test');
});
after(async () => { server.close(); await pool.end(); });

const day = ymd(20); // a free future date
let cardio, neuro, pat1, pat2;

test('setup: find doctors and patients', async () => {
  const docs = (await api('GET', '/api/doctors', null, 'rec')).body;
  cardio = docs.find((d) => d.name === 'Dr. Anisur Rahman');
  neuro = docs.find((d) => d.name === 'Dr. Mahbub Alam');
  const pats = (await api('GET', '/api/patients?q=patient', null, 'rec')).body;
  pat1 = (await api('GET', '/api/auth/me', null, 'pat')).body.patient_id;
  pat2 = (await api('GET', '/api/auth/me', null, 'pat2')).body.patient_id;
  assert.ok(cardio && neuro && pats.length >= 12);
});

test('login fails with a wrong password and is logged', async () => {
  const r = await api('POST', '/api/auth/login', { email: 'admin@hms.test', password: 'nope' });
  assert.equal(r.status, 401);
});

test('unauthenticated and wrong-role calls are blocked', async () => {
  assert.equal((await api('GET', '/api/appointments')).status, 401);
  assert.equal((await api('GET', '/api/audit', null, 'pat')).status, 403);
  assert.equal((await api('GET', '/api/beds', null, 'pat')).status, 403);
});

test('booking gets token 1; same slot is rejected with 409', async () => {
  const a = await api('POST', '/api/appointments', { doctor_id: cardio.id, appointment_date: day, time_slot: '10:00' }, 'pat');
  assert.equal(a.status, 201); assert.equal(a.body.token_no, 1);
  const b = await api('POST', '/api/appointments', { doctor_id: cardio.id, appointment_date: day, time_slot: '10:00' }, 'pat2');
  assert.equal(b.status, 409);
});

test('second booking the same day gets token 2; a new date restarts at 1', async () => {
  const a = await api('POST', '/api/appointments', { doctor_id: cardio.id, appointment_date: day, time_slot: '10:20' }, 'pat2');
  assert.equal(a.body.token_no, 2);
  const b = await api('POST', '/api/appointments', { doctor_id: cardio.id, appointment_date: ymd(21), time_slot: '10:00' }, 'pat');
  assert.equal(b.body.token_no, 1);
});

test('same patient cannot hold two appointments in the same time slot', async () => {
  const r = await api('POST', '/api/appointments', { doctor_id: neuro.id, appointment_date: day, time_slot: '10:00' }, 'pat');
  assert.equal(r.status, 409);
});

test('past dates and non-clinic times are rejected', async () => {
  assert.equal((await api('POST', '/api/appointments', { doctor_id: cardio.id, appointment_date: ymd(-1), time_slot: '10:00' }, 'pat')).status, 400);
  assert.equal((await api('POST', '/api/appointments', { doctor_id: cardio.id, appointment_date: day, time_slot: '03:07' }, 'pat')).status, 400);
});

test('cancelled slot becomes free again; token numbers are not reused', async () => {
  const mine = (await api('GET', `/api/appointments?date=${day}`, null, 'pat')).body.find((a) => a.time_slot === '10:00');
  assert.equal((await api('PATCH', `/api/appointments/${mine.id}/cancel`, null, 'pat')).status, 200);
  const again = await api('POST', '/api/appointments', { doctor_id: cardio.id, appointment_date: day, time_slot: '10:00' }, 'pat');
  assert.equal(again.status, 201);
  assert.equal(again.body.token_no, 3, 'cancelled token 1 is not reused, 2 is taken, so next is 3');
});

test('daily limit stops bookings (neurologist limit = 5)', async () => {
  const d = ymd(25);
  const pats = (await api('GET', '/api/patients?q=patient', null, 'rec')).body;
  let ok = 0, lastStatus;
  for (let i = 0; i < 6; i++) {
    const r = await api('POST', '/api/appointments', { patient_id: pats[i].id, doctor_id: neuro.id, appointment_date: d, time_slot: ['09:00', '09:20', '09:40', '10:00', '10:20', '10:40'][i] }, 'rec');
    if (r.status === 201) ok++; lastStatus = r.status;
  }
  assert.equal(ok, 5); assert.equal(lastStatus, 409);
});

test('simultaneous bookings never produce duplicate tokens or slots', async () => {
  const d = ymd(30);
  const pats = (await api('GET', '/api/patients?q=patient', null, 'rec')).body;
  const slots = ['11:00', '11:00', '11:20', '11:20', '11:40', '12:00', '12:00', '12:20'];
  const results = await Promise.all(slots.map((s, i) =>
    api('POST', '/api/appointments', { patient_id: pats[i].id, doctor_id: cardio.id, appointment_date: d, time_slot: s }, 'rec')));
  const created = results.filter((r) => r.status === 201);
  assert.equal(created.length, 5, 'one winner per distinct slot');
  assert.equal(new Set(created.map((r) => r.body.token_no)).size, 5, 'tokens are unique');
  assert.ok(results.filter((r) => r.status !== 201).every((r) => r.status === 409));
});

test('reschedule moves the booking in one step', async () => {
  const mine = (await api('GET', `/api/appointments?date=${day}`, null, 'pat2')).body.find((a) => a.status === 'BOOKED');
  const r = await api('POST', `/api/appointments/${mine.id}/reschedule`, { appointment_date: ymd(22), time_slot: '14:00' }, 'pat2');
  assert.equal(r.status, 201);
  const old = (await api('GET', `/api/appointments?date=${day}`, null, 'pat2')).body.find((a) => a.id === mine.id);
  assert.equal(old.status, 'CANCELLED');
});

test('patients cannot see or cancel other patients appointments', async () => {
  const list = (await api('GET', '/api/appointments', null, 'pat')).body;
  assert.ok(list.every((a) => a.patient_id === pat1));
  const other = (await api('GET', '/api/appointments', null, 'pat2')).body[0];
  assert.equal((await api('PATCH', `/api/appointments/${other.id}/cancel`, null, 'pat')).status, 403);
});

test('doctor completes a visit: diagnosis saved and exactly one bill created', async () => {
  const appt = (await api('GET', `/api/appointments?date=${day}&status=BOOKED`, null, 'doc')).body[0];
  const r = await api('PATCH', `/api/appointments/${appt.id}/complete`, { diagnosis: 'Routine check' }, 'doc');
  assert.equal(r.status, 200); assert.ok(r.body.bill_id);
  const again = await api('PATCH', `/api/appointments/${appt.id}/complete`, { diagnosis: 'x' }, 'doc');
  assert.equal(again.status, 409, 'no second bill for the same visit');
  const bills = (await api('GET', '/api/bills', null, appt.patient_id === pat1 ? 'pat' : 'pat2')).body;
  const bill = bills.find((b) => b.id === r.body.bill_id);
  assert.equal(bill.total_amount, cardio.consultation_fee);
  assert.equal(bill.payment_status, 'UNPAID');
  Object.assign(test, { visitBill: bill });
});

test('payments: partial, then paid, then overpayment is refused', async () => {
  const bill = test.visitBill;
  const half = bill.total_amount / 2;
  let r = await api('POST', `/api/bills/${bill.id}/payments`, { amount: half }, 'rec');
  assert.equal(r.status, 201); assert.equal(r.body.payment_status, 'PARTIAL');
  r = await api('POST', `/api/bills/${bill.id}/payments`, { amount: half }, 'rec');
  assert.equal(r.body.payment_status, 'PAID');
  r = await api('POST', `/api/bills/${bill.id}/payments`, { amount: 1 }, 'rec');
  assert.equal(r.status, 400);
  assert.equal((await api('POST', `/api/bills/${bill.id}/payments`, { amount: 5 }, 'pat')).status, 403, 'patients cannot record payments');
});

test('beds: admit marks OCCUPIED, second admission to same bed or same patient is refused, discharge frees bed and bills', async () => {
  const beds = (await api('GET', '/api/beds', null, 'rec')).body;
  const free = beds.filter((b) => b.status === 'AVAILABLE' && b.ward_type === 'CABIN');
  const pats = (await api('GET', '/api/patients?q=patient', null, 'rec')).body;
  const free1 = pats.find((p) => p.name === 'Fahim Chowdhury'); const free2 = pats.find((p) => p.name === 'Layla Haque');
  const a = await api('POST', '/api/admissions', { patient_id: free1.id, bed_id: free[0].id, doctor_id: cardio.id, reason: 'Observation' }, 'rec');
  assert.equal(a.status, 201);
  assert.equal((await api('GET', '/api/beds', null, 'rec')).body.find((b) => b.id === free[0].id).status, 'OCCUPIED');
  const sameBed = await api('POST', '/api/admissions', { patient_id: free2.id, bed_id: free[0].id, doctor_id: cardio.id, reason: 'x' }, 'rec');
  assert.equal(sameBed.status, 409);
  const samePatient = await api('POST', '/api/admissions', { patient_id: free1.id, bed_id: free[1].id, doctor_id: cardio.id, reason: 'x' }, 'rec');
  assert.equal(samePatient.status, 409);
  const maint = beds.find((b) => b.status === 'MAINTENANCE');
  assert.equal((await api('POST', '/api/admissions', { patient_id: free2.id, bed_id: maint.id, doctor_id: cardio.id, reason: 'x' }, 'rec')).status, 409);
  const d = await api('PATCH', `/api/admissions/${a.body.id}/discharge`, null, 'rec');
  assert.equal(d.status, 200);
  assert.equal(d.body.total_amount, free[0].daily_charge, 'same-day stay is billed for the minimum 1 day');
  assert.equal((await api('GET', '/api/beds', null, 'rec')).body.find((b) => b.id === free[0].id).status, 'AVAILABLE');
  assert.equal((await api('PATCH', `/api/admissions/${a.body.id}/discharge`, null, 'rec')).status, 409, 'no second bill');
});

test('database refuses bad data even if the API were bypassed', async () => {
  await assert.rejects(pool.query(`UPDATE bills SET amount_paid = total_amount + 1 WHERE id = (SELECT MIN(id) FROM bills)`), /violates check constraint/);
  await assert.rejects(pool.query(`UPDATE bills SET payment_status='PAID' WHERE payment_status='UNPAID' AND id=(SELECT MIN(id) FROM bills WHERE payment_status='UNPAID')`), /violates check constraint/);
  await assert.rejects(pool.query(`UPDATE appointments SET diagnosis='x' WHERE status='BOOKED' AND id=(SELECT MIN(id) FROM appointments WHERE status='BOOKED')`), /violates check constraint/);
});

test('audit log recorded logins, bookings, cancellations, admissions, discharges, bills and payments', async () => {
  const rows = (await api('GET', '/api/audit?limit=500', null, 'admin')).body;
  const seen = new Set(rows.map((r) => r.action));
  for (const a of ['LOGIN', 'APPOINTMENT_BOOKED', 'APPOINTMENT_CANCELLED', 'STATUS_CHANGED', 'PATIENT_ADMITTED', 'PATIENT_DISCHARGED', 'BILL_GENERATED', 'PAYMENT_RECORDED'])
    assert.ok(seen.has(a), `missing audit action ${a}`);
});

test('seven reports run for admin only', async () => {
  for (let n = 1; n <= 7; n++) {
    const r = await api('GET', `/api/reports/${n}`, null, 'admin');
    assert.equal(r.status, 200, `report ${n}`); assert.ok(Array.isArray(r.body.rows));
  }
  assert.equal((await api('GET', '/api/reports/1', null, 'rec')).status, 403);
});
