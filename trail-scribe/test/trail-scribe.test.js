// Trail Scribe tests. They need a throwaway Postgres database and Node 24.7+
// (built-in argon2id):
//   TRAIL_SCRIBE_TEST_DATABASE_URL=postgres://... node --test trail-scribe/test/*.test.js
// The trail_scribe schema in that database is dropped and rebuilt.
// Without the variable, the database tests are skipped.

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const express = require('express');
const { Pool } = require('pg');
const { migrate } = require('../scripts/migrate');
const { mountTrailScribe } = require('..');
const auth = require('../lib/auth');
const { buildContext, GUIDANCE } = require('../lib/context');

const URL_ = process.env.TRAIL_SCRIBE_TEST_DATABASE_URL;
const USER = 'robert';
const PASSWORD = 'correct horse battery staple';
const SECRET = 'webhook-secret-0123456789abcdef';
const REPO = 'ProjectPortmanteau/Execution';
const skip = !URL_ ? 'TRAIL_SCRIBE_TEST_DATABASE_URL not set'
  : !auth.argon2Available() ? 'Node 24.7+ needed for argon2id' : false;

if (URL_ && (URL_ === process.env.DATABASE_URL || URL_ === process.env.TRAIL_SCRIBE_DATABASE_URL)) {
  throw new Error('Refusing to run: the test database must not be the app database.');
}

let pool;
let main;
let token;

// Same parser order as the real index.js: raw body for the webhook path,
// then the app-wide JSON parser, then Trail Scribe.
async function startApp(opts = {}) {
  const app = express();
  app.use('/api/trail/webhooks/github', express.raw({ type: 'application/json', limit: '1mb' }));
  app.use(express.json());
  mountTrailScribe(app, {
    db: pool,
    getWebhookSecret: () => (opts.secret === undefined ? SECRET : opts.secret),
    getWebhookRepo: () => (opts.repo === undefined ? REPO : opts.repo),
  });
  const server = await new Promise((resolve) => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
  return {
    base: `http://127.0.0.1:${server.address().port}`,
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}

async function call(method, urlPath, body, bearer = token, base = main.base) {
  const headers = {};
  if (bearer) headers.Authorization = `Bearer ${bearer}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await fetch(`${base}${urlPath}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* not JSON */ }
  return { status: res.status, body: json, text, headers: res.headers };
}

async function capture(text, extra = {}) {
  const res = await call('POST', '/api/trail/utterances', { text, ...extra });
  assert.equal(res.status, 201, res.text);
  return res.body;
}

// Give a Bean downstream use that started `days` ago. The trail stamps every
// edge with the server clock, so the test switches that trigger off for one
// insert to stand in for time passing.
async function useDownstream(targetId, days, relationship = 'references') {
  const user = await capture(`Builds on ${targetId}`);
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('ALTER TABLE trail_scribe.bean_edge DISABLE TRIGGER bean_edge_stamp');
    await client.query(
      `INSERT INTO trail_scribe.bean_edge (source_bean_id, target_bean_id, relationship_type, created_at)
       VALUES ($1, $2, $3, now() - make_interval(days => $4))`,
      [user.id, targetId, relationship, days],
    );
    await client.query('ALTER TABLE trail_scribe.bean_edge ENABLE TRIGGER bean_edge_stamp');
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
  return user;
}

async function makeRuling(text) {
  const bean = await capture(text);
  await useDownstream(bean.id, 91);
  const res = await call('POST', `/api/trail/beans/${bean.id}/crystallize`, {});
  assert.equal(res.status, 200, res.text);
  return res.body;
}

function sign(raw, secret = SECRET) {
  return `sha256=${crypto.createHmac('sha256', secret).update(raw).digest('hex')}`;
}

async function hook(raw, { event = 'push', delivery = crypto.randomUUID(), signature, base = main.base } = {}) {
  const res = await fetch(`${base}/api/trail/webhooks/github`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-GitHub-Event': event,
      'X-GitHub-Delivery': delivery,
      'X-Hub-Signature-256': signature === undefined ? sign(raw) : signature,
    },
    body: raw,
  });
  return { status: res.status, body: await res.json().catch(() => null) };
}

test.before(async () => {
  if (skip) return;
  pool = new Pool({ connectionString: URL_ });
  await pool.query('DROP SCHEMA IF EXISTS trail_scribe CASCADE');
  await migrate(URL_);
  await migrate(URL_); // second run must be harmless
  await auth.createAuthor(pool, USER, PASSWORD);
  main = await startApp();
  const res = await call('POST', '/api/trail/session', { username: USER, password: PASSWORD }, null);
  assert.equal(res.status, 201, res.text);
  token = res.body.token;
});

test.after(async () => {
  if (main) await main.close();
  if (pool) await pool.end();
});

// ---------- accounts ----------

test('passwords are stored only as argon2id hashes', { skip }, async () => {
  const { rows } = await pool.query('SELECT password_hash FROM trail_scribe.author WHERE username = $1', [USER]);
  assert.match(rows[0].password_hash, /^\$argon2id\$v=19\$m=19456,t=2,p=1\$/);
  assert.ok(!rows[0].password_hash.includes(PASSWORD));
  await assert.rejects(
    pool.query("INSERT INTO trail_scribe.author (username, password_hash) VALUES ('plain', 'hunter2hunter2')"),
    /check constraint/,
  );
  await assert.rejects(auth.createAuthor(pool, 'shorty', 'short'), /at least 12/);
  await assert.rejects(auth.createAuthor(pool, USER, PASSWORD), /taken/);
});

test('every route but sign-in and the signed webhook needs a session', { skip }, async () => {
  const routes = [
    ['GET', '/api/trail/meta'], ['GET', '/api/trail/beans'], ['POST', '/api/trail/utterances', { text: 'x' }],
    ['GET', '/api/trail/search?q=x'], ['GET', '/api/trail/context?q=x'], ['POST', '/api/trail/edges', {}],
    ['GET', '/api/trail/session'],
  ];
  for (const [method, p, body] of routes) {
    assert.equal((await call(method, p, body, null)).status, 401, `${method} ${p}`);
  }
  assert.equal((await call('GET', '/api/trail/beans', undefined, 'x'.repeat(43))).status, 401);
  const me = await call('GET', '/api/trail/session');
  assert.equal(me.status, 200);
  assert.equal(me.body.author.username, USER);
  const { rows } = await pool.query('SELECT token_hash FROM trail_scribe.author_session');
  assert.ok(rows.every((r) => r.token_hash !== token), 'only a hash of the token is stored');
});

test('wrong passwords fail, sign-out ends the session', { skip }, async () => {
  assert.equal((await call('POST', '/api/trail/session', { username: USER, password: 'wrong password!!' }, null)).status, 401);
  assert.equal((await call('POST', '/api/trail/session', { username: 'nobody', password: PASSWORD }, null)).status, 401);
  const s = await call('POST', '/api/trail/session', { username: 'ROBERT ', password: PASSWORD }, null);
  assert.equal(s.status, 201);
  assert.equal((await call('GET', '/api/trail/beans', undefined, s.body.token)).status, 200);
  assert.equal((await call('DELETE', '/api/trail/session', undefined, s.body.token)).status, 204);
  assert.equal((await call('GET', '/api/trail/beans', undefined, s.body.token)).status, 401);
});

test('repeated failed sign-ins are refused for a while', { skip }, async () => {
  const app = await startApp();
  try {
    for (let i = 0; i < 10; i += 1) {
      assert.equal((await call('POST', '/api/trail/session', { username: USER, password: `nope-nope-${i}` }, null, app.base)).status, 401);
    }
    const blocked = await call('POST', '/api/trail/session', { username: USER, password: PASSWORD }, null, app.base);
    assert.equal(blocked.status, 429);
    assert.ok(Number(blocked.headers.get('retry-after')) > 0);
  } finally {
    await app.close();
  }
});

test('an older hash is upgraded to current argon2id settings at sign-in', { skip }, async () => {
  const salt = crypto.randomBytes(16);
  const tag = crypto.argon2Sync('argon2id', {
    message: Buffer.from('older settings password'), nonce: salt, parallelism: 1, tagLength: 32, memory: 8192, passes: 1,
  });
  const b64 = (b) => b.toString('base64').replace(/=+$/, '');
  const old = `$argon2id$v=19$m=8192,t=1,p=1$${b64(salt)}$${b64(tag)}`;
  await pool.query('INSERT INTO trail_scribe.author (username, password_hash) VALUES ($1, $2)', ['legacy', old]);
  const s = await call('POST', '/api/trail/session', { username: 'legacy', password: 'older settings password' }, null);
  assert.equal(s.status, 201);
  const { rows } = await pool.query("SELECT password_hash FROM trail_scribe.author WHERE username = 'legacy'");
  assert.match(rows[0].password_hash, /m=19456,t=2,p=1/);
});

// ---------- capture ----------

test('captures an utterance word for word as a fluid Bean, signed by the author', { skip }, async () => {
  const text = '  Trim hears the harmony first.\nThen the noise.  ';
  const res = await call('POST', '/api/trail/utterances', { text, tags: ['Trim', 'music', 'trim'], actor: 'someone else' });
  assert.equal(res.status, 201);
  assert.equal(res.body.nucleus, text);
  assert.equal(res.body.title, 'Trim hears the harmony first.');
  assert.equal(res.body.state, 'fluid');
  assert.equal(res.body.origin, 'utterance');
  assert.deepEqual(res.body.shell.tags, ['trim', 'music']);
  assert.equal(res.body.echo.length, 1);
  assert.equal(res.body.echo[0].action, 'captured');
  assert.equal(res.body.echo[0].actor, USER, 'the actor comes from the session, not the request');
});

test('validates capture input', { skip }, async () => {
  assert.equal((await call('POST', '/api/trail/utterances', { text: '   ' })).status, 400);
  assert.equal((await call('POST', '/api/trail/utterances', { text: 'x', type: 'Nope' })).status, 400);
  assert.equal((await call('POST', '/api/trail/utterances', { text: 'x', tags: 'notalist' })).status, 400);
  assert.equal((await call('POST', '/api/trail/utterances', { text: 'x'.repeat(20001) })).status, 400);
});

// ---------- crystallization ----------

test('crystallizing waits for 90 days of downstream use', { skip }, async () => {
  const bean = await capture('The product is called Trail Scribe.');
  const none = await call('POST', `/api/trail/beans/${bean.id}/crystallize`, {});
  assert.equal(none.status, 409);
  assert.match(none.body.error, /90 days of downstream use/);

  await useDownstream(bean.id, 10);
  const early = await call('POST', `/api/trail/beans/${bean.id}/crystallize`, {});
  assert.equal(early.status, 409);
  assert.match(early.body.error, /can be crystallized from/);

  await useDownstream(bean.id, 200, 'contradicts');
  assert.equal((await call('POST', `/api/trail/beans/${bean.id}/crystallize`, {})).status, 409, 'a challenge is not use');

  await assert.rejects(
    pool.query("UPDATE trail_scribe.bean SET state = 'crystallized' WHERE id = $1", [bean.id]),
    /90 days of downstream use/,
    'the database enforces the rule too',
  );

  await useDownstream(bean.id, 91);
  const res = await call('POST', `/api/trail/beans/${bean.id}/crystallize`, { reason: 'ruled' });
  assert.equal(res.status, 200, res.text);
  assert.equal(res.body.state, 'crystallized');
  assert.ok(res.body.crystallizedAt);
  assert.equal(res.body.echo.at(-1).action, 'crystallized');
  assert.equal(res.body.echo.at(-1).actor, USER);
  assert.equal(res.body.echo.at(-1).reason, 'ruled');
});

test('a ruling is locked for good', { skip }, async () => {
  const ruling = await makeRuling('Neko never leaves the Slum.');
  assert.equal((await call('POST', `/api/trail/beans/${ruling.id}/crystallize`, {})).status, 409);
  assert.equal((await call('PUT', `/api/trail/beans/${ruling.id}/tags`, { tags: ['x'] })).status, 409);
  await assert.rejects(
    pool.query("UPDATE trail_scribe.bean SET title = 'changed' WHERE id = $1", [ruling.id]),
    /crystallized and locked/,
  );
});

test('trail timestamps come from the server clock', { skip }, async () => {
  const { rows } = await pool.query(
    `INSERT INTO trail_scribe.bean (title, nucleus, created_at) VALUES ('t', 'n', now() - interval '1 year')
     RETURNING created_at > now() - interval '1 minute' AS fresh`,
  );
  assert.equal(rows[0].fresh, true);
  const a = await capture('stamp a');
  const b = await capture('stamp b');
  const edge = await pool.query(
    `INSERT INTO trail_scribe.bean_edge (source_bean_id, target_bean_id, relationship_type, created_at)
     VALUES ($1, $2, 'references', now() - interval '1 year')
     RETURNING created_at > now() - interval '1 minute' AS fresh`,
    [a.id, b.id],
  );
  assert.equal(edge.rows[0].fresh, true, 'an edge cannot be backdated to fake 90 days');
});

// ---------- challenge and supersede ----------

test('a ruling stays open to challenge', { skip }, async () => {
  const ruling = await makeRuling('Boolean answers in plain prose.');
  const res = await call('POST', `/api/trail/beans/${ruling.id}/challenge`, { text: 'Plain prose loses the lore voice.' });
  assert.equal(res.status, 201, res.text);
  assert.equal(res.body.relationshipType, 'contradicts');
  assert.equal(res.body.bean.echo[0].challenges, ruling.id);

  const got = await call('GET', `/api/trail/beans/${ruling.id}`);
  assert.equal(got.body.state, 'crystallized', 'the ruling itself is unchanged');
  assert.equal(got.body.nucleus, 'Boolean answers in plain prose.');
  assert.equal(got.body.challengeCount, 1);
  assert.deepEqual(got.body.challenges.map((c) => c.id), [res.body.bean.id]);
  assert.equal((await call('POST', '/api/trail/beans/00000000-0000-0000-0000-000000000000/challenge', { text: 'x' })).status, 404);
});

test('superseding replaces a Bean without deleting it', { skip }, async () => {
  const old = await capture('The capital is Port Vell.');
  const res = await call('POST', `/api/trail/beans/${old.id}/supersede`, { text: 'The capital is Port Ill.', reason: 'renamed' });
  assert.equal(res.status, 201, res.text);
  assert.equal(res.body.relationshipType, 'supersedes');

  const got = await call('GET', `/api/trail/beans/${old.id}`);
  assert.equal(got.status, 200, 'the old Bean is still on the trail');
  assert.equal(got.body.superseded, true);
  assert.deepEqual(got.body.supersededBy.map((b) => b.id), [res.body.bean.id]);
  await assert.rejects(pool.query('DELETE FROM trail_scribe.bean WHERE id = $1', [old.id]), /cannot be deleted/);

  const listed = await call('GET', '/api/trail/beans?limit=200');
  const row = listed.body.beans.find((b) => b.id === old.id);
  assert.equal(row.superseded, true);
});

// ---------- no deletes ----------

test('the database refuses edits to verbatim text, echo rewrites and deletes', { skip }, async () => {
  const made = await capture('original words');
  const id = made.id;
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
  await pool.query("INSERT INTO trail_scribe.webhook_delivery (delivery_id, event) VALUES ('test-delivery', 'ping')");
  await assert.rejects(pool.query('DELETE FROM trail_scribe.webhook_delivery'), /cannot be deleted/);
  await assert.rejects(
    pool.query("INSERT INTO trail_scribe.bean (title, nucleus, state, crystallized_at) VALUES ('t','n','crystallized', now())"),
    /start fluid/,
  );
  const fks = await pool.query(
    `SELECT confdeltype FROM pg_constraint
      WHERE conrelid = 'trail_scribe.bean_edge'::regclass AND contype = 'f'`,
  );
  assert.ok(fks.rows.length === 2 && fks.rows.every((r) => r.confdeltype === 'r'), 'edges never cascade-delete');
});

test('retagging a fluid Bean keeps its words and grows its echo', { skip }, async () => {
  const made = await capture('tag me', { tags: ['a'] });
  const res = await call('PUT', `/api/trail/beans/${made.id}/tags`, { tags: ['b', 'c'] });
  assert.equal(res.status, 200);
  assert.deepEqual(res.body.shell.tags, ['b', 'c']);
  assert.equal(res.body.nucleus, 'tag me');
  assert.equal(res.body.echo.length, 2);
});

test('connections link Beans and show on both ends', { skip }, async () => {
  const a = await capture('Blocker: sync is slow', { type: 'Blocker' });
  const b = await capture('Batch the writes', { type: 'Solution' });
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

// ---------- retrieval ----------

test('search matches whole words, never substrings', { skip }, async () => {
  const dark = await capture('The dark tower holds the ticket booth');
  const ark = await capture('The Ark is the GitHub ledger');
  const ids = async (q) => (await call('GET', `/api/trail/search?q=${encodeURIComponent(q)}`)).body.beans.map((b) => b.id);

  const arkHits = await ids('ark');
  assert.ok(arkHits.includes(ark.id));
  assert.ok(!arkHits.includes(dark.id), '"ark" must not match "dark"');
  assert.ok(!(await ids('tick')).includes(dark.id), '"tick" must not match "ticket"');
  assert.ok((await ids('ticket')).includes(dark.id));
  assert.ok((await ids('DARK, tower!')).includes(dark.id), 'punctuation and case are ignored');
  assert.ok(!(await ids('dark ledger')).includes(dark.id), 'every word must match');
  assert.equal((await call('GET', '/api/trail/search?q=%25')).status, 400, 'no words, no search');
  assert.equal((await call('GET', '/api/trail/search?q=')).status, 400);
});

test('search matches tags as whole words', { skip }, async () => {
  const tagged = await capture('Untitled thought', { tags: ['story-genesis'] });
  const hits = (await call('GET', '/api/trail/search?q=genesis')).body.beans.map((b) => b.id);
  assert.ok(hits.includes(tagged.id));
  const misses = (await call('GET', '/api/trail/search?q=gene')).body.beans.map((b) => b.id);
  assert.ok(!misses.includes(tagged.id));
});

test('search follows graph links and ranks rulings first', { skip }, async () => {
  const fluid = await capture('Wren keeps the lighthouse journal');
  const ruling = await makeRuling('Wren was born on the lighthouse island');
  const neighbor = await capture('Salt stains on every page', { type: 'Lore' });
  await call('POST', '/api/trail/edges', { sourceId: neighbor.id, targetId: ruling.id, relationshipType: 'inspired_by' });

  const res = await call('GET', '/api/trail/search?q=wren%20lighthouse');
  const beans = res.body.beans;
  assert.equal(beans[0].id, ruling.id, 'rulings rank first');
  assert.ok(beans.some((b) => b.id === fluid.id && b.match === 'terms'));
  const linked = beans.find((b) => b.id === neighbor.id);
  assert.ok(linked, 'a Bean linked to a match comes back too');
  assert.equal(linked.match, 'link');
  assert.deepEqual(linked.via, { beanId: ruling.id, relationshipType: 'inspired_by', direction: 'in' });
  assert.ok(beans.indexOf(linked) > beans.findIndex((b) => b.id === fluid.id), 'links come after matches');

  const rulingsOnly = await call('GET', '/api/trail/search?q=wren&crystallized=1');
  assert.deepEqual(rulingsOnly.body.beans.map((b) => b.id), [ruling.id]);
});

// ---------- grounding text: rulings cite and stay open ----------

test('grounding text cites rulings and keeps them open to challenge', { skip }, async () => {
  const ruling = await makeRuling('Gull Harbor has no bridges.');
  await call('POST', `/api/trail/beans/${ruling.id}/challenge`, { text: 'Chapter 4 mentions a bridge.' });
  const res = await call('GET', '/api/trail/context?q=gull%20harbor');
  assert.equal(res.status, 200);
  assert.ok(res.body.context.includes(`[${ruling.id}] RULING, 1 OPEN CHALLENGE`));
  assert.match(res.body.context, /cite it by its id/);
  assert.match(res.body.context, /not beyond question/);
  assert.doesNotMatch(res.body.context, /do not question/i);
});

test('grounding guidance never tells a model to stop questioning', () => {
  assert.doesNotMatch(GUIDANCE, /do not question|don't question|never question/i);
  assert.match(buildContext([]), /The trail has nothing on this/);
});

// ---------- webhook ----------

function pushPayload(commits, repo = REPO) {
  // Pretty-printed on purpose: JSON.stringify(req.body) would give
  // different bytes, so only a raw-body check can pass.
  return JSON.stringify({ ref: 'refs/heads/main', repository: { full_name: repo }, commits }, null, 2);
}

function commit(message) {
  return {
    id: crypto.randomBytes(20).toString('hex'),
    message,
    url: 'https://github.com/ProjectPortmanteau/Execution/commit/abc',
    timestamp: '2026-12-11T10:00:00Z',
    author: { username: 'ProjectPortmanteau', name: 'Robert' },
  };
}

test('webhook checks the signature over the raw body', { skip }, async () => {
  const raw = pushPayload([commit('Add capture page')]);
  assert.equal((await hook(raw, { signature: 'sha256=00' })).status, 401);
  assert.equal((await hook(raw, { signature: sign(raw, 'another-secret-0123456789') })).status, 401);
  assert.equal((await hook(raw, { signature: sign(JSON.stringify(JSON.parse(raw))) })).status, 401,
    'a signature over re-serialized JSON is not accepted');
  const ok = await hook(raw);
  assert.equal(ok.status, 200);
  assert.equal(ok.body.created, 1);
});

test('webhook commits land fluid with git provenance, and [PODIUM] crystallizes nothing', { skip }, async () => {
  const c = commit('[PODIUM] Lock the Bean schema\n\nDetails here.');
  const res = await hook(pushPayload([c]));
  assert.equal(res.body.created, 1);
  const { rows } = await pool.query('SELECT * FROM trail_scribe.bean WHERE git_hash = $1', [c.id]);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].state, 'fluid');
  assert.equal(rows[0].origin, 'git');
  assert.equal(rows[0].nucleus, c.message);
  assert.equal(rows[0].title, '[PODIUM] Lock the Bean schema');
  assert.equal(rows[0].git_url, c.url);
  assert.equal(rows[0].echo[0].action, 'committed');
});

test('webhook redeliveries and repeated commits are no-ops', { skip }, async () => {
  const c = commit('Batch the writes');
  const raw = pushPayload([c]);
  const delivery = crypto.randomUUID();
  assert.equal((await hook(raw, { delivery })).body.created, 1);
  const again = await hook(raw, { delivery });
  assert.equal(again.status, 200);
  assert.equal(again.body.duplicate, true);
  const other = await hook(raw); // new delivery id, same commit
  assert.equal(other.body.created, 0);
  const { rows } = await pool.query('SELECT count(*)::int AS n FROM trail_scribe.bean WHERE git_hash = $1', [c.id]);
  assert.equal(rows[0].n, 1);
});

test('webhook ignores other events and other repositories', { skip }, async () => {
  assert.deepEqual((await hook('{"zen":"Keep it logically awesome."}', { event: 'ping' })).body,
    { duplicate: false, created: 0, ignored: 'ping' });
  const c = commit('From a fork');
  const res = await hook(pushPayload([c], 'someone/else'));
  assert.equal(res.body.ignored, 'repository');
  const { rows } = await pool.query('SELECT 1 FROM trail_scribe.bean WHERE git_hash = $1', [c.id]);
  assert.equal(rows.length, 0);
  assert.equal((await hook('{}', { delivery: '' })).status, 400);
});

test('webhook stays off without a secret', { skip }, async () => {
  const app = await startApp({ secret: '' });
  try {
    assert.equal((await hook('{}', { base: app.base })).status, 503);
  } finally {
    await app.close();
  }
});

// ---------- no hosted model ----------

test('no hosted model call anywhere in Trail Scribe', () => {
  const root = path.join(__dirname, '..');
  const files = [];
  (function walk(dir) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, entry.name);
      if (entry.isDirectory()) { if (entry.name !== 'test') walk(p); } else if (/\.(js|html)$/.test(entry.name)) files.push(p);
    }
  }(root));
  assert.ok(files.length > 5);
  for (const file of files) {
    const src = fs.readFileSync(file, 'utf8');
    const name = path.relative(root, file);
    assert.doesNotMatch(src, /openai|anthropic|groq|openrouter|gemini|replit|ollama|huggingface/i, name);
    assert.doesNotMatch(src, /require\(['"](https?|undici|axios|node-fetch)['"]\)/, name);
    if (!name.startsWith('public')) assert.doesNotMatch(src, /\bfetch\(/, `${name} makes no outbound requests`);
    else {
      for (const m of src.matchAll(/fetch\(([^,)]+)/g)) assert.match(m[1], /^'\/api\/trail'/, `${name} only calls its own API`);
    }
  }
});

// ---------- misc ----------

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

test('serves the sign-in page with a strict content policy', { skip }, async () => {
  const res = await call('GET', '/trail/', undefined, null);
  assert.equal(res.status, 200);
  assert.match(res.text, /Trail Scribe/);
  assert.match(res.text, /autocomplete="current-password"/);
  assert.match(res.headers.get('content-security-policy'), /script-src 'self'/);
  assert.equal(res.headers.get('x-frame-options'), 'DENY');
});
