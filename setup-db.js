// Applies database/schema.sql (drops and recreates all tables)
const fs = require('fs');
const path = require('path');
const { pool } = require('./db');
(async () => {
  const sql = fs.readFileSync(path.join(__dirname, '..', 'database', 'schema.sql'), 'utf8');
  await pool.query(sql);
  console.log('Schema created: 9 tables, 2 views, 2 triggers');
  await pool.end();
})().catch((e) => { console.error(e.message); process.exit(1); });
