-- Seven advanced queries (Section 9.1 of the proposal)

-- Q1 Doctors at 80% or more of their daily limit
SELECT u.name AS doctor, a.appointment_date, COUNT(*) AS booked, doc.max_daily_patients,
       ROUND(100.0 * COUNT(*) / doc.max_daily_patients, 1) AS utilization_pct
FROM appointments a
JOIN doctors doc ON doc.id = a.doctor_id
JOIN users u ON u.id = doc.user_id
WHERE a.status <> 'CANCELLED'
GROUP BY u.name, a.appointment_date, doc.id, doc.max_daily_patients
HAVING COUNT(*) >= 0.8 * doc.max_daily_patients
ORDER BY a.appointment_date, utilization_pct DESC;

-- Q2 Beds per ward type and status
SELECT * FROM bed_occupancy_view;

-- Q3 Patients admitted for more than 7 days
SELECT u.name AS patient, b.bed_number, b.ward_type, ad.admitted_at,
       CURRENT_DATE - ad.admitted_at::date AS days_admitted
FROM admissions ad
JOIN patients p ON p.id = ad.patient_id
JOIN users u ON u.id = p.user_id
JOIN beds b ON b.id = ad.bed_id
WHERE ad.status = 'ADMITTED' AND CURRENT_DATE - ad.admitted_at::date > 7
ORDER BY days_admitted DESC;

-- Q4 Money collected per department per month
SELECT dept, month, SUM(paid) AS collected
FROM (
  SELECT d.name AS dept, DATE_TRUNC('month', b.created_at) AS month, b.amount_paid AS paid
  FROM bills b JOIN appointments a ON a.id = b.appointment_id
  JOIN doctors doc ON doc.id = a.doctor_id JOIN departments d ON d.id = doc.department_id
  UNION ALL
  SELECT d.name, DATE_TRUNC('month', b.created_at), b.amount_paid
  FROM bills b JOIN admissions ad ON ad.id = b.admission_id
  JOIN doctors doc ON doc.id = ad.doctor_id JOIN departments d ON d.id = doc.department_id
) AS all_bills
GROUP BY dept, month
ORDER BY month, collected DESC;

-- Q5 Doctors ranked by completed appointments in each department
SELECT d.name AS department, u.name AS doctor, COUNT(*) AS completed,
       RANK() OVER (PARTITION BY d.id ORDER BY COUNT(*) DESC) AS rank_in_dept
FROM appointments a
JOIN doctors doc ON doc.id = a.doctor_id
JOIN users u ON u.id = doc.user_id
JOIN departments d ON d.id = doc.department_id
WHERE a.status = 'COMPLETED'
GROUP BY d.id, d.name, doc.id, u.name
ORDER BY d.name, rank_in_dept;

-- Q6 No-show percentage per doctor (at least 5 finished visits)
WITH visits AS (
  SELECT doctor_id,
         COUNT(*) FILTER (WHERE status = 'NO_SHOW') AS no_shows,
         COUNT(*) FILTER (WHERE status IN ('COMPLETED','NO_SHOW')) AS finished
  FROM appointments GROUP BY doctor_id
)
SELECT u.name AS doctor, v.no_shows, v.finished,
       ROUND(100.0 * v.no_shows / v.finished, 1) AS no_show_pct
FROM visits v
JOIN doctors doc ON doc.id = v.doctor_id
JOIN users u ON u.id = doc.user_id
WHERE v.finished >= 5
ORDER BY no_show_pct DESC;

-- Q7 Patients with unpaid or partial bills and the amount due
SELECT u.name AS patient, COUNT(*) AS open_bills,
       SUM(bp.total_amount - bp.amount_paid) AS amount_due
FROM bill_patient_view bp
JOIN patients p ON p.id = bp.patient_id
JOIN users u ON u.id = p.user_id
WHERE bp.payment_status IN ('UNPAID','PARTIAL')
GROUP BY p.id, u.name
ORDER BY amount_due DESC;
