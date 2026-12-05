-- Hospital Management System - schema (PostgreSQL 14+)
-- Nine tables, ENUMs, CHECKs, partial unique indexes, views, triggers.

DROP VIEW  IF EXISTS bed_occupancy_view, bill_patient_view CASCADE;
DROP TABLE IF EXISTS audit_logs, bills, admissions, beds, appointments, doctors, departments, patients, users CASCADE;
DROP TYPE  IF EXISTS "Role", "Gender", "BloodGroup", "DoctorStatus", "AppointmentStatus",
                     "WardType", "BedStatus", "AdmissionStatus", "PaymentStatus", "LogAction" CASCADE;

CREATE TYPE "Role"              AS ENUM ('ADMIN','DOCTOR','RECEPTIONIST','PATIENT');
CREATE TYPE "Gender"            AS ENUM ('MALE','FEMALE','OTHER');
CREATE TYPE "BloodGroup"        AS ENUM ('A_POS','A_NEG','B_POS','B_NEG','AB_POS','AB_NEG','O_POS','O_NEG');
CREATE TYPE "DoctorStatus"      AS ENUM ('AVAILABLE','ON_LEAVE');
CREATE TYPE "AppointmentStatus" AS ENUM ('BOOKED','CHECKED_IN','COMPLETED','CANCELLED','NO_SHOW');
CREATE TYPE "WardType"          AS ENUM ('GENERAL','CABIN','ICU','EMERGENCY');
CREATE TYPE "BedStatus"         AS ENUM ('AVAILABLE','OCCUPIED','MAINTENANCE');
CREATE TYPE "AdmissionStatus"   AS ENUM ('ADMITTED','DISCHARGED');
CREATE TYPE "PaymentStatus"     AS ENUM ('UNPAID','PARTIAL','PAID');
CREATE TYPE "LogAction"         AS ENUM ('LOGIN','APPOINTMENT_BOOKED','APPOINTMENT_CANCELLED','STATUS_CHANGED',
                                         'PATIENT_ADMITTED','PATIENT_DISCHARGED','BILL_GENERATED','PAYMENT_RECORDED');

CREATE TABLE users (
  id         SERIAL PRIMARY KEY,
  name       VARCHAR(100) NOT NULL,
  email      VARCHAR(150) NOT NULL UNIQUE,
  phone      VARCHAR(20)  NOT NULL UNIQUE,
  password   VARCHAR(255) NOT NULL,
  role       "Role" NOT NULL DEFAULT 'PATIENT',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE patients (
  id                SERIAL PRIMARY KEY,
  user_id           INT NOT NULL UNIQUE REFERENCES users(id) ON DELETE RESTRICT,
  date_of_birth     DATE NOT NULL,
  gender            "Gender" NOT NULL,
  blood_group       "BloodGroup",
  address           TEXT,
  emergency_contact VARCHAR(20) NOT NULL,
  CONSTRAINT patients_dob_chk CHECK (date_of_birth <= CURRENT_DATE)
);

CREATE TABLE departments (
  id          SERIAL PRIMARY KEY,
  name        VARCHAR(100) NOT NULL UNIQUE,
  description TEXT,
  floor_no    INT NOT NULL,
  CONSTRAINT dept_floor_chk CHECK (floor_no >= 0)
);

CREATE TABLE doctors (
  id                 SERIAL PRIMARY KEY,
  user_id            INT NOT NULL UNIQUE REFERENCES users(id) ON DELETE RESTRICT,
  department_id      INT NOT NULL REFERENCES departments(id) ON DELETE RESTRICT,
  specialization     VARCHAR(100) NOT NULL,
  consultation_fee   DECIMAL(10,2) NOT NULL,
  max_daily_patients INT NOT NULL DEFAULT 20,
  status             "DoctorStatus" NOT NULL DEFAULT 'AVAILABLE',
  CONSTRAINT doctors_fee_chk   CHECK (consultation_fee > 0),
  CONSTRAINT doctors_limit_chk CHECK (max_daily_patients > 0)
);

CREATE TABLE appointments (
  id               SERIAL PRIMARY KEY,
  patient_id       INT NOT NULL REFERENCES patients(id) ON DELETE RESTRICT,
  doctor_id        INT NOT NULL REFERENCES doctors(id)  ON DELETE RESTRICT,
  appointment_date DATE NOT NULL,
  time_slot        TIME NOT NULL,
  token_no         INT  NOT NULL,
  status           "AppointmentStatus" NOT NULL DEFAULT 'BOOKED',
  diagnosis        TEXT,
  created_at       TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT appt_token_chk     CHECK (token_no > 0),
  CONSTRAINT appt_diagnosis_chk CHECK (diagnosis IS NULL OR status = 'COMPLETED')
);
CREATE UNIQUE INDEX uq_doctor_slot  ON appointments (doctor_id,  appointment_date, time_slot) WHERE status <> 'CANCELLED';
CREATE UNIQUE INDEX uq_patient_slot ON appointments (patient_id, appointment_date, time_slot) WHERE status <> 'CANCELLED';
CREATE UNIQUE INDEX uq_doctor_token ON appointments (doctor_id,  appointment_date, token_no);

CREATE TABLE beds (
  id           SERIAL PRIMARY KEY,
  bed_number   VARCHAR(10) NOT NULL UNIQUE,
  ward_type    "WardType" NOT NULL,
  daily_charge DECIMAL(10,2) NOT NULL,
  status       "BedStatus" NOT NULL DEFAULT 'AVAILABLE',
  CONSTRAINT beds_charge_chk CHECK (daily_charge > 0)
);

CREATE TABLE admissions (
  id            SERIAL PRIMARY KEY,
  patient_id    INT NOT NULL REFERENCES patients(id) ON DELETE RESTRICT,
  bed_id        INT NOT NULL REFERENCES beds(id)     ON DELETE RESTRICT,
  doctor_id     INT NOT NULL REFERENCES doctors(id)  ON DELETE RESTRICT,
  admitted_at   TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  discharged_at TIMESTAMP,
  reason        TEXT NOT NULL,
  status        "AdmissionStatus" NOT NULL DEFAULT 'ADMITTED',
  CONSTRAINT adm_status_dates_chk CHECK (
    (status = 'ADMITTED'   AND discharged_at IS NULL) OR
    (status = 'DISCHARGED' AND discharged_at IS NOT NULL AND discharged_at >= admitted_at))
);
CREATE UNIQUE INDEX uq_active_bed     ON admissions (bed_id)     WHERE status = 'ADMITTED';
CREATE UNIQUE INDEX uq_active_patient ON admissions (patient_id) WHERE status = 'ADMITTED';

CREATE TABLE bills (
  id             SERIAL PRIMARY KEY,
  appointment_id INT UNIQUE REFERENCES appointments(id) ON DELETE RESTRICT,
  admission_id   INT UNIQUE REFERENCES admissions(id)   ON DELETE RESTRICT,
  total_amount   DECIMAL(10,2) NOT NULL,
  amount_paid    DECIMAL(10,2) NOT NULL DEFAULT 0,
  payment_status "PaymentStatus" NOT NULL DEFAULT 'UNPAID',
  created_at     TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT bills_one_source_chk CHECK (
    (appointment_id IS NOT NULL AND admission_id IS NULL) OR
    (appointment_id IS NULL AND admission_id IS NOT NULL)),
  CONSTRAINT bills_total_chk      CHECK (amount_paid >= 0 AND total_amount > 0),
  CONSTRAINT bills_paid_range_chk CHECK (amount_paid <= total_amount),
  CONSTRAINT bills_status_chk CHECK (
    (payment_status = 'UNPAID'  AND amount_paid = 0) OR
    (payment_status = 'PARTIAL' AND amount_paid > 0 AND amount_paid < total_amount) OR
    (payment_status = 'PAID'    AND amount_paid = total_amount))
);

CREATE TABLE audit_logs (
  id         SERIAL PRIMARY KEY,
  user_id    INT REFERENCES users(id) ON DELETE RESTRICT,
  action     "LogAction" NOT NULL,
  details    TEXT,
  ip_address VARCHAR(45),
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- Helpful lookup indexes
CREATE INDEX idx_appt_patient ON appointments (patient_id);
CREATE INDEX idx_adm_patient  ON admissions (patient_id);
CREATE INDEX idx_audit_time   ON audit_logs (created_at DESC);

-- ---------- Views ----------
CREATE VIEW bed_occupancy_view AS
SELECT ward_type,
       COUNT(*) FILTER (WHERE status = 'AVAILABLE')   AS available,
       COUNT(*) FILTER (WHERE status = 'OCCUPIED')    AS occupied,
       COUNT(*) FILTER (WHERE status = 'MAINTENANCE') AS maintenance,
       COUNT(*) AS total
FROM beds GROUP BY ward_type;

CREATE VIEW bill_patient_view AS
SELECT b.id AS bill_id,
       COALESCE(a.patient_id, ad.patient_id) AS patient_id,
       b.total_amount, b.amount_paid, b.payment_status
FROM bills b
LEFT JOIN appointments a  ON a.id  = b.appointment_id
LEFT JOIN admissions   ad ON ad.id = b.admission_id;

-- ---------- Triggers ----------
CREATE OR REPLACE FUNCTION check_bed_before_admission() RETURNS trigger AS $$
DECLARE bed_state TEXT;
BEGIN
  SELECT status::text INTO bed_state FROM beds WHERE id = NEW.bed_id FOR UPDATE;
  IF bed_state IS DISTINCT FROM 'AVAILABLE' THEN
    RAISE EXCEPTION 'Bed % is not available', NEW.bed_id USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END; $$ LANGUAGE plpgsql;

CREATE TRIGGER trg_bed_check BEFORE INSERT ON admissions
FOR EACH ROW EXECUTE FUNCTION check_bed_before_admission();

CREATE OR REPLACE FUNCTION sync_bed_status() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'INSERT' AND NEW.status = 'ADMITTED' THEN
    UPDATE beds SET status = 'OCCUPIED' WHERE id = NEW.bed_id;
  ELSIF TG_OP = 'UPDATE' AND OLD.status = 'ADMITTED' AND NEW.status = 'DISCHARGED' THEN
    UPDATE beds SET status = 'AVAILABLE' WHERE id = NEW.bed_id;
  END IF;
  RETURN NULL;
END; $$ LANGUAGE plpgsql;

CREATE TRIGGER trg_bed_sync AFTER INSERT OR UPDATE OF status ON admissions
FOR EACH ROW EXECUTE FUNCTION sync_bed_status();
