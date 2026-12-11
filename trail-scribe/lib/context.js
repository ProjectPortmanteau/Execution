// Grounding text for a model that answers from the Author's Trail.
// This only builds text. Trail Scribe makes no model call of any kind:
// a later local model (run on the author's own hardware) reads this.
//
// Rulings are explained and cited, and they stay open to challenge.
// The Feb kit's "Do not question them; explain them" is deliberately gone.

const GUIDANCE = [
  'You are answering from the Author\'s Trail.',
  'Beans marked RULING are the author\'s crystallized decisions. When you use one, cite it by its id.',
  'Explain a ruling when asked. A ruling is not beyond question: if the person challenges one, engage with the challenge on its merits, say where the ruling holds and where it does not, and say that a challenge can be recorded on the trail.',
  'Do not agree just to agree, and do not invent anything the trail does not say. If the trail has nothing on a point, say so.',
  'A Bean marked SUPERSEDED has been replaced by a later Bean; say so if you mention it.',
].join('\n');

function label(bean) {
  const parts = [bean.state === 'crystallized' ? 'RULING' : 'FLUID'];
  if (bean.superseded) parts.push('SUPERSEDED');
  if (bean.challengeCount) parts.push(`${bean.challengeCount} OPEN CHALLENGE${bean.challengeCount === 1 ? '' : 'S'}`);
  return parts.join(', ');
}

function buildContext(beans) {
  const blocks = (beans || []).map((b) => {
    const via = b.via ? `\nfound through: ${b.via.relationshipType} link with ${b.via.beanId}` : '';
    return `[${b.id}] ${label(b)}\ntitle: ${b.title}${via}\n${b.nucleus}`;
  });
  return `${GUIDANCE}\n\n${blocks.length ? blocks.join('\n\n---\n\n') : 'The trail has nothing on this.'}`;
}

module.exports = { buildContext, GUIDANCE };
