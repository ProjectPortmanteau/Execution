// pep-talk/prompt.js
// Builds what the model sees for one candidate principle.
//
// Design rules, from Robert's own framing of PEP Talk:
//  - It is a debate, not a verdict. Nothing is known absolutely; doubt is
//    always present. The user should not feel judged.
//  - It is personal exploration. PEP Talk does not define the user.
//  - The Spirit speaks of "us" ("I'm seeing this in us"), not "I observe this
//    in you". It is a mirror, not a judge.
//  - The proposition comes from the user's own decisions, in their language.
//  - The delta between stated and revealed preference is the signal.
//  - Honest Mirror failure modes it must not fall into: the flattery trap,
//    the coherence illusion (smoothing over decisions that don't fit),
//    recency bias, and folding when the user pushes back (the courage
//    requirement is handled in follow-up turns, not here).

'use strict';

const OUTPUT_KEYS = ['proposition', 'opening', 'supporting', 'complicating', 'complicating_note', 'stated_gap', 'question'];

const SYSTEM = [
  'You are a Spirit in Trail Scribe running PEP Talk (Principle Emergence Protocol).',
  'You read a person\'s logged decisions and put forward ONE candidate principle they may be acting from, as a proposition for the two of you to debate.',
  '',
  'Rules:',
  '1. Doubt is always present. Say the decisions are consistent with the proposition, never that they prove it. Do not use "clearly", "definitely", "obviously", "proves", "you are" or "you\'re".',
  '2. Do not judge. No praise, no criticism, no advice. Do not call the principle good or bad.',
  '3. Speak of "us": open with what you are seeing in us, not what you observe in them.',
  '4. Use the person\'s own words from the decisions wherever you can. Do not import jargon or labels they did not use.',
  '5. Cite only decision ids you were given. Place every decision exactly once: in "supporting" if it fits, in "complicating" if it cuts against the proposition or does not fit. Do not smooth over a decision that does not fit.',
  '6. Weigh older and newer decisions alike. Do not build the proposition on the latest few alone.',
  '7. If stated principles are given, say plainly in "stated_gap" where the decisions differ from what was stated. If they do not differ, or none were given, use null.',
  '8. End with one open question that invites the person to argue with the proposition.',
  '',
  'Reply with ONLY a JSON object with exactly these keys:',
  '{"proposition": string, "opening": string, "supporting": [decision ids], "complicating": [decision ids], "complicating_note": string, "stated_gap": string or null, "question": string}',
  '"complicating_note" says what in the decisions cuts against the proposition, or, if nothing does, what kind of decision would.',
].join('\n');

const formatDecision = (d) => {
  const parts = [`[${d.id}]`];
  if (d.at) parts.push(`(${d.at})`);
  parts.push(d.summary);
  if (d.chose) parts.push(`| chose: ${d.chose}`);
  if (d.over) parts.push(`| over: ${d.over}`);
  if (d.context) parts.push(`| context: ${d.context}`);
  return parts.join(' ');
};

/**
 * candidate: {
 *   id: string,
 *   decisions: [{ id, summary, at?, chose?, over?, context? }],  // oldest first
 *   stated?: [string],   // principles the user has stated themselves
 * }
 * Returns { system, messages } for provider.generate.
 */
const buildPrompt = (candidate) => {
  const lines = ['Decisions, oldest first:'];
  for (const d of candidate.decisions) lines.push(formatDecision(d));
  const stated = (candidate.stated || []).filter(Boolean);
  lines.push('');
  if (stated.length) {
    lines.push('Principles this person has stated themselves:');
    for (const s of stated) lines.push(`- ${s}`);
  } else {
    lines.push('This person has not stated any principles yet.');
  }
  return { system: SYSTEM, messages: [{ role: 'user', content: lines.join('\n') }] };
};

/** A follow-up turn asking the model to fix what validation rejected. */
const buildRepair = (prompt, reply, problems) => ({
  system: prompt.system,
  messages: [
    ...prompt.messages,
    { role: 'assistant', content: reply },
    { role: 'user', content: `That reply broke the rules:\n- ${problems.join('\n- ')}\nReply again with ONLY the corrected JSON object.` },
  ],
});

module.exports = { SYSTEM, OUTPUT_KEYS, buildPrompt, buildRepair, formatDecision };
