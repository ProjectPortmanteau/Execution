// Trail Scribe accounts and sessions.
//
// Passwords: argon2id through Node's built-in crypto.argon2 (Node 24.7+),
// stored as PHC strings. No password is ever stored or logged in plain text.
// Sessions: a random token goes to the browser once; only its sha256 is kept.
// Every API route except sign-in and the signed GitHub webhook needs a session.

const crypto = require('crypto');
const { promisify } = require('util');

// OWASP baseline for argon2id: 19 MiB memory, 2 passes, 1 lane.
const PARAMS = { memory: 19456, passes: 2, parallelism: 1, tagLength: 32 };
const SALT_BYTES = 16;
const MIN_PASSWORD = 12;
const MAX_PASSWORD = 256;
const USERNAME_RE = /^[a-z0-9_.-]{3,40}$/;
const SESSION_TTL_MS = 12 * 60 * 60 * 1000;
const FAIL_WINDOW_MS = 15 * 60 * 1000;
const MAX_FAILS = 10;

class AuthUnavailableError extends Error {
  constructor() {
    super('Trail Scribe sign-in needs Node 24.7 or newer (built-in argon2id).');
    this.name = 'AuthUnavailableError';
  }
}

class AuthInputError extends Error {
  constructor(message) {
    super(message);
    this.name = 'AuthInputError';
  }
}

function argon2Available() {
  return typeof crypto.argon2 === 'function';
}

function runArgon2(password, salt, params) {
  if (!argon2Available()) throw new AuthUnavailableError();
  return promisify(crypto.argon2)('argon2id', {
    message: Buffer.from(password, 'utf8'),
    nonce: salt,
    parallelism: params.parallelism,
    tagLength: params.tagLength,
    memory: params.memory,
    passes: params.passes,
  });
}

function b64(buf) {
  return buf.toString('base64').replace(/=+$/, '');
}

function checkPassword(password) {
  if (typeof password !== 'string') throw new AuthInputError('password must be text');
  if (password.length < MIN_PASSWORD) throw new AuthInputError(`password must be at least ${MIN_PASSWORD} characters`);
  if (password.length > MAX_PASSWORD) throw new AuthInputError(`password is limited to ${MAX_PASSWORD} characters`);
}

function normalizeUsername(username) {
  if (typeof username !== 'string') throw new AuthInputError('username must be text');
  const u = username.trim().toLowerCase();
  if (!USERNAME_RE.test(u)) throw new AuthInputError('username is 3 to 40 of a-z, 0-9, dot, dash or underscore');
  return u;
}

async function hashPassword(password) {
  checkPassword(password);
  const salt = crypto.randomBytes(SALT_BYTES);
  const tag = await runArgon2(password, salt, PARAMS);
  return `$argon2id$v=19$m=${PARAMS.memory},t=${PARAMS.passes},p=${PARAMS.parallelism}$${b64(salt)}$${b64(tag)}`;
}

function parsePhc(phc) {
  const m = /^\$argon2id\$v=19\$m=(\d+),t=(\d+),p=(\d+)\$([A-Za-z0-9+/]+)\$([A-Za-z0-9+/]+)$/.exec(phc || '');
  if (!m) return null;
  const tag = Buffer.from(m[5], 'base64');
  return {
    params: { memory: Number(m[1]), passes: Number(m[2]), parallelism: Number(m[3]), tagLength: tag.length },
    salt: Buffer.from(m[4], 'base64'),
    tag,
  };
}

async function verifyPassword(password, phc) {
  const parsed = parsePhc(phc);
  if (!parsed || typeof password !== 'string' || password.length > MAX_PASSWORD) return false;
  const tag = await runArgon2(password, parsed.salt, parsed.params);
  return tag.length === parsed.tag.length && crypto.timingSafeEqual(tag, parsed.tag);
}

function needsRehash(phc) {
  const parsed = parsePhc(phc);
  if (!parsed) return true;
  return Object.keys(PARAMS).some((k) => parsed.params[k] !== PARAMS[k]);
}

// A fixed hash to verify against when the username is unknown, so a miss
// takes as long as a wrong password.
let dummyHash = null;
async function getDummyHash() {
  if (!dummyHash) dummyHash = await hashPassword(crypto.randomBytes(24).toString('hex'));
  return dummyHash;
}

function hashToken(token) {
  return crypto.createHash('sha256').update(token, 'utf8').digest('hex');
}

async function createAuthor(db, username, password) {
  const u = normalizeUsername(username);
  const hash = await hashPassword(password);
  try {
    const { rows } = await db.query(
      'INSERT INTO trail_scribe.author (username, password_hash) VALUES ($1, $2) RETURNING id, username, created_at',
      [u, hash],
    );
    return rows[0];
  } catch (err) {
    if (err.code === '23505') throw new AuthInputError('that username is taken');
    throw err;
  }
}

async function setPassword(db, username, password) {
  const u = normalizeUsername(username);
  const hash = await hashPassword(password);
  const { rowCount } = await db.query(
    'UPDATE trail_scribe.author SET password_hash = $2, updated_at = now() WHERE username = $1',
    [u, hash],
  );
  if (rowCount === 0) throw new AuthInputError('no such author');
  // A new password signs out every existing session.
  await db.query(
    'DELETE FROM trail_scribe.author_session WHERE author_id = (SELECT id FROM trail_scribe.author WHERE username = $1)',
    [u],
  );
}

// Returns { token, expiresAt, author } or null when the sign-in fails.
async function signIn(db, username, password) {
  let u;
  try {
    u = normalizeUsername(username);
  } catch (err) {
    await verifyPassword(String(password || ''), await getDummyHash());
    return null;
  }
  const { rows } = await db.query(
    'SELECT id, username, password_hash FROM trail_scribe.author WHERE username = $1',
    [u],
  );
  const author = rows[0];
  const ok = await verifyPassword(typeof password === 'string' ? password : '', author ? author.password_hash : await getDummyHash());
  if (!author || !ok) return null;

  if (needsRehash(author.password_hash)) {
    const fresh = await hashPassword(password);
    await db.query('UPDATE trail_scribe.author SET password_hash = $2, updated_at = now() WHERE id = $1', [author.id, fresh]);
  }

  await db.query('DELETE FROM trail_scribe.author_session WHERE author_id = $1 AND expires_at <= now()', [author.id]);
  const token = crypto.randomBytes(32).toString('base64url');
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS);
  await db.query(
    'INSERT INTO trail_scribe.author_session (token_hash, author_id, expires_at) VALUES ($1, $2, $3)',
    [hashToken(token), author.id, expiresAt.toISOString()],
  );
  return { token, expiresAt: expiresAt.toISOString(), author: { id: author.id, username: author.username } };
}

async function signOut(db, token) {
  await db.query('DELETE FROM trail_scribe.author_session WHERE token_hash = $1', [hashToken(token)]);
}

function bearer(req) {
  const match = /^Bearer\s+([A-Za-z0-9_-]{20,200})$/.exec(req.get('authorization') || '');
  return match ? match[1] : null;
}

// Per-key failure counter (key is an IP or a username).
function failureLimiter() {
  const fails = new Map();
  return {
    blocked(key, now) {
      const r = fails.get(key);
      if (r && r.resetAt <= now) { fails.delete(key); return 0; }
      return r && r.count >= MAX_FAILS ? Math.ceil((r.resetAt - now) / 1000) : 0;
    },
    fail(key, now) {
      const r = fails.get(key) || { count: 0, resetAt: now + FAIL_WINDOW_MS };
      r.count += 1;
      fails.set(key, r);
    },
    clear(key) { fails.delete(key); },
  };
}

function requireSession(db) {
  const limiter = failureLimiter();
  return async function trailScribeSession(req, res, next) {
    const ip = req.ip || 'unknown';
    const now = Date.now();
    const wait = limiter.blocked(ip, now);
    if (wait) {
      res.set('Retry-After', String(wait));
      return res.status(429).json({ error: 'Too many failed attempts. Try again later.' });
    }
    const token = bearer(req);
    if (token) {
      try {
        const { rows } = await db.query(
          `SELECT a.id, a.username FROM trail_scribe.author_session s
             JOIN trail_scribe.author a ON a.id = s.author_id
            WHERE s.token_hash = $1 AND s.expires_at > now()`,
          [hashToken(token)],
        );
        if (rows.length) {
          limiter.clear(ip);
          req.author = rows[0];
          req.sessionToken = token;
          return next();
        }
      } catch (err) {
        return next(err);
      }
    }
    limiter.fail(ip, now);
    return res.status(401).json({ error: 'Sign in first.' });
  };
}

module.exports = {
  AuthUnavailableError,
  AuthInputError,
  argon2Available,
  hashPassword,
  verifyPassword,
  needsRehash,
  createAuthor,
  setPassword,
  signIn,
  signOut,
  requireSession,
  failureLimiter,
  bearer,
  MIN_PASSWORD,
};
