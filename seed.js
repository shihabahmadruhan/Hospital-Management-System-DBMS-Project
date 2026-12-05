// Demo data. Run after setup-db. All demo accounts use the password: password123
// Historical rows are inserted with direct SQL (the API refuses past bookings), then the bed trigger runs as normal.
const bcrypt = require('bcryptjs');
const { pool, tx } = require('./db');

const PASSWORD = 'password123';
let seedState = 42;
const rnd = () => ((seedState = (seedState * 1664525 + 1013904223) % 4294967296) / 4294967296);
const pick = (arr) => arr[Math.floor(rnd() * arr.length)];
const ymd = (offsetDays) => {
  const d = new Date(); d.setDate(d.getDate() + offsetDays);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const SLOTS = []; for (let m = 9 * 60; m + 20 <= 17 * 60; m += 20) SLOTS.push(`${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`);

async function run() {
  const hash = await bcrypt.hash(PASSWORD, 10);
  await tx(async (c) => {
    const user = async (name, email, phone, role) =>
      (await c.query('INSERT INTO users (name,email,phone,password,role) VALUES ($1,$2,$3,$4,$5) RETURNING id', [name, email, phone, hash, role])).rows[0].id;

    await user('Hospital Admin', 'admin@hms.test', '01700000001', 'ADMIN');
    await user('Nusrat Reception', 'reception@hms.test', '01700000002', 'RECEPTIONIST');

    /* departments */
    const dep = {};
    for (const [n, d, f] of [['Cardiology', 'Heart and blood vessels', 3], ['Orthopedics', 'Bones and joints', 2],
      ['Pediatrics', 'Children under 14', 1], ['General Medicine', 'First consultation and fever', 1], ['Neurology', 'Brain and nerves', 4]])
      dep[n] = (await c.query('INSERT INTO departments (name,description,floor_no) VALUES ($1,$2,$3) RETURNING id', [n, d, f])).rows[0].id;

    /* doctors: [name, email, phone, dept, spec, fee, limit] */
    const docDefs = [
      ['Dr. Anisur Rahman', 'rahman@hms.test', '01710000001', 'Cardiology', 'Interventional Cardiology', 1200, 20],
      ['Dr. Farzana Akter', 'farzana@hms.test', '01710000002', 'Cardiology', 'Cardiac Rehabilitation', 1000, 20],
      ['Dr. Kamal Hossain', 'kamal@hms.test', '01710000003', 'Orthopedics', 'Joint Replacement', 1100, 20],
      ['Dr. Sabrina Islam', 'sabrina@hms.test', '01710000004', 'Pediatrics', 'Child Health', 800, 25],
      ['Dr. Tanvir Ahmed', 'tanvir@hms.test', '01710000005', 'General Medicine', 'Internal Medicine', 600, 30],
      ['Dr. Mahbub Alam', 'mahbub@hms.test', '01710000006', 'Neurology', 'Neurophysiology', 1500, 5],
    ];
    const docs = [];
    for (const [n, e, ph, d, s, fee, lim] of docDefs) {
      const uid = await user(n, e, ph, 'DOCTOR');
      const id = (await c.query(
        'INSERT INTO doctors (user_id,department_id,specialization,consultation_fee,max_daily_patients) VALUES ($1,$2,$3,$4,$5) RETURNING id',
        [uid, dep[d], s, fee, lim])).rows[0].id;
      docs.push({ id, fee, limit: lim });
    }

    /* patients */
    const names = ['Rafiq Uddin', 'Shirin Sultana', 'Jahangir Alam', 'Mina Begum', 'Sohel Rana', 'Tahmina Khatun',
      'Imran Hossain', 'Nasrin Akter', 'Abdul Karim', 'Rokeya Parvin', 'Fahim Chowdhury', 'Layla Haque'];
    const blood = ['A_POS', 'B_POS', 'O_POS', 'AB_POS', 'O_NEG', null];
    const pats = [];
    for (let i = 0; i < names.length; i++) {
      const uid = await user(names[i], `patient${i + 1}@hms.test`, `0172000${String(i + 1).padStart(4, '0')}`, 'PATIENT');
      const id = (await c.query(
        `INSERT INTO patients (user_id,date_of_birth,gender,blood_group,address,emergency_contact) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id`,
        [uid, `${1960 + i * 4}-0${(i % 9) + 1}-1${i % 9}`, i % 3 === 1 ? 'FEMALE' : 'MALE', blood[i % blood.length],
          'Chattogram', `0183000${String(i + 1).padStart(4, '0')}`])).rows[0].id;
      pats.push(id);
    }

    /* beds */
    const beds = [];
    const addBed = async (no, w, ch, st = 'AVAILABLE') =>
      beds.push((await c.query('INSERT INTO beds (bed_number,ward_type,daily_charge,status) VALUES ($1,$2,$3,$4) RETURNING id', [no, w, ch, st])).rows[0].id);
    for (let i = 1; i <= 6; i++) await addBed(`G-10${i}`, 'GENERAL', 1500);
    await addBed('C-201', 'CABIN', 3500); await addBed('C-202', 'CABIN', 3500); await addBed('C-203', 'CABIN', 4200);
    await addBed('ICU-1', 'ICU', 8000); await addBed('ICU-2', 'ICU', 8000); await addBed('ICU-3', 'ICU', 8500);
    await addBed('E-1', 'EMERGENCY', 2500); await addBed('E-2', 'EMERGENCY', 2500, 'MAINTENANCE');

    /* past appointments: completed (with bills), no-shows, a few cancelled */
    const tokens = {};
    const insertAppt = async (docIdx, pIdx, date, slot, status) => {
      const doc = docs[docIdx];
      const k = `${doc.id}|${date}`;
      tokens[k] = (tokens[k] || 0) + 1;
      await c.query('SAVEPOINT sp');
      try {
        const a = await c.query(
          `INSERT INTO appointments (patient_id,doctor_id,appointment_date,time_slot,token_no,status,diagnosis)
           VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id`,
          [pats[pIdx], doc.id, date, slot, tokens[k], status, status === 'COMPLETED' ? pick(['Seasonal flu', 'Hypertension follow-up', 'Muscle strain', 'Routine check-up', 'Viral fever']) : null]);
        await c.query('RELEASE SAVEPOINT sp');
        return a.rows[0].id;
      } catch (e) {
        await c.query('ROLLBACK TO SAVEPOINT sp'); tokens[k]--;
        if (e.code !== '23505') throw e;
        return null;
      }
    };

    const billStates = ['PAID', 'PAID', 'PAID', 'PARTIAL', 'UNPAID'];
    for (let day = 1; day <= 40; day++) {
      for (let d = 0; d < docs.length - 1; d++) {
        const n = 2 + Math.floor(rnd() * 3);
        for (let i = 0; i < n; i++) {
          const slot = SLOTS[(i * 3 + d + day) % SLOTS.length];
          const r = rnd();
          const status = r < 0.72 ? 'COMPLETED' : r < 0.9 ? 'NO_SHOW' : 'CANCELLED';
          const id = await insertAppt(d, Math.floor(rnd() * pats.length), ymd(-day), slot, status);
          if (id && status === 'COMPLETED') {
            const fee = docs[d].fee;
            const st = pick(billStates);
            const paid = st === 'PAID' ? fee : st === 'PARTIAL' ? Math.round(fee / 2) : 0;
            await c.query(`INSERT INTO bills (appointment_id,total_amount,amount_paid,payment_status,created_at)
                           VALUES ($1,$2,$3,$4,$5::date + time '11:00')`, [id, fee, paid, st, ymd(-day)]);
          }
        }
      }
    }

    /* Neurologist has a 5-patient limit: tomorrow is at 80% (Query 1) */
    for (let i = 0; i < 4; i++) await insertAppt(5, i, ymd(1), SLOTS[i * 2], 'BOOKED');
    /* a few upcoming bookings for the demo */
    await insertAppt(0, 0, ymd(1), SLOTS[0], 'BOOKED');
    await insertAppt(0, 1, ymd(1), SLOTS[1], 'BOOKED');
    await insertAppt(4, 2, ymd(0), SLOTS[10], 'BOOKED');
    await insertAppt(3, 3, ymd(0), SLOTS[11], 'CHECKED_IN');

    /* admissions: the bed trigger marks beds OCCUPIED on insert and AVAILABLE on discharge */
    const admit = async (pIdx, bedIdx, docIdx, daysAgo, reason) =>
      (await c.query(
        `INSERT INTO admissions (patient_id,bed_id,doctor_id,admitted_at,reason) VALUES ($1,$2,$3,now() - ($4 || ' days')::interval,$5) RETURNING id`,
        [pats[pIdx], beds[bedIdx], docs[docIdx].id, String(daysAgo), reason])).rows[0].id;
    await admit(4, 9, 0, 10, 'Acute coronary syndrome');     // ICU-1, long stay (Query 3)
    await admit(6, 6, 2, 3, 'Post-operative knee care');      // C-201
    await admit(7, 0, 4, 1, 'Dengue observation');            // G-101

    for (const [pIdx, bedIdx, docIdx, daysAgo, stay, reason, paidFrac] of [
      [1, 1, 4, 14, 5, 'Pneumonia', 1], [8, 7, 2, 9, 4, 'Fracture repair', 0.5], [9, 2, 3, 6, 2, 'Gastroenteritis', 0]]) {
      const id = await admit(pIdx, bedIdx, docIdx, daysAgo, reason);
      await c.query(`UPDATE admissions SET status='DISCHARGED', discharged_at = admitted_at + ($2 || ' days')::interval WHERE id=$1`, [id, String(stay)]);
      const total = (await c.query('SELECT $1::int * daily_charge AS t FROM beds WHERE id=$2', [stay, beds[bedIdx]])).rows[0].t;
      const paid = Math.round(total * paidFrac);
      const st = paidFrac === 1 ? 'PAID' : paidFrac === 0 ? 'UNPAID' : 'PARTIAL';
      await c.query(`INSERT INTO bills (admission_id,total_amount,amount_paid,payment_status,created_at)
                     SELECT id,$2,$3,$4,discharged_at FROM admissions WHERE id=$1`, [id, total, paid, st]);
    }

    await c.query(`INSERT INTO audit_logs (user_id,action,details) VALUES (1,'LOGIN','seed data loaded')`);
  });
  const counts = await pool.query(
    `SELECT (SELECT COUNT(*) FROM users) users, (SELECT COUNT(*) FROM appointments) appointments,
            (SELECT COUNT(*) FROM bills) bills, (SELECT COUNT(*) FROM admissions) admissions, (SELECT COUNT(*) FROM beds) beds`);
  console.log('Seeded:', counts.rows[0]);
  console.log(`Demo logins (password "${PASSWORD}"): admin@hms.test, reception@hms.test, rahman@hms.test, patient1@hms.test`);
  await pool.end();
}
run().catch((e) => { console.error(e); process.exit(1); });
