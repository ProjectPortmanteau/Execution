// Trail Scribe entry point.
//   API:  /api/trail/*  (author sign-in; argon2id passwords, needs Node 24.7+)
//   Page: /trail        (static; signs in, keeps the session in this tab only)
//
// Env:
//   DATABASE_URL                      Postgres connection string
//   TRAIL_SCRIBE_DATABASE_URL         optional override of DATABASE_URL
//   TRAIL_SCRIBE_GITHUB_WEBHOOK_SECRET  GitHub webhook secret, 16+ characters
//                                     (webhook stays off without it)
//   TRAIL_SCRIBE_GITHUB_REPO          optional owner/name; pushes from any
//                                     other repository are ignored
//
// Make the author account with: node trail-scribe/scripts/create-author.js <username>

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
  const getWebhookSecret = opts.getWebhookSecret || (() => process.env.TRAIL_SCRIBE_GITHUB_WEBHOOK_SECRET || '');
  const getWebhookRepo = opts.getWebhookRepo || (() => process.env.TRAIL_SCRIBE_GITHUB_REPO || '');
  const db = opts.db || getPool();

  if (db) {
    app.use('/api/trail', createRouter({ db, getWebhookSecret, getWebhookRepo }));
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
