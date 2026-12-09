const router = require('express').Router();
const { query, tx, audit } = require('./db');
const { HttpError, wrap, auth, need, ip } = require('./util');

const BILL_SQL = `
  SELECT b.id, b.total_amount, b.amount_paid, b.total_amount - b.amount_paid AS amount_due, b.payment_status, b.created_at,
         CASE WHEN b.appointment_id IS NOT NULL THEN 'VISIT' ELSE 'ADMISSION' END AS kind,
         b.appointment_id, b.admission_id, bp.patient_id, u.name AS patient
  FROM bills b JOIN bill_patient_view bp ON bp.bill_id=b.id
  JOIN patients p ON p.id=bp.patient_id JOIN users u ON u.id=p.user_id`;

// A patient sees only their own bills
router.get('/bills', auth(), wrap(async (req, res) => {
  if (req.user.role === 'DOCTOR') throw new HttpError(403, 'Your role cannot do this');
  const where = []; const params = [];
  if (req.user.role === 'PATIENT') { params.push(req.user.id); where.push(`p.user_id=$${params.length}`); }
  if (req.query.status) { params.push(req.query.status); where.push(`b.payment_status=$${params.length}::"PaymentStatus"`); }
  const { rows } = await query(`${BILL_SQL} ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY b.created_at DESC LIMIT 300`, params);
  res.json(rows);
}));

// Record a payment (Listing 12) - staff only
router.post('/bills/:id/payments', auth('ADMIN', 'RECEPTIONIST'), wrap(async (req, res) => {
  const amount = Number(req.body.amount);
  need(amount > 0, 'amount must be positive');
  const r = await tx(async (c) => {
    const u = await c.query(
      `UPDATE bills
       SET amount_paid = amount_paid + $2::numeric,
           payment_status = CASE WHEN amount_paid + $2::numeric = total_amount THEN 'PAID'::"PaymentStatus" ELSE 'PARTIAL'::"PaymentStatus" END
       WHERE id=$1 AND amount_paid + $2::numeric <= total_amount RETURNING *`, [req.params.id, amount]);
    if (!u.rows[0]) {
      const ex = await c.query('SELECT total_amount, amount_paid FROM bills WHERE id=$1', [req.params.id]);
      if (!ex.rows[0]) throw new HttpError(404, 'Bill not found');
      throw new HttpError(400, `Payment exceeds the amount due (${ex.rows[0].total_amount - ex.rows[0].amount_paid})`);
    }
    await audit(c, req.user.id, 'PAYMENT_RECORDED', `bill ${req.params.id} amount ${amount}`, ip(req));
    return u.rows[0];
  });
  res.status(201).json(r);
}));

module.exports = router;
