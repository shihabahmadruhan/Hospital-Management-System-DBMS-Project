# Hospital Management System (DBMS project, IIUC CSE)

A hospital database and web app where the hospital rules live in the database:
one doctor per slot, one patient per bed, bills calculated from stored fees, and an audit log of who did what.

Stack: **PostgreSQL** (schema, constraints, partial indexes, views, triggers) + **Node.js/Express** REST API + **React** (Vite) front end.

## What is in this folder

```
database/schema.sql      9 tables, 10 ENUMs, CHECKs, partial unique indexes, 2 views, 2 triggers
database/queries.sql     the 7 advanced SQL queries
server/                  Express API (one file per module), seed.js, setup-db.js
frontend/                React app (login, booking with queue ticket, beds board, billing, reports, audit log)
api/index.js, vercel.json  Vercel deployment entry
tests/api.test.js        18 automated tests of the hospital rules
postman/                 Postman collection for the API
docs/query-results.md    real output of the 7 queries on the seed data
docs/test-results.txt    real output of the test run
```

## Run it locally

You need Node 18+ and PostgreSQL 14+.

```bash
# 1. create an empty database and user (psql as a superuser)
createdb hms        # or: CREATE DATABASE hms;

# 2. configure
cp .env.example .env          # edit DATABASE_URL if your user/password differ

# 3. install, create tables, load demo data
npm install
npm run db:reset              # runs database/schema.sql, then the seed script

# 4a. one server (API + built front end) on http://localhost:4000
npm run build:frontend
npm start

# 4b. or development mode with hot reload
npm run dev                   # API on :4000
cd frontend && npm run dev    # front end on :5173 (proxies /api to :4000)
```

Demo accounts (password for all: `password123`):

| Role | Email |
|---|---|
| Admin | admin@hms.test |
| Receptionist | reception@hms.test |
| Doctor | rahman@hms.test |
| Patient | patient1@hms.test |

## Run the tests

```bash
npm run db:reset && npm test
```

The tests start the real app and check: same-slot booking returns 409, tokens restart at 1 per doctor per day,
the daily limit stops bookings, simultaneous bookings never duplicate a token or slot, a cancelled slot frees up,
one bill per visit or stay, partial/paid/overpayment handling, occupied or maintenance beds are refused,
one active admission per patient, role restrictions, the database rejecting bad data directly, and the audit log.

## How it maps to the proposal

| Proposal objective | Where |
|---|---|
| 1. Nine-table 3NF schema with constraints | `database/schema.sql` |
| 2. Reject second active appointment for a slot | partial index `uq_doctor_slot`, test "same slot is rejected with 409" |
| 3. Token per doctor per date, daily limit | `server/appointments.js` booking transaction + `uq_doctor_token` |
| 4. One active admission per bed and patient, automatic bed status | `uq_active_bed`, `uq_active_patient`, triggers `trg_bed_check`, `trg_bed_sync` |
| 5. One bill per completed visit and discharged stay; unpaid/partial/paid | `complete` and `discharge` routes, `bills_status_chk`, payments route |
| 6. Four roles; patients see only their own data | `auth()` middleware on every route, owner checks in queries |
| 7. Audit log | `audit()` helper called inside each transaction |
| 8. 7 queries, 2 views, 2 triggers | `database/queries.sql`, views and triggers in `schema.sql`, Reports page |
| 9. Deploy on Vercel with cloud PostgreSQL | see below (not done yet) |

## Deploy to Vercel (Objective 9)

I could not deploy from my environment, so there is no public link yet. Steps:

1. Create a cloud PostgreSQL database (Neon, Supabase, Railway or similar). Copy the connection string; it must include `?sslmode=require`.
2. Create the tables and demo data in that database from your computer:
   ```bash
   DATABASE_URL="postgresql://...sslmode=require" npm run db:reset
   ```
3. Push this folder to a GitHub repository.
4. In Vercel choose "Add New Project" and import the repository. Leave the framework as "Other"; `vercel.json` already sets the build command, output folder and API routing.
5. Add environment variables in the project settings: `DATABASE_URL` and `JWT_SECRET` (any long random string).
6. Deploy, open the link, and log in with a demo account. Add the link to your report only once it works.

The pool is limited to one connection per serverless instance. If your provider offers a pooled connection string (Neon and Supabase do), use that one.

## Choices that differ from, or fill gaps in, the proposal

- **Database access uses `pg` (node-postgres) with plain SQL, not Prisma.** The proposal's workflows (locks, partial indexes, triggers, window functions) are raw SQL anyway, and this way the whole system could be run and tested end to end. `database/schema.sql` plays the role of the Prisma schema plus raw migration. If your TA requires Prisma, the table definitions translate directly to a `schema.prisma`; update the proposal wording or switch before submission.
- Slot length and clinic hours were marked "to be confirmed": the defaults are 09:00 to 17:00 in 20-minute slots (`SLOT_MINUTES`, `CLINIC_START`, `CLINIC_END` in `.env`).
- Admission day count uses the proposal's rule: discharge date minus admission date, minimum 1 day. This is still marked "to be confirmed" in the proposal.
- Login uses bcrypt password hashes and a signed JWT valid for 8 hours (the proposal left the method open).
- Walk-in patients registered by the receptionist get their phone number as the first password.
- Money is shown in taka (৳).

## Limits (same as the proposal)

No online payments, pharmacy, lab, SMS or e-mail; no per-day doctor schedule (leave applies to the doctor in general);
past dates are rejected by the backend, not a table constraint; one bill keeps the amount calculated at creation.
