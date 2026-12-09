# Deploy the Hospital Management System on Vercel

You need three free accounts: **GitHub**, **Neon** (cloud PostgreSQL) and **Vercel**. Total time: about 20 minutes.

What was verified before this guide was written: the project builds with Vercel's own build tool, the API is packaged as one serverless function (with the SQL report file included), SSL connections work, and all 18 tests pass. It has **not** been deployed on a real Vercel account, so follow the check in Part 5 and tell me if anything differs.

## Part 1. Create the cloud database (Neon)

1. Go to https://neon.com and sign up (GitHub login is fine).

2. Create a project. Name it `hms`, keep the default region and Postgres version.

3. On the project dashboard click **Connect**. Turn ON **Connection pooling** and copy the connection string. It looks like:
    `postgresql://USER:PASSWORD@ep-something-pooler.REGION.aws.neon.tech/neondb?sslmode=require`

4. Keep it in a safe note. This is your cloud `DATABASE_URL`. Treat it like a password.

(Supabase also works: use its connection string from Project Settings > Database, with the pooler.)

## Part 2. Put the tables and demo data in the cloud database

1. In your project folder open `.env` with Notepad (`notepad .env`).

2. Replace the first line with your cloud string:
    `DATABASE_URL=postgresql://USER:PASSWORD@ep-something-pooler.REGION.aws.neon.tech/neondb?sslmode=require`

3. Run:

        npm run db:reset

    You should see "Schema created: 9 tables, 2 views, 2 triggers" and the "Seeded" line. This **wipes and recreates** the database it points at, so only use it with the cloud string when you want a fresh cloud database.

4. In Neon, open **Tables** and check that users, doctors, beds and the others exist.

5. **Change the first line of `.env` back** to your local database string, so local testing does not touch the cloud database.

## Part 3. Upload the project to GitHub

1. Create an empty repository on https://github.com/new (for example `hospital-management-system`). Do not add a README there.

2. Install Git if needed (https://git-scm.com). In a terminal inside the `hms` folder run (replace the address with yours):

        git init
        git add .
        git commit -m "Hospital Management System"
        git branch -M main
        git remote add origin https://github.com/YOUR-USERNAME/hospital-management-system.git
        git push -u origin main

3. Check on GitHub that the files are there and that **`.env` is NOT** in the list. (`.gitignore` already blocks it.) If `.env` is visible, delete the repository, and change your database password in Neon, because it was exposed.

## Part 4. Deploy on Vercel

1. Go to https://vercel.com, sign up with GitHub, click **Add New**, then **Project**, and import your repository.

2. **Framework Preset:** choose **Other**. Leave the build and output settings alone: `vercel.json` already sets them.

3. Open **Environment Variables** and add two:
    - `DATABASE_URL` = your Neon connection string from Part 1.
    - `JWT_SECRET` = a long random text. To make one, run this in a terminal and copy the result:

            node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"

4. Click **Deploy**. Wait one to three minutes.

## Part 5. Check that it works

1. Open `https://YOUR-APP.vercel.app/api/health`. You should see `{"ok":true,"database":"connected"}`.

2. Open `https://YOUR-APP.vercel.app`, click a demo button (Patient, Doctor, Receptionist, Admin) and log in. The password is `password123`.

3. Try a booking, then a second booking of the same slot from another window to see the conflict message.

4. Only after this works, add the link to your report and to the TA sheet.

## Problems and fixes

| What you see | Fix |
|---|---|
| `/api/health` says "not reachable" | `DATABASE_URL` is wrong or missing in Vercel. Check for extra spaces. It must include `?sslmode=require`. After changing it, go to Deployments and **Redeploy**. |
| Page shows "A server error has occurred" or FUNCTION_INVOCATION_FAILED | `JWT_SECRET` is missing, or it still says change-me. Set a real value and Redeploy. |
| Login says "Wrong email or password" | The cloud database was not seeded. Repeat Part 2. |
| First load is slow (a few seconds) | Normal on free plans: the database and function wake up after being idle. |
| Changed code or settings but nothing changes | Push to GitHub (`git add .`, `git commit -m "update"`, `git push`) or click Redeploy. Environment variable changes only apply after a redeploy. |

## Safety before you share the link

The demo accounts use the public password `password123`, including the **admin** account. Anyone who guesses it can log in. Before you give the link to anyone beyond your TA, or after grading, change the admin password:

1. Make a hash: `node -e "console.log(require('bcryptjs').hashSync('YourNewStrongPassword',10))"`

2. In Neon, open the **SQL Editor** and run (paste your hash between the quotes):
    `UPDATE users SET password = 'PASTE_HASH_HERE' WHERE email = 'admin@hms.test';`

Do the same for reception@hms.test, rahman@hms.test and the other demo emails if the site stays online. Never put real patient data in this demo.
