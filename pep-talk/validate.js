// pep-talk/validate.js
// Checks a model reply before anything reaches the user. One bad early
// articulation can poison the user's trust in the Spirit, so a reply that
// breaks a rule is repaired or dropped, never shown.

'use strict';

const { OUTPUT_KEYS } = require('./prompt');

// Certainty and verdict language. Checked in the proposition and opening,
// where the Spirit speaks; the question may echo the user's own words.
const CERTAINTY = [/\bclearly\b/i, /\bdefinitely\b/i, /\bobviously\b/i, /\bprov(e|es|en|ing)\b/i, /\bwithout (a )?doubt\b/i, /\byou are\b/i, /\byou'?re\b/i];

// The flattery trap. Praise in any field means the mirror is flattering.
const PRAISE = [/\badmirabl[ey]\b/i, /\bimpressive\b/i, /\bbrilliant\b/i, /\bwonderful\b/i, /\binspiring\b/i, /\bcommendabl[ey]\b/i, /\bproud\b/i];

// The opening speaks of us, not of "you" alone.
const US = /\b(us|we|our|ours)\b/i;

const stripThinking = (text) => String(text).replace(/<think>[\s\S]*?<\/think>/g, '').replace(/^[\s\S]*<\/think>/, '').trim();

/** Pull the first JSON object out of a reply that may carry fences or prose. */
const extractJson = (reply) => {
  const text = stripThinking(reply).replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '');
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start === -1 || end <= start) return null;
  try {
    return JSON.parse(text.slice(start, end + 1));
  } catch {
    return null;
  }
};

const isText = (v) => typeof v === 'string' && v.trim().length > 0;
const isIdList = (v) => Array.isArray(v) && v.every((x) => typeof x === 'string');

/**
 * Returns { ok: true, value } or { ok: false, problems: [string] }.
 * value is the parsed articulation with ids de-duplicated.
 */
const validateArticulation = (reply, candidate) => {
  const parsed = extractJson(reply);
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, problems: ['reply was not a single JSON object'] };
  }

  const problems = [];
  const missing = OUTPUT_KEYS.filter((k) => !(k in parsed));
  if (missing.length) problems.push(`missing keys: ${missing.join(', ')}`);
  const extra = Object.keys(parsed).filter((k) => !OUTPUT_KEYS.includes(k));
  if (extra.length) problems.push(`unexpected keys: ${extra.join(', ')}`);

  for (const k of ['proposition', 'opening', 'complicating_note', 'question']) {
    if (k in parsed && !isText(parsed[k])) problems.push(`"${k}" must be non-empty text`);
  }
  if ('stated_gap' in parsed && parsed.stated_gap !== null && !isText(parsed.stated_gap)) {
    problems.push('"stated_gap" must be text or null');
  }
  for (const k of ['supporting', 'complicating']) {
    if (k in parsed && !isIdList(parsed[k])) problems.push(`"${k}" must be a list of decision ids`);
  }
  if (problems.length) return { ok: false, problems };

  const known = new Set(candidate.decisions.map((d) => d.id));
  const supporting = [...new Set(parsed.supporting)];
  const complicating = [...new Set(parsed.complicating)];

  // Fabrication: every cited id must be one the model was given.
  const unknown = [...supporting, ...complicating].filter((id) => !known.has(id));
  if (unknown.length) problems.push(`cites decision ids that were not given: ${unknown.join(', ')}`);

  if (!supporting.length) problems.push('"supporting" is empty: a proposition needs at least one decision behind it');

  const both = supporting.filter((id) => complicating.includes(id));
  if (both.length) problems.push(`decisions placed as both supporting and complicating: ${both.join(', ')}`);

  // Coherence illusion and recency bias: every decision has to be accounted
  // for, so ones that don't fit can't be quietly dropped.
  const placed = new Set([...supporting, ...complicating]);
  const unplaced = [...known].filter((id) => !placed.has(id));
  if (unplaced.length) problems.push(`decisions not placed in supporting or complicating: ${unplaced.join(', ')}`);

  for (const k of ['proposition', 'opening']) {
    const hit = CERTAINTY.find((re) => re.test(parsed[k]));
    if (hit) problems.push(`"${k}" claims certainty or a verdict (${parsed[k].match(hit)[0]})`);
  }
  for (const k of ['proposition', 'opening', 'complicating_note', 'stated_gap', 'question']) {
    if (!isText(parsed[k])) continue;
    const hit = PRAISE.find((re) => re.test(parsed[k]));
    if (hit) problems.push(`"${k}" flatters (${parsed[k].match(hit)[0]})`);
  }

  if (!US.test(parsed.opening)) problems.push('"opening" must speak of us, not only of you');
  if (!parsed.question.trim().endsWith('?')) problems.push('"question" must be a question');

  const hasStated = (candidate.stated || []).some(Boolean);
  if (!hasStated && parsed.stated_gap !== null) problems.push('"stated_gap" must be null when no principles were stated');

  if (problems.length) return { ok: false, problems };

  return {
    ok: true,
    value: {
      proposition: parsed.proposition.trim(),
      opening: parsed.opening.trim(),
      supporting,
      complicating,
      complicating_note: parsed.complicating_note.trim(),
      stated_gap: parsed.stated_gap === null ? null : parsed.stated_gap.trim(),
      question: parsed.question.trim(),
    },
  };
};

module.exports = { validateArticulation, extractJson, stripThinking, CERTAINTY, PRAISE };
