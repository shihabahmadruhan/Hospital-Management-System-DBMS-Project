const jwt = require('jsonwebtoken');
if (process.env.VERCEL && (!process.env.JWT_SECRET || process.env.JWT_SECRET.startsWith('change-me'))) {
  throw new Error('JWT_SECRET is missing or still the example value. Set a long random value in Vercel: Project Settings > Environment Variables.');
}
const SECRET = process.env.JWT_SECRET || 'dev-secret-change-me';

class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

const sign = (u) => jwt.sign({ id: u.id, role: u.role, name: u.name }, SECRET, { expiresIn: '8h' });

// Role check on every protected route
function auth(...roles) {
  return (req, res, next) => {
    const h = req.headers.authorization || '';
    const token = h.startsWith('Bearer ') ? h.slice(7) : null;
    if (!token) return next(new HttpError(401, 'Login required'));
    try { req.user = jwt.verify(token, SECRET); }
    catch { return next(new HttpError(401, 'Session expired, please log in again')); }
    if (roles.length && !roles.includes(req.user.role)) return next(new HttpError(403, 'Your role cannot do this'));
    next();
  };
}

const isDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s || '') && !isNaN(new Date(s));
const isTime = (s) => /^\d{2}:\d{2}(:\d{2})?$/.test(s || '');
const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const need = (cond, msg) => { if (!cond) throw new HttpError(400, msg); };
const ip = (req) => (req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').toString().split(',')[0].slice(0, 45);

function errorHandler(err, req, res, _next) {
  if (err instanceof HttpError) return res.status(err.status).json({ error: err.message });
  // PostgreSQL errors become clear API answers
  if (err.code === '23505') return res.status(409).json({ error: 'Conflict: that slot, bed, email or phone is already taken', detail: err.constraint });
  if (err.code === 'P0001') return res.status(409).json({ error: err.message });
  if (err.code === '23514') return res.status(400).json({ error: 'A database rule rejected this value', detail: err.constraint });
  if (err.code === '23503') return res.status(400).json({ error: 'Referenced record does not exist or is in use', detail: err.constraint });
  if (err.code === '22P02' || err.code === '22007' || err.code === '22008') return res.status(400).json({ error: 'Invalid value format' });
  console.error(err);
  res.status(500).json({ error: 'Server error' });
}

module.exports = { HttpError, wrap, sign, auth, isDate, isTime, today, need, ip, errorHandler };
