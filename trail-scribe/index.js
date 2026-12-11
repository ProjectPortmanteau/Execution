// Trail Scribe entry point.
//   API:  /api/trail/*  (token locked)
//   Page: /trail        (static; asks for the token, keeps it in this tab only)
//
// Env:
//   DATABASE_URL               Postgres connection string (Neon in production)
//   TRAIL_SCRIBE_TOKEN         author token, at least 32 characters
//   TRAIL_SCRIBE_DATABASE_URL  optional override of DATABASE_URL

const path = require('path');
const express = require('express');
const { Pool } = require('pg');
const { createRouter } = require('./lib/router');

let pool = null;

function getPool() {
  if (pool) return pool;
  const connectionString = process.env.TRAIL_SCRIBE_DATABASE_URL || process.env.DATABASE_URL;
  if (!connectionString) return null;
  pool = new Pool({ connectionString, max: 5 });
  pool.on('error', (err) => console.error('[TrailScribe] idle client error:', err.message));
  return pool;
}

function mountTrailScribe(app, options) {
  const opts = options || {};
  const getToken = opts.getToken || (() => process.env.TRAIL_SCRIBE_TOKEN || '');
  const db = opts.db || getPool();

  if (db) {
    app.use('/api/trail', createRouter({ db, getToken }));
  } else {
    app.use('/api/trail', (req, res) => {
      res.status(503).json({ error: 'Trail Scribe is offline: no database configured.' });
    });
  }

  app.use('/trail', express.static(path.join(__dirname, 'public'), {
    setHeaders(res) {
      res.set('Cache-Control', 'no-store');
      res.set('X-Frame-Options', 'DENY');
      res.set('Referrer-Policy', 'no-referrer');
      res.set('Content-Security-Policy',
        "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'");
    },
  }));
}

module.exports = { mountTrailScribe, getPool };
