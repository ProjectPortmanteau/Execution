// Token lock for Trail Scribe. One author token, sent as
// "Authorization: Bearer <token>". With no token configured, the API
// stays locked (503) rather than open.

const crypto = require('crypto');

const MIN_TOKEN_LENGTH = 32;
const FAIL_WINDOW_MS = 15 * 60 * 1000;
const MAX_FAILS = 10;

function digest(value) {
  return crypto.createHash('sha256').update(String(value)).digest();
}

function tokensMatch(given, expected) {
  // Hash both sides so lengths match and timingSafeEqual cannot throw.
  return crypto.timingSafeEqual(digest(given), digest(expected));
}

function requireToken(getToken) {
  const fails = new Map(); // ip -> { count, resetAt }

  return function trailScribeAuth(req, res, next) {
    const expected = getToken();
    if (!expected || expected.length < MIN_TOKEN_LENGTH) {
      return res.status(503).json({ error: 'Trail Scribe is locked: no author token configured.' });
    }

    const ip = req.ip || 'unknown';
    const now = Date.now();
    const record = fails.get(ip);
    if (record && record.resetAt <= now) fails.delete(ip);
    const current = fails.get(ip);
    if (current && current.count >= MAX_FAILS) {
      res.set('Retry-After', String(Math.ceil((current.resetAt - now) / 1000)));
      return res.status(429).json({ error: 'Too many failed attempts. Try again later.' });
    }

    const header = req.get('authorization') || '';
    const match = /^Bearer\s+(.+)$/i.exec(header);
    if (match && tokensMatch(match[1].trim(), expected)) {
      fails.delete(ip);
      return next();
    }

    const next_ = current || { count: 0, resetAt: now + FAIL_WINDOW_MS };
    next_.count += 1;
    fails.set(ip, next_);
    return res.status(401).json({ error: 'Unauthorized' });
  };
}

module.exports = { requireToken, MIN_TOKEN_LENGTH };
