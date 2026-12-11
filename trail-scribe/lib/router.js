// Trail Scribe HTTP API. Mounted under /api/trail by trail-scribe/index.js.

const express = require('express');
const store = require('./store');
const { requireToken } = require('./auth');

function createRouter({ db, getToken }) {
  const router = express.Router();
  router.use(requireToken(getToken));
  router.use(express.json({ limit: '64kb' }));

  const wrap = (fn) => async (req, res) => {
    try {
      await fn(req, res);
    } catch (err) {
      if (err instanceof store.ValidationError) {
        return res.status(400).json({ error: err.message });
      }
      if (err && err.code === 'P0001') {
        return res.status(409).json({ error: err.message });
      }
      if (err && err.type === 'entity.parse.failed') {
        return res.status(400).json({ error: 'Invalid JSON' });
      }
      console.error('[TrailScribe] request failed:', err && err.message);
      return res.status(500).json({ error: 'Internal error' });
    }
  };

  router.get('/meta', (req, res) => {
    res.json({ types: store.TYPES, layers: store.LAYERS, relationships: store.RELATIONSHIPS });
  });

  router.post('/utterances', wrap(async (req, res) => {
    const bean = await store.captureUtterance(db, req.body);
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
    try {
      const bean = await store.crystallize(db, req.params.id, req.body);
      if (!bean) return res.status(404).json({ error: 'Not found' });
      return res.json(bean);
    } catch (err) {
      if (err instanceof store.ValidationError && /already crystallized/.test(err.message)) {
        return res.status(409).json({ error: err.message });
      }
      throw err;
    }
  }));

  router.put('/beans/:id/tags', wrap(async (req, res) => {
    try {
      const bean = await store.retag(db, req.params.id, req.body);
      if (!bean) return res.status(404).json({ error: 'Not found' });
      return res.json(bean);
    } catch (err) {
      if (err instanceof store.ValidationError && /locked/.test(err.message)) {
        return res.status(409).json({ error: err.message });
      }
      throw err;
    }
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

  // Body parse errors land here.
  router.use((err, req, res, next) => {
    if (err && err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Invalid JSON' });
    if (err && err.type === 'entity.too.large') return res.status(413).json({ error: 'Too large' });
    return next(err);
  });

  return router;
}

module.exports = { createRouter };
