// Trail Scribe tests. They need a throwaway Postgres database:
//   TRAIL_SCRIBE_TEST_DATABASE_URL=postgres://... node --test trail-scribe/test
// The trail_scribe schema in that database is dropped and rebuilt.
// Without the variable, every test is skipped.

const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const { Pool } = require('pg');
const { migrate } = require('../scripts/migrate');
const { mountTrailScribe } = require('..');

const URL_ = process.env.TRAIL_SCRIBE_TEST_DATABASE_URL;
const TOKEN = 'test-token-0123456789abcdef0123456789abcdef';
const skip = !URL_ ? 'TRAIL_SCRIBE_TEST_DATABASE_URL not set' : false;

if (URL_ && (URL_ === process.env.DATABASE_URL || URL_ === process.env.TRAIL_SCRIBE_DATABASE_URL)) {
  throw new Error('Refusing to run: the test database must not be the app database.');
}

let pool;
let server;
let base;

async function call(method, path, body, token = TOKEN) {
  const headers = {};
  if (token !== null) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await fetch(`${base}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* not JSON */ }
  return { status: res.status, body: json, text, headers: res.headers };
}

test.before(async () => {
  if (skip) return;
  pool = new Pool({ connectionString: URL_ });
  await pool.query('DROP SCHEMA IF EXISTS trail_scribe CASCADE');
  await migrate(URL_);
  await migrate(URL_); // second run must be harmless
  const app = express();
  app.use(express.json());
  mountTrailScribe(app, { db: pool, getToken: () => TOKEN });
  await new Promise((resolve) => { server = app.listen(0, '127.0.0.1', resolve); });
  base = `http://127.0.0.1:${server.address().port}`;
});

test.after(async () => {
  if (server) await new Promise((resolve) => server.close(resolve));
  if (pool) await pool.end();
});

test('rejects requests without the right token', { skip }, async () => {
  assert.equal((await call('GET', '/api/trail/beans', undefined, null)).status, 401);
  assert.equal((await call('GET', '/api/trail/beans', undefined, 'wrong')).status, 401);
  assert.equal((await call('GET', '/api/trail/beans')).status, 200);
});

test('stays locked when no token is configured', { skip }, async () => {
  const app = express();
  app.use(express.json());
  mountTrailScribe(app, { db: pool, getToken: () => '' });
  const s = await new Promise((resolve) => { const x = app.listen(0, '127.0.0.1', () => resolve(x)); });
  try {
    const res = await fetch(`http://127.0.0.1:${s.address().port}/api/trail/beans`, {
      headers: { Authorization: 'Bearer ' },
    });
    assert.equal(res.status, 503);
  } finally {
    await new Promise((resolve) => s.close(resolve));
  }
});

test('captures an utterance word for word as a fluid Bean', { skip }, async () => {
  const text = '  Trim hears the harmony first.\nThen the noise.  ';
  const res = await call('POST', '/api/trail/utterances', { text, tags: ['Trim', 'music', 'trim'] });
  assert.equal(res.status, 201);
  assert.equal(res.body.nucleus, text);
  assert.equal(res.body.title, 'Trim hears the harmony first.');
  assert.equal(res.body.state, 'fluid');
  assert.equal(res.body.origin, 'utterance');
  assert.deepEqual(res.body.shell.tags, ['trim', 'music']);
  assert.equal(res.body.echo.length, 1);
  assert.equal(res.body.echo[0].action, 'captured');
});

test('validates capture input', { skip }, async () => {
  assert.equal((await call('POST', '/api/trail/utterances', { text: '   ' })).status, 400);
  assert.equal((await call('POST', '/api/trail/utterances', { text: 'x', type: 'Nope' })).status, 400);
  assert.equal((await call('POST', '/api/trail/utterances', { text: 'x', tags: 'notalist' })).status, 400);
  assert.equal((await call('POST', '/api/trail/utterances', { text: 'x'.repeat(20001) })).status, 400);
});

test('crystallizing locks a Bean for good', { skip }, async () => {
  const made = await call('POST', '/api/trail/utterances', { text: 'The product is called Trail Scribe.' });
  const id = made.body.id;
  const res = await call('POST', `/api/trail/beans/${id}/crystallize`, { reason: 'ruled' });
  assert.equal(res.status, 200);
  assert.equal(res.body.state, 'crystallized');
  assert.ok(res.body.crystallizedAt);
  assert.equal(res.body.echo.at(-1).action, 'crystallized');
  assert.equal(res.body.echo.at(-1).reason, 'ruled');

  assert.equal((await call('POST', `/api/trail/beans/${id}/crystallize`, {})).status, 409);
  assert.equal((await call('PUT', `/api/trail/beans/${id}/tags`, { tags: ['x'] })).status, 409);

  await assert.rejects(
    pool.query("UPDATE trail_scribe.bean SET title = 'changed' WHERE id = $1", [id]),
    /crystallized and locked/,
  );
});

test('the database refuses edits to verbatim text, echo rewrites and deletes', { skip }, async () => {
  const made = await call('POST', '/api/trail/utterances', { text: 'original words' });
  const id = made.body.id;
  await assert.rejects(
    pool.query("UPDATE trail_scribe.bean SET nucleus = 'new words' WHERE id = $1", [id]),
    /cannot change/,
  );
  await assert.rejects(
    pool.query("UPDATE trail_scribe.bean SET echo = '[]'::jsonb WHERE id = $1", [id]),
    /append-only/,
  );
  await assert.rejects(
    pool.query(`UPDATE trail_scribe.bean SET echo = jsonb_set(echo, '{0,action}', '"forged"') WHERE id = $1`, [id]),
    /append-only/,
  );
  await assert.rejects(pool.query('DELETE FROM trail_scribe.bean WHERE id = $1', [id]), /cannot be deleted/);
  await assert.rejects(pool.query('TRUNCATE trail_scribe.bean CASCADE'), /cannot be deleted/);
  await assert.rejects(
    pool.query("INSERT INTO trail_scribe.bean (title, nucleus, state, crystallized_at) VALUES ('t','n','crystallized', now())"),
    /start fluid/,
  );
});

test('retagging a fluid Bean keeps its words and grows its echo', { skip }, async () => {
  const made = await call('POST', '/api/trail/utterances', { text: 'tag me', tags: ['a'] });
  const res = await call('PUT', `/api/trail/beans/${made.body.id}/tags`, { tags: ['b', 'c'] });
  assert.equal(res.status, 200);
  assert.deepEqual(res.body.shell.tags, ['b', 'c']);
  assert.equal(res.body.nucleus, 'tag me');
  assert.equal(res.body.echo.length, 2);
});

test('connections link Beans and show on both ends', { skip }, async () => {
  const a = (await call('POST', '/api/trail/utterances', { text: 'Blocker: sync is slow', type: 'Blocker' })).body;
  const b = (await call('POST', '/api/trail/utterances', { text: 'Batch the writes', type: 'Solution' })).body;
  const edge = await call('POST', '/api/trail/edges', { sourceId: b.id, targetId: a.id, relationshipType: 'solves' });
  assert.equal(edge.status, 201);
  assert.equal((await call('POST', '/api/trail/edges', { sourceId: b.id, targetId: a.id, relationshipType: 'solves' })).status, 400);
  assert.equal((await call('POST', '/api/trail/edges', { sourceId: a.id, targetId: a.id, relationshipType: 'solves' })).status, 400);
  assert.equal((await call('POST', '/api/trail/edges', { sourceId: a.id, targetId: b.id, relationshipType: 'likes' })).status, 400);

  const got = await call('GET', `/api/trail/beans/${a.id}`);
  assert.equal(got.body.corona.length, 1);
  assert.equal(got.body.corona[0].direction, 'in');
  assert.equal(got.body.corona[0].relationshipType, 'solves');
  assert.equal(got.body.corona[0].bean.id, b.id);
  await assert.rejects(pool.query('DELETE FROM trail_scribe.bean_edge'), /cannot be deleted/);
});

test('search matches every word, and can return rulings only', { skip }, async () => {
  const f = (await call('POST', '/api/trail/utterances', { text: 'Neko wants stability in the Slum', tags: ['neko'] })).body;
  const r = (await call('POST', '/api/trail/utterances', { text: 'Neko never leaves the Slum' })).body;
  await call('POST', `/api/trail/beans/${r.id}/crystallize`, {});

  const all = await call('GET', '/api/trail/search?q=neko%20slum');
  assert.equal(all.status, 200);
  const ids = all.body.beans.map((x) => x.id);
  assert.ok(ids.includes(f.id) && ids.includes(r.id));
  assert.equal(all.body.beans[0].id, r.id, 'rulings rank first');

  const rulings = await call('GET', '/api/trail/search?q=neko&crystallized=1');
  assert.deepEqual(rulings.body.beans.map((x) => x.id), [r.id]);

  const none = await call('GET', '/api/trail/search?q=neko%20zebra');
  assert.equal(none.body.beans.length, 0);

  const wild = await call('GET', '/api/trail/search?q=%25');
  assert.equal(wild.body.beans.length, 0, 'percent sign is literal');
  assert.equal((await call('GET', '/api/trail/search?q=')).status, 400);
});

test('trail lists newest first, pages, and filters by state', { skip }, async () => {
  const page = await call('GET', '/api/trail/beans?limit=2');
  assert.equal(page.body.beans.length, 2);
  assert.ok(new Date(page.body.beans[0].createdAt) >= new Date(page.body.beans[1].createdAt));
  const next = await call('GET', `/api/trail/beans?limit=2&before=${encodeURIComponent(page.body.beans[1].createdAt)}`);
  assert.equal(next.status, 200);
  for (const b of next.body.beans) assert.ok(!page.body.beans.some((p) => p.id === b.id));
  const crystal = await call('GET', '/api/trail/beans?state=crystallized');
  assert.ok(crystal.body.beans.length >= 1);
  assert.ok(crystal.body.beans.every((b) => b.state === 'crystallized'));
  assert.equal((await call('GET', '/api/trail/beans?state=other')).status, 400);
});

test('unknown or malformed Bean ids are a clean 404', { skip }, async () => {
  assert.equal((await call('GET', '/api/trail/beans/not-a-uuid')).status, 404);
  assert.equal((await call('GET', '/api/trail/beans/00000000-0000-0000-0000-000000000000')).status, 404);
  assert.equal((await call('POST', '/api/trail/beans/00000000-0000-0000-0000-000000000000/crystallize', {})).status, 404);
});

test('serves the capture page with a strict content policy', { skip }, async () => {
  const res = await call('GET', '/trail/', undefined, null);
  assert.equal(res.status, 200);
  assert.match(res.text, /Trail Scribe/);
  assert.match(res.headers.get('content-security-policy'), /script-src 'self'/);
  assert.equal(res.headers.get('x-frame-options'), 'DENY');
});
