require('dotenv').config();
const { Pool, types } = require('pg');

// Return DATE as 'YYYY-MM-DD' text, NUMERIC as number, COUNT(bigint) as number
types.setTypeParser(1082, (v) => v);
types.setTypeParser(1700, (v) => parseFloat(v));
types.setTypeParser(20, (v) => parseInt(v, 10));

const cs = process.env.DATABASE_URL || 'postgresql://hms:hms@localhost:5432/hms';
const needsSsl = /sslmode=require/.test(cs) || process.env.PGSSL === 'true';
const pool = new Pool({
  connectionString: cs,
  ssl: needsSsl ? { rejectUnauthorized: false } : undefined,
  // serverless: keep very few connections per function instance
  max: process.env.VERCEL ? 1 : 10,
});

const query = (text, params) => pool.query(text, params);

async function tx(fn) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (e) {
    try { await client.query('ROLLBACK'); } catch (_) {}
    throw e;
  } finally {
    client.release();
  }
}

async function audit(client, userId, action, details, ip) {
  await client.query(
    'INSERT INTO audit_logs (user_id, action, details, ip_address) VALUES ($1,$2,$3,$4)',
    [userId || null, action, details || null, ip || null]
  );
}

module.exports = { pool, query, tx, audit };
