// Trail Scribe data access. Raw SQL via pg, no ORM.
// Every function takes a pg Pool (or Client) as its first argument.

const TYPES = ['Spark', 'Blocker', 'Solution', 'Lore', 'Code', 'Task'];
const LAYERS = ['L1_Vision', 'L2_Roadmap', 'L3_Execution', 'L4_World', 'L5_Chronicle'];
const RELATIONSHIPS = [
  'solves', 'contradicts', 'evolves_into', 'parent_of', 'inspired_by',
  'blocks', 'validates', 'references', 'implements', 'crystallizes', 'supersedes',
];
// Links from another Bean that count as downstream use for the 90-day rule.
const DOWNSTREAM_USE = ['references', 'implements', 'validates', 'inspired_by'];
const CRYSTALLIZE_AFTER_DAYS = 90;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const MAX_NUCLEUS = 20000;
const MAX_TITLE = 200;
const MAX_TAGS = 20;
const MAX_TAG = 40;

class ValidationError extends Error {
  constructor(message) {
    super(message);
    this.name = 'ValidationError';
  }
}

// The request is well formed but the trail's rules refuse it (409).
class ConflictError extends Error {
  constructor(message) {
    super(message);
    this.name = 'ConflictError';
  }
}

// Every Bean read carries how many open challenges it has and whether a
// later Bean supersedes it.
const SELECT_BEAN = `SELECT b.*,
  (SELECT count(*)::int FROM trail_scribe.bean_edge c
    WHERE c.target_bean_id = b.id AND c.relationship_type = 'contradicts') AS challenge_count,
  EXISTS (SELECT 1 FROM trail_scribe.bean_edge s
    WHERE s.target_bean_id = b.id AND s.relationship_type = 'supersedes') AS superseded
  FROM trail_scribe.bean b`;

async function inTransaction(db, fn) {
  const client = await db.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

function isUuid(value) {
  return typeof value === 'string' && UUID_RE.test(value);
}

function cleanTags(tags) {
  if (tags === undefined || tags === null) return [];
  if (!Array.isArray(tags)) throw new ValidationError('tags must be a list');
  const out = [];
  for (const tag of tags) {
    if (typeof tag !== 'string') throw new ValidationError('each tag must be text');
    const t = tag.trim().toLowerCase();
    if (!t) continue;
    if (t.length > MAX_TAG) throw new ValidationError(`tags are limited to ${MAX_TAG} characters`);
    if (!out.includes(t)) out.push(t);
  }
  if (out.length > MAX_TAGS) throw new ValidationError(`at most ${MAX_TAGS} tags`);
  return out;
}

// Title defaults to the first line of the utterance, trimmed to fit.
function deriveTitle(text) {
  const firstLine = text.trim().split(/\r?\n/)[0].trim();
  return firstLine.length > 80 ? `${firstLine.slice(0, 77)}...` : firstLine;
}

function echoEntry(action, actor, extra) {
  return { action, actor: actor || 'author', at: new Date().toISOString(), ...(extra || {}) };
}

function rowToBean(row) {
  return {
    id: row.id,
    type: row.type,
    layer: row.layer,
    origin: row.origin,
    title: row.title,
    nucleus: row.nucleus,
    shell: row.shell,
    echo: row.echo,
    state: row.state,
    crystallizedAt: row.crystallized_at,
    gitHash: row.git_hash,
    gitUrl: row.git_url,
    createdAt: row.created_at,
    challengeCount: row.challenge_count === undefined ? undefined : row.challenge_count,
    superseded: row.superseded === undefined ? undefined : row.superseded,
  };
}

// Capture one Utterance verbatim. The text is stored exactly as given:
// no trimming, no rewriting. It starts as a fluid Bean.
function validateUtterance(input) {
  const { text, title, type, layer, tags } = input || {};
  if (typeof text !== 'string' || text.trim().length === 0) {
    throw new ValidationError('text is required');
  }
  if (text.length > MAX_NUCLEUS) {
    throw new ValidationError(`text is limited to ${MAX_NUCLEUS} characters`);
  }
  const beanType = type === undefined ? 'Spark' : type;
  if (!TYPES.includes(beanType)) throw new ValidationError(`type must be one of ${TYPES.join(', ')}`);
  const beanLayer = layer === undefined ? 'L1_Vision' : layer;
  if (!LAYERS.includes(beanLayer)) throw new ValidationError(`layer must be one of ${LAYERS.join(', ')}`);
  let beanTitle = title === undefined || title === null ? deriveTitle(text) : title;
  if (typeof beanTitle !== 'string' || !beanTitle.trim()) throw new ValidationError('title must be text');
  beanTitle = beanTitle.trim();
  if (beanTitle.length > MAX_TITLE) throw new ValidationError(`title is limited to ${MAX_TITLE} characters`);

  return { text, beanType, beanLayer, beanTitle, tags: cleanTags(tags) };
}

async function insertUtterance(db, v, actor, extraEcho) {
  const shell = { tags: v.tags, status: 'active' };
  const echo = [echoEntry('captured', actor, { mode: 'rambling', ...(extraEcho || {}) })];
  const { rows } = await db.query(
    `INSERT INTO trail_scribe.bean (type, layer, origin, title, nucleus, shell, echo)
     VALUES ($1, $2, 'utterance', $3, $4, $5, $6)
     RETURNING *`,
    [v.beanType, v.beanLayer, v.beanTitle, v.text, JSON.stringify(shell), JSON.stringify(echo)],
  );
  return rowToBean({ ...rows[0], challenge_count: 0, superseded: false });
}

async function captureUtterance(db, input, actor) {
  return insertUtterance(db, validateUtterance(input), actor);
}

// Answer a Bean with a new Utterance linked to it. kind 'challenge' links
// with contradicts (rulings stay open to challenge); kind 'supersede' links
// with supersedes (the old Bean stays on the trail, marked as replaced).
async function respondTo(db, targetId, input, actor, kind) {
  if (!isUuid(targetId)) return null;
  const relationship = kind === 'supersede' ? 'supersedes' : 'contradicts';
  const v = validateUtterance(input);
  const reason = (input || {}).reason;
  if (reason !== undefined && (typeof reason !== 'string' || reason.length > 2000)) {
    throw new ValidationError('reason must be text of at most 2000 characters');
  }
  return inTransaction(db, async (client) => {
    const target = await client.query('SELECT id FROM trail_scribe.bean WHERE id = $1 FOR SHARE', [targetId]);
    if (target.rows.length === 0) return null;
    const extra = { [kind === 'supersede' ? 'supersedes' : 'challenges']: targetId, ...(reason ? { reason } : {}) };
    const bean = await insertUtterance(client, v, actor, extra);
    await client.query(
      `INSERT INTO trail_scribe.bean_edge (source_bean_id, target_bean_id, relationship_type)
       VALUES ($1, $2, $3)`,
      [bean.id, targetId, relationship],
    );
    return { bean, targetId, relationshipType: relationship };
  });
}

async function getBean(db, id) {
  if (!isUuid(id)) return null;
  const { rows } = await db.query(`${SELECT_BEAN} WHERE b.id = $1`, [id]);
  if (rows.length === 0) return null;
  const bean = rowToBean(rows[0]);
  const edges = await db.query(
    `SELECT e.id, e.relationship_type, e.weight, e.source_bean_id, e.target_bean_id,
            CASE WHEN e.source_bean_id = $1 THEN 'out' ELSE 'in' END AS direction,
            other.id AS other_id, other.title AS other_title, other.state AS other_state
       FROM trail_scribe.bean_edge e
       JOIN trail_scribe.bean other
         ON other.id = CASE WHEN e.source_bean_id = $1 THEN e.target_bean_id ELSE e.source_bean_id END
      WHERE e.source_bean_id = $1 OR e.target_bean_id = $1
      ORDER BY e.created_at`,
    [id],
  );
  bean.corona = edges.rows.map((r) => ({
    id: r.id,
    relationshipType: r.relationship_type,
    weight: r.weight,
    direction: r.direction,
    bean: { id: r.other_id, title: r.other_title, state: r.other_state },
  }));
  bean.challenges = bean.corona
    .filter((e) => e.relationshipType === 'contradicts' && e.direction === 'in')
    .map((e) => e.bean);
  bean.supersededBy = bean.corona
    .filter((e) => e.relationshipType === 'supersedes' && e.direction === 'in')
    .map((e) => e.bean);
  return bean;
}

// The trail, newest first. Cursor is the created_at of the last row seen.
async function listTrail(db, opts) {
  const { limit = 50, before, state } = opts || {};
  const n = Math.min(Math.max(parseInt(limit, 10) || 50, 1), 200);
  const params = [];
  const where = [];
  if (before !== undefined) {
    const d = new Date(before);
    if (Number.isNaN(d.getTime())) throw new ValidationError('before must be a timestamp');
    params.push(d.toISOString());
    where.push(`b.created_at < $${params.length}`);
  }
  if (state !== undefined) {
    if (state !== 'fluid' && state !== 'crystallized') throw new ValidationError('state must be fluid or crystallized');
    params.push(state);
    where.push(`b.state = $${params.length}`);
  }
  params.push(n);
  const { rows } = await db.query(
    `${SELECT_BEAN}
      ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
      ORDER BY b.created_at DESC, b.id DESC
      LIMIT $${params.length}`,
    params,
  );
  return rows.map(rowToBean);
}

// Crystallize a fluid Bean into a ruling. One way, for good, and only by
// the author's own call through this function: nothing in a commit message
// or tag can do it. The 90-day rule applies: the Bean needs a downstream
// link from another Bean that is at least 90 days old. The database
// enforces the same rule. The Roux Condition is not enforced yet.
// Returns null if the Bean does not exist.
async function crystallize(db, id, input, actor) {
  if (!isUuid(id)) return null;
  const { reason } = input || {};
  if (reason !== undefined && (typeof reason !== 'string' || reason.length > 2000)) {
    throw new ValidationError('reason must be text of at most 2000 characters');
  }
  const check = await db.query(
    `SELECT b.state,
            (SELECT min(e.created_at) FROM trail_scribe.bean_edge e
              WHERE e.target_bean_id = b.id AND e.relationship_type = ANY($2)) AS first_use
       FROM trail_scribe.bean b WHERE b.id = $1`,
    [id, DOWNSTREAM_USE],
  );
  if (check.rows.length === 0) return null;
  const { state, first_use: firstUse } = check.rows[0];
  if (state === 'crystallized') throw new ConflictError('Bean is already crystallized');
  const eligibleAt = firstUse ? new Date(new Date(firstUse).getTime() + CRYSTALLIZE_AFTER_DAYS * 864e5) : null;
  if (!eligibleAt || eligibleAt > new Date()) {
    throw new ConflictError(eligibleAt
      ? `Not yet: this Bean can be crystallized from ${eligibleAt.toISOString()}, 90 days after its first downstream use.`
      : `Not yet: a Bean is crystallized only after 90 days of downstream use, and nothing links to this one yet (${DOWNSTREAM_USE.join(', ')}).`);
  }
  const entry = echoEntry('crystallized', actor, reason ? { reason } : undefined);
  const { rows } = await db.query(
    `UPDATE trail_scribe.bean
        SET state = 'crystallized',
            echo = echo || jsonb_build_array($2::jsonb)
      WHERE id = $1 AND state = 'fluid'
      RETURNING id`,
    [id, JSON.stringify(entry)],
  );
  if (rows.length === 0) throw new ConflictError('Bean is already crystallized');
  return getBean(db, id);
}

// Update the Shell (tags, status) of a fluid Bean. Nucleus never changes.
async function retag(db, id, input, actor) {
  if (!isUuid(id)) return null;
  const tags = cleanTags((input || {}).tags);
  const entry = echoEntry('retagged', actor, { tags });
  const { rows } = await db.query(
    `UPDATE trail_scribe.bean
        SET shell = jsonb_set(shell, '{tags}', $2::jsonb),
            echo = echo || jsonb_build_array($3::jsonb)
      WHERE id = $1 AND state = 'fluid'
      RETURNING *`,
    [id, JSON.stringify(tags), JSON.stringify(entry)],
  );
  if (rows.length > 0) return rowToBean(rows[0]);
  const existing = await db.query('SELECT state FROM trail_scribe.bean WHERE id = $1', [id]);
  if (existing.rows.length === 0) return null;
  throw new ConflictError('Bean is crystallized and locked');
}

async function connect(db, input) {
  const { sourceId, targetId, relationshipType, weight } = input || {};
  if (!isUuid(sourceId) || !isUuid(targetId)) throw new ValidationError('sourceId and targetId must be Bean ids');
  if (sourceId === targetId) throw new ValidationError('a Bean cannot connect to itself');
  if (!RELATIONSHIPS.includes(relationshipType)) {
    throw new ValidationError(`relationshipType must be one of ${RELATIONSHIPS.join(', ')}`);
  }
  const w = weight === undefined ? 1.0 : Number(weight);
  if (!(w > 0 && w <= 1)) throw new ValidationError('weight must be above 0 and at most 1');
  try {
    const { rows } = await db.query(
      `INSERT INTO trail_scribe.bean_edge (source_bean_id, target_bean_id, relationship_type, weight)
       VALUES ($1, $2, $3, $4)
       RETURNING id, source_bean_id, target_bean_id, relationship_type, weight, created_at`,
      [sourceId, targetId, relationshipType, w],
    );
    const r = rows[0];
    return {
      id: r.id,
      sourceId: r.source_bean_id,
      targetId: r.target_bean_id,
      relationshipType: r.relationship_type,
      weight: r.weight,
      createdAt: r.created_at,
    };
  } catch (err) {
    if (err.code === '23503') throw new ValidationError('both Beans must exist');
    if (err.code === '23505') throw new ValidationError('that connection already exists');
    throw err;
  }
}

// Search terms are whole words: letters, digits and underscore.
function searchTerms(q) {
  if (typeof q !== 'string' || !q.trim()) throw new ValidationError('q is required');
  if (q.length > 200) throw new ValidationError('q is limited to 200 characters');
  const terms = [...new Set(q.toLowerCase().match(/[\p{L}\p{N}_]+/gu) || [])].slice(0, 8);
  if (terms.length === 0) throw new ValidationError('q needs at least one word');
  return terms;
}

// Retrieval on whole terms and graph links, never substrings: "ark" does
// not match "dark". Every term must match the title, the nucleus or a tag as
// a whole word. Beans one link away from a match come after the matches,
// with the link that brought them in. crystallizedOnly is the grounded view.
async function search(db, opts) {
  const { q, crystallizedOnly = false, limit = 20 } = opts || {};
  const terms = searchTerms(q);
  const n = Math.min(Math.max(parseInt(limit, 10) || 20, 1), 50);
  const params = [];
  const clauses = terms.map((term) => {
    params.push(`\\m${term}\\M`);
    const p = `$${params.length}`;
    return `(b.title ~* ${p} OR b.nucleus ~* ${p}
             OR EXISTS (SELECT 1 FROM jsonb_array_elements_text(b.shell -> 'tags') t WHERE t ~* ${p}))`;
  });
  if (crystallizedOnly) clauses.push(`b.state = 'crystallized'`);
  params.push(n);
  const direct = await db.query(
    `${SELECT_BEAN}
      WHERE ${clauses.join(' AND ')}
      ORDER BY superseded ASC, (b.state = 'crystallized') DESC, b.created_at DESC
      LIMIT $${params.length}`,
    params,
  );
  const results = direct.rows.map((r) => ({ ...rowToBean(r), match: 'terms' }));
  const ids = results.map((b) => b.id);
  if (ids.length === 0 || results.length >= n) return results;

  const linked = await db.query(
    `SELECT b.*,
            (SELECT count(*)::int FROM trail_scribe.bean_edge c
              WHERE c.target_bean_id = b.id AND c.relationship_type = 'contradicts') AS challenge_count,
            EXISTS (SELECT 1 FROM trail_scribe.bean_edge s
              WHERE s.target_bean_id = b.id AND s.relationship_type = 'supersedes') AS superseded,
            e.relationship_type AS via_type,
            CASE WHEN e.source_bean_id = ANY($1::uuid[]) THEN e.source_bean_id ELSE e.target_bean_id END AS via_id,
            CASE WHEN e.source_bean_id = ANY($1::uuid[]) THEN 'out' ELSE 'in' END AS via_direction
       FROM trail_scribe.bean_edge e
       JOIN trail_scribe.bean b
         ON b.id = CASE WHEN e.source_bean_id = ANY($1::uuid[]) THEN e.target_bean_id ELSE e.source_bean_id END
      WHERE (e.source_bean_id = ANY($1::uuid[]) OR e.target_bean_id = ANY($1::uuid[]))
        AND NOT (b.id = ANY($1::uuid[]))
        ${crystallizedOnly ? "AND b.state = 'crystallized'" : ''}
      ORDER BY e.weight DESC, b.created_at DESC`,
    [ids],
  );
  const seen = new Set(ids);
  for (const r of linked.rows) {
    if (results.length >= n) break;
    if (seen.has(r.id)) continue;
    seen.add(r.id);
    results.push({
      ...rowToBean(r),
      match: 'link',
      via: { beanId: r.via_id, relationshipType: r.via_type, direction: r.via_direction },
    });
  }
  return results;
}

// Record one GitHub webhook delivery. Called only after the signature has
// been checked over the raw body. A repeated delivery id, or a commit already
// on the trail, is a no-op. Commits always land fluid: a [PODIUM] tag or any
// other text in a commit message never crystallizes anything.
const SHA_RE = /^[0-9a-f]{40}$/;
function shortText(value, max) {
  return typeof value === 'string' && value.length > 0 ? value.slice(0, max) : undefined;
}

async function recordGithubDelivery(db, { deliveryId, event, payload, allowedRepo }) {
  if (typeof deliveryId !== 'string' || !deliveryId || deliveryId.length > 100) {
    throw new ValidationError('missing delivery id');
  }
  const ev = shortText(event, 50) || 'unknown';
  return inTransaction(db, async (client) => {
    const seen = await client.query(
      `INSERT INTO trail_scribe.webhook_delivery (delivery_id, event) VALUES ($1, $2)
       ON CONFLICT (delivery_id) DO NOTHING RETURNING delivery_id`,
      [deliveryId, ev],
    );
    if (seen.rows.length === 0) return { duplicate: true, created: 0 };
    if (ev !== 'push') return { duplicate: false, created: 0, ignored: ev };

    const repo = payload && payload.repository && shortText(payload.repository.full_name, 200);
    if (allowedRepo && (!repo || repo.toLowerCase() !== allowedRepo.toLowerCase())) {
      return { duplicate: false, created: 0, ignored: 'repository' };
    }
    const ref = payload && shortText(payload.ref, 200);
    const commits = Array.isArray(payload && payload.commits) ? payload.commits.slice(0, 100) : [];
    let created = 0;
    for (const c of commits) {
      if (!c || typeof c.id !== 'string' || !SHA_RE.test(c.id)) continue;
      const message = typeof c.message === 'string' && c.message.length > 0
        ? c.message.slice(0, MAX_NUCLEUS) : `Commit ${c.id.slice(0, 7)}`;
      const url = typeof c.url === 'string' && c.url.startsWith('https://github.com/') && c.url.length <= 500
        ? c.url : null;
      const author = c.author || {};
      const echo = [{
        action: 'committed',
        actor: shortText(author.username, 100) || shortText(author.name, 100) || 'unknown',
        at: new Date().toISOString(),
        committedAt: shortText(c.timestamp, 40),
        repo,
        ref,
        deliveryId,
      }];
      const shell = { tags: ['commit'], status: 'active' };
      const ins = await client.query(
        `INSERT INTO trail_scribe.bean (type, layer, origin, title, nucleus, shell, echo, git_hash, git_url)
         VALUES ('Code', 'L3_Execution', 'git', $1, $2, $3, $4, $5, $6)
         ON CONFLICT (git_hash) WHERE git_hash IS NOT NULL DO NOTHING
         RETURNING id`,
        [deriveTitle(message) || `Commit ${c.id.slice(0, 7)}`, message, JSON.stringify(shell), JSON.stringify(echo), c.id, url],
      );
      created += ins.rows.length;
    }
    return { duplicate: false, created };
  });
}

module.exports = {
  TYPES,
  LAYERS,
  RELATIONSHIPS,
  DOWNSTREAM_USE,
  CRYSTALLIZE_AFTER_DAYS,
  ValidationError,
  ConflictError,
  captureUtterance,
  respondTo,
  recordGithubDelivery,
  getBean,
  listTrail,
  crystallize,
  retag,
  connect,
  search,
};
