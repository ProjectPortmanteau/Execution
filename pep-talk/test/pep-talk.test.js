'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { articulateCandidate, registerProvider, createProvider, MIN_DECISIONS } = require('..');
const { buildPrompt } = require('../prompt');
const { validateArticulation, extractJson } = require('../validate');

const decisions = [
  { id: 'd1', at: '2026-01-04', summary: 'Kept the draft private until the chapter was finished', chose: 'wait', over: 'post a teaser' },
  { id: 'd2', at: '2026-02-10', summary: 'Turned down a co-writing offer', chose: 'write alone', over: 'collaborate' },
  { id: 'd3', at: '2026-03-15', summary: 'Shared an unfinished outline with a beta reader', chose: 'share early', over: 'wait' },
  { id: 'd4', at: '2026-04-20', summary: 'Rewrote scene 1.3 instead of publishing it', chose: 'rewrite', over: 'publish' },
  { id: 'd5', at: '2026-05-02', summary: 'Held the Substack essay a week to cut it down', chose: 'hold', over: 'publish on schedule' },
];
const candidate = { id: 'c1', decisions, stated: ['Build in public'] };

const good = {
  proposition: 'Finish it before anyone sees it',
  opening: 'I\'m seeing something in us: most of our calls held work back until it felt done.',
  supporting: ['d1', 'd2', 'd4', 'd5'],
  complicating: ['d3'],
  complicating_note: 'Sharing the outline early with a beta reader cuts against it.',
  stated_gap: 'The stated principle is to build in public, and four of five decisions held work back.',
  question: 'Is it "finish first", or is it "choose who sees it unfinished"?',
};

const fakeProvider = (...replies) => {
  const calls = [];
  return {
    name: 'fake',
    calls,
    async generate(input) {
      calls.push(input);
      const r = replies[Math.min(calls.length - 1, replies.length - 1)];
      if (r instanceof Error) throw r;
      return typeof r === 'string' ? r : JSON.stringify(r);
    },
  };
};

test('a clean reply comes back as ok with provenance', async () => {
  const provider = fakeProvider(good);
  const out = await articulateCandidate(candidate, { provider, now: () => 'T' });
  assert.equal(out.status, 'ok');
  assert.equal(out.articulation.proposition, good.proposition);
  assert.deepEqual(out.provenance, { candidate_id: 'c1', provider: 'fake', decision_ids: ['d1', 'd2', 'd3', 'd4', 'd5'], attempts: 1, started_at: 'T', finished_at: 'T' });
});

test('the prompt lists every decision oldest first and the stated principles', () => {
  const { system, messages } = buildPrompt(candidate);
  assert.match(system, /proposition for the two of you to debate/);
  const body = messages[0].content;
  assert.ok(body.indexOf('[d1]') < body.indexOf('[d5]'));
  assert.match(body, /chose: wait \| over: post a teaser/);
  assert.match(body, /- Build in public/);
});

test('below the threshold nothing is sent to the model', async () => {
  const provider = fakeProvider(good);
  const out = await articulateCandidate({ id: 'c2', decisions: decisions.slice(0, MIN_DECISIONS - 1) }, { provider });
  assert.equal(out.status, 'not_ready');
  assert.equal(provider.calls.length, 0);
});

test('with no provider configured PEP Talk stays quiet', async () => {
  assert.equal((await articulateCandidate(candidate, { env: {} })).status, 'no_provider');
  assert.equal((await articulateCandidate(candidate, { env: { PEP_TALK_PROVIDER: 'none' } })).status, 'no_provider');
});

test('providers are chosen by env and unknown names fail loudly', () => {
  registerProvider('test-echo', (env) => ({ name: `echo:${env.X}`, generate: async () => '' }));
  assert.equal(createProvider({ PEP_TALK_PROVIDER: 'test-echo', X: '1' }).name, 'echo:1');
  assert.throws(() => createProvider({ PEP_TALK_PROVIDER: 'nope' }), /not registered/);
});

test('a broken reply is repaired once with the problems fed back', async () => {
  const bad = { ...good, supporting: ['d1', 'd2', 'd4', 'd5', 'd9'] };
  const provider = fakeProvider(bad, good);
  const out = await articulateCandidate(candidate, { provider });
  assert.equal(out.status, 'ok');
  assert.equal(out.provenance.attempts, 2);
  const repair = provider.calls[1].messages.at(-1).content;
  assert.match(repair, /not given: d9/);
});

test('a reply that stays broken is rejected, never shown', async () => {
  const provider = fakeProvider({ ...good, opening: 'Clearly you are someone who finishes things.' });
  const out = await articulateCandidate(candidate, { provider });
  assert.equal(out.status, 'rejected');
  assert.ok(out.problems.some((p) => /certainty/.test(p)));
  assert.ok(out.problems.some((p) => /speak of us/.test(p)));
});

test('provider failure is an error result, not a throw', async () => {
  const out = await articulateCandidate(candidate, { provider: fakeProvider(new Error('connection refused')) });
  assert.equal(out.status, 'error');
  assert.match(out.error, /connection refused/);
});

test('malformed candidates are a caller bug and throw', async () => {
  await assert.rejects(articulateCandidate({ decisions: [{ id: 'a', summary: 'x' }, { id: 'a', summary: 'y' }] }, { provider: null }), /appears twice/);
});

test('validation: decisions dropped from both lists are caught (coherence illusion)', () => {
  const r = validateArticulation(JSON.stringify({ ...good, complicating: [] }), candidate);
  assert.equal(r.ok, false);
  assert.ok(r.problems.some((p) => /not placed.*d3/.test(p)));
});

test('validation: praise is caught (flattery trap)', () => {
  const r = validateArticulation(JSON.stringify({ ...good, opening: 'I\'m seeing an admirable patience in us.' }), candidate);
  assert.ok(r.problems.some((p) => /flatters/.test(p)));
});

test('validation: stated_gap must be null when nothing was stated', () => {
  const r = validateArticulation(JSON.stringify(good), { ...candidate, stated: [] });
  assert.ok(r.problems.some((p) => /must be null/.test(p)));
  assert.equal(validateArticulation(JSON.stringify({ ...good, stated_gap: null }), { ...candidate, stated: [] }).ok, true);
});

test('validation: a decision cannot both support and complicate', () => {
  const r = validateArticulation(JSON.stringify({ ...good, complicating: ['d3', 'd1'] }), candidate);
  assert.ok(r.problems.some((p) => /both supporting and complicating: d1/.test(p)));
});

test('replies wrapped in think blocks or code fences still parse', () => {
  const wrapped = `<think>weighing it</think>\n\`\`\`json\n${JSON.stringify(good)}\n\`\`\``;
  assert.deepEqual(extractJson(wrapped).supporting, good.supporting);
  assert.equal(extractJson('no json here'), null);
});
