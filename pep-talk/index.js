// pep-talk/index.js
// PEP Talk LLM layer: turns a candidate principle (flagged by the scaffold
// once five or more implicit decisions are logged) into an articulation the
// Spirit can put to the user as a proposition to debate.
//
// No database access and no HTTP here. The caller (the scaffold's candidate
// detector) hands in the candidate and gets back a result to store and show.

'use strict';

const { buildPrompt, buildRepair } = require('./prompt');
const { validateArticulation } = require('./validate');
const { createProvider, registerProvider, listProviders, assertProvider } = require('./providers');

// The scaffold flags a candidate at 5+ implicit decisions.
const MIN_DECISIONS = 5;

/** Returns a list of problems with the candidate's shape, empty if fine. */
const checkCandidate = (candidate) => {
  if (!candidate || typeof candidate !== 'object') return ['candidate must be an object'];
  const problems = [];
  if (!Array.isArray(candidate.decisions)) return ['candidate.decisions must be an array'];
  const ids = new Set();
  candidate.decisions.forEach((d, i) => {
    if (!d || typeof d.id !== 'string' || !d.id) problems.push(`decision ${i} has no id`);
    else if (ids.has(d.id)) problems.push(`decision id ${d.id} appears twice`);
    else ids.add(d.id);
    if (!d || typeof d.summary !== 'string' || !d.summary.trim()) problems.push(`decision ${i} has no summary`);
  });
  if (candidate.stated !== undefined && !Array.isArray(candidate.stated)) problems.push('candidate.stated must be an array when given');
  return problems;
};

/**
 * articulateCandidate(candidate, { provider, maxRepairs, now })
 *
 * Result is always an object, never a throw for model trouble:
 *   { status: 'ok', articulation, provenance }
 *   { status: 'not_ready', reason }          fewer than MIN_DECISIONS decisions
 *   { status: 'no_provider' }                PEP_TALK_PROVIDER unset or "none"
 *   { status: 'rejected', problems, provenance }  model broke the rules after repairs
 *   { status: 'error', error, provenance }   the provider itself failed
 *
 * Only 'ok' should ever be shown to the user. Bad input (a malformed
 * candidate) does throw, because that is a caller bug.
 */
const articulateCandidate = async (candidate, options = {}) => {
  const problems = checkCandidate(candidate);
  if (problems.length) throw new TypeError(`invalid PEP Talk candidate: ${problems.join('; ')}`);

  if (candidate.decisions.length < MIN_DECISIONS) {
    return { status: 'not_ready', reason: `${candidate.decisions.length} decisions logged; PEP Talk needs ${MIN_DECISIONS}` };
  }

  const provider = 'provider' in options ? options.provider : createProvider(options.env);
  if (!provider) return { status: 'no_provider' };
  assertProvider(provider, 'provider');

  const maxRepairs = Number.isInteger(options.maxRepairs) ? options.maxRepairs : 1;
  const now = options.now || (() => new Date().toISOString());
  const provenance = {
    candidate_id: candidate.id ?? null,
    provider: provider.name || 'unnamed',
    decision_ids: candidate.decisions.map((d) => d.id),
    attempts: 0,
    started_at: now(),
  };

  const prompt = buildPrompt(candidate);
  let turn = prompt;
  let lastProblems = [];

  for (let attempt = 0; attempt <= maxRepairs; attempt += 1) {
    let reply;
    provenance.attempts += 1;
    try {
      reply = await provider.generate(turn);
    } catch (err) {
      return { status: 'error', error: err && err.message ? err.message : String(err), provenance: { ...provenance, finished_at: now() } };
    }
    const result = validateArticulation(reply, candidate);
    if (result.ok) {
      return { status: 'ok', articulation: result.value, provenance: { ...provenance, finished_at: now() } };
    }
    lastProblems = result.problems;
    turn = buildRepair(prompt, String(reply), result.problems);
  }

  return { status: 'rejected', problems: lastProblems, provenance: { ...provenance, finished_at: now() } };
};

module.exports = {
  MIN_DECISIONS,
  articulateCandidate,
  checkCandidate,
  createProvider,
  registerProvider,
  listProviders,
};
