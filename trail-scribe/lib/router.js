// Trail Scribe HTTP API. Mounted under /api/trail by trail-scribe/index.js.
//
// Open routes:   POST /session (sign in), POST /webhooks/github (signed).
// Every other route needs a signed-in author session.

const express = require('express');
const store = require('./store');
const auth = require('./auth');
const { buildContext } = require('./context');
const { verifyGitHubSignature } = require('../../utils/webhookSecurity');

const MIN_WEBHOOK_SECRET = 16;

function createRouter({ db, getWebhookSecret, getWebhookRepo }) {
  const router = express.Router();
  const secretFn = getWebhookSecret || (() => '');
  const repoFn = getWebhookRepo || (() => '');

  const wrap = (fn) => async (req, res) => {
    try {
      await fn(req, res);
    } catch (err) {
      if (err instanceof store.ValidationError || err instanceof auth.AuthInputError) {
        return res.status(400).json({ error: err.message });
      }
      if (err instanceof store.ConflictError) return res.status(409).json({ error: err.message });
      if (err instanceof auth.AuthUnavailableError) return res.status(503).json({ error: err.message });
      if (err && err.code === '23001') return res.status(409).json({ error: err.message });
      console.error('[TrailScribe] request failed:', err && err.message);
      return res.status(500).json({ error: 'Internal error' });
    }
  };

  // GitHub webhook. The HMAC is checked over the raw bytes GitHub signed,
  // using the repo's own utils/webhookSecurity.js. index.js mounts a raw
  // body parser for this path ahead of the app-wide JSON parser.
  router.post('/webhooks/github',
    express.raw({ type: 'application/json', limit: '1mb' }),
    wrap(async (req, res) => {
      const secret = secretFn();
      if (!secret || secret.length < MIN_WEBHOOK_SECRET) {
        return res.status(503).json({ error: 'Webhook is off: no secret configured.' });
      }
      if (!Buffer.isBuffer(req.body)) return res.status(400).json({ error: 'Raw body unavailable' });
      if (!verifyGitHubSignature(req.body, req.get('x-hub-signature-256'), secret)) {
        return res.status(401).json({ error: 'Bad signature' });
      }
      let payload;
      try {
        payload = JSON.parse(req.body.toString('utf8'));
      } catch (err) {
        return res.status(400).json({ error: 'Invalid JSON' });
      }
      const result = await store.recordGithubDelivery(db, {
        deliveryId: req.get('x-github-delivery'),
        event: req.get('x-github-event'),
        payload,
        allowedRepo: repoFn(),
      });
      return res.status(200).json(result);
    }));

  // Sign in. Failures are limited per IP and per username.
  const loginLimiter = auth.failureLimiter();
  router.post('/session', express.json({ limit: '4kb' }), wrap(async (req, res) => {
    const { username, password } = req.body || {};
    const ip = `ip:${req.ip || 'unknown'}`;
    const user = `u:${String(username || '').trim().toLowerCase().slice(0, 40)}`;
    const now = Date.now();
    const wait = Math.max(loginLimiter.blocked(ip, now), loginLimiter.blocked(user, now));
    if (wait) {
      res.set('Retry-After', String(wait));
      return res.status(429).json({ error: 'Too many failed attempts. Try again later.' });
    }
    if (!auth.argon2Available()) throw new auth.AuthUnavailableError();
    const session = await auth.signIn(db, username, password);
    if (!session) {
      loginLimiter.fail(ip, now);
      loginLimiter.fail(user, now);
      return res.status(401).json({ error: 'That username and password did not work.' });
    }
    loginLimiter.clear(ip);
    loginLimiter.clear(user);
    return res.status(201).json(session);
  }));

  router.use(auth.requireSession(db));
  router.use(express.json({ limit: '64kb' }));

  router.get('/session', (req, res) => res.json({ author: req.author }));

  router.delete('/session', wrap(async (req, res) => {
    await auth.signOut(db, req.sessionToken);
    res.status(204).end();
  }));

  router.get('/meta', (req, res) => {
    res.json({
      types: store.TYPES,
      layers: store.LAYERS,
      relationships: store.RELATIONSHIPS,
      crystallizeAfterDays: store.CRYSTALLIZE_AFTER_DAYS,
      downstreamUse: store.DOWNSTREAM_USE,
    });
  });

  const actor = (req) => req.author.username;

  router.post('/utterances', wrap(async (req, res) => {
    const bean = await store.captureUtterance(db, req.body, actor(req));
    res.status(201).json(bean);
  }));

  router.get('/beans', wrap(async (req, res) => {
    const beans = await store.listTrail(db, {
      limit: req.query.limit,
      before: req.query.before,
      state: req.query.state,
    });
    res.json({ beans });
  }));

  router.get('/beans/:id', wrap(async (req, res) => {
    const bean = await store.getBean(db, req.params.id);
    if (!bean) return res.status(404).json({ error: 'Not found' });
    return res.json(bean);
  }));

  router.post('/beans/:id/crystallize', wrap(async (req, res) => {
    const bean = await store.crystallize(db, req.params.id, req.body, actor(req));
    if (!bean) return res.status(404).json({ error: 'Not found' });
    return res.json(bean);
  }));

  // A challenge is a new Utterance that contradicts the Bean. Works on
  // rulings too: crystallized does not mean closed to question.
  router.post('/beans/:id/challenge', wrap(async (req, res) => {
    const result = await store.respondTo(db, req.params.id, req.body, actor(req), 'challenge');
    if (!result) return res.status(404).json({ error: 'Not found' });
    return res.status(201).json(result);
  }));

  // Superseding replaces a Bean with a new one. Nothing is deleted.
  router.post('/beans/:id/supersede', wrap(async (req, res) => {
    const result = await store.respondTo(db, req.params.id, req.body, actor(req), 'supersede');
    if (!result) return res.status(404).json({ error: 'Not found' });
    return res.status(201).json(result);
  }));

  router.put('/beans/:id/tags', wrap(async (req, res) => {
    const bean = await store.retag(db, req.params.id, req.body, actor(req));
    if (!bean) return res.status(404).json({ error: 'Not found' });
    return res.json(bean);
  }));

  router.post('/edges', wrap(async (req, res) => {
    const edge = await store.connect(db, req.body);
    res.status(201).json(edge);
  }));

  router.get('/search', wrap(async (req, res) => {
    const beans = await store.search(db, {
      q: req.query.q,
      crystallizedOnly: req.query.crystallized === '1' || req.query.crystallized === 'true',
      limit: req.query.limit,
    });
    res.json({ beans });
  }));

  // Grounding text for a later local model. No model is called here.
  router.get('/context', wrap(async (req, res) => {
    const beans = await store.search(db, {
      q: req.query.q,
      crystallizedOnly: !(req.query.all === '1' || req.query.all === 'true'),
      limit: req.query.limit,
    });
    res.json({ context: buildContext(beans), beans });
  }));

  // Body parse errors land here.
  router.use((err, req, res, next) => {
    if (err && err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Invalid JSON' });
    if (err && err.type === 'entity.too.large') return res.status(413).json({ error: 'Too large' });
    return next(err);
  });

  return router;
}

module.exports = { createRouter };
