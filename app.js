require('dotenv').config();
const express = require('express');
const cors = require('cors');
const path = require('path');
const fs = require('fs');
const { errorHandler } = require('./util');

const app = express();
app.use(cors());
app.use(express.json());

app.get('/api/health', (_req, res) => res.json({ ok: true }));
app.use('/api/auth', require('./auth').router);
app.use('/api', require('./catalog'));
app.use('/api', require('./appointments'));
app.use('/api', require('./beds'));
app.use('/api', require('./billing'));
app.use('/api', require('./reports'));
app.use('/api', (_req, res) => res.status(404).json({ error: 'Unknown API route' }));

// Serve the built React app when running as one server (local / any Node host)
const dist = path.join(__dirname, '..', 'frontend', 'dist');
if (fs.existsSync(dist)) {
  app.use(express.static(dist));
  app.get('*', (_req, res) => res.sendFile(path.join(dist, 'index.html')));
}

app.use(errorHandler);
module.exports = app;
