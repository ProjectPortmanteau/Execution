// Trail Scribe data access. Raw SQL via pg, no ORM.
// Every function takes a pg Pool (or Client) as its first argument.

const TYPES = ['Spark', 'Blocker', 'Solution', 'Lore', 'Code', 'Task'];
const LAYERS = ['L1_Vision', 'L2_Roadmap', 'L3_Execution', 'L4_World', 'L5_Chronicle'];
const RELATIONSHIPS = [
  'solves', 'contradicts', 'evolves_into', 'parent_of', 'inspired_by',
  'blocks', 'validates', 'references', 'implements', 'crystallizes',
];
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
  };
}

// Capture one Utterance verbatim. The text is stored exactly as given:
// no trimming, no rewriting. It starts as a fluid Bean.
async function captureUtterance(db, input) {
  const { text, title, type, layer, tags, actor } = input || {};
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

  const shell = { tags: cleanTags(tags), status: 'active' };
  const echo = [echoEntry('captured', actor, { mode: 'rambling' })];

  const { rows } = await db.query(
    `INSERT INTO trail_scribe.bean (type, layer, origin, title, nucleus, shell, echo)
     VALUES ($1, $2, 'utterance', $3, $4, $5, $6)
     RETURNING *`,
    [beanType, beanLayer, beanTitle, text, JSON.stringify(shell), JSON.stringify(echo)],
  );
  return rowToBean(rows[0]);
}

async function getBean(db, id) {
  if (!isUuid(id)) return null;
  const { rows } = await db.query('SELECT * FROM trail_scribe.bean WHERE id = $1', [id]);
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
    where.push(`created_at < $${params.length}`);
  }
  if (state !== undefined) {
    if (state !== 'fluid' && state !== 'crystallized') throw new ValidationError('state must be fluid or crystallized');
    params.push(state);
    where.push(`state = $${params.length}`);
  }
  params.push(n);
  const { rows } = await db.query(
    `SELECT * FROM trail_scribe.bean
      ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
      ORDER BY created_at DESC, id DESC
      LIMIT $${params.length}`,
    params,
  );
  return rows.map(rowToBean);
}

// Crystallize a fluid Bean into a ruling. One way, for good.
// Returns null if the Bean does not exist; throws if it is already locked.
async function crystallize(db, id, input) {
  if (!isUuid(id)) return null;
  const { actor, reason } = input || {};
  if (reason !== undefined && (typeof reason !== 'string' || reason.length > 2000)) {
    throw new ValidationError('reason must be text of at most 2000 characters');
  }
  const entry = echoEntry('crystallized', actor, reason ? { reason } : undefined);
  const { rows } = await db.query(
    `UPDATE trail_scribe.bean
        SET state = 'crystallized',
            echo = echo || jsonb_build_array($2::jsonb)
      WHERE id = $1 AND state = 'fluid'
      RETURNING *`,
    [id, JSON.stringify(entry)],
  );
  if (rows.length > 0) return rowToBean(rows[0]);
  const existing = await db.query('SELECT state FROM trail_scribe.bean WHERE id = $1', [id]);
  if (existing.rows.length === 0) return null;
  throw new ValidationError('Bean is already crystallized');
}

// Update the Shell (tags, status) of a fluid Bean. Nucleus never changes.
async function retag(db, id, input) {
  if (!isUuid(id)) return null;
  const tags = cleanTags((input || {}).tags);
  const entry = echoEntry('retagged', (input || {}).actor, { tags });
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
  throw new ValidationError('Bean is crystallized and locked');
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

function escapeLike(term) {
  return term.replace(/[\\%_]/g, (c) => `\\${c}`);
}

// Keyword search over title, nucleus and tags. Every word must match.
// crystallizedOnly gives the grounded view a later Boolean chat can draw on.
async function search(db, opts) {
  const { q, crystallizedOnly = false, limit = 20 } = opts || {};
  if (typeof q !== 'string' || !q.trim()) throw new ValidationError('q is required');
  if (q.length > 200) throw new ValidationError('q is limited to 200 characters');
  const words = [...new Set(q.toLowerCase().split(/\s+/).filter(Boolean))].slice(0, 8);
  const n = Math.min(Math.max(parseInt(limit, 10) || 20, 1), 50);
  const params = [];
  const clauses = words.map((w) => {
    params.push(`%${escapeLike(w)}%`);
    const p = `$${params.length}`;
    return `(title ILIKE ${p} OR nucleus ILIKE ${p}
             OR EXISTS (SELECT 1 FROM jsonb_array_elements_text(shell -> 'tags') t WHERE t ILIKE ${p}))`;
  });
  if (crystallizedOnly) clauses.push(`state = 'crystallized'`);
  params.push(n);
  const { rows } = await db.query(
    `SELECT * FROM trail_scribe.bean
      WHERE ${clauses.join(' AND ')}
      ORDER BY (state = 'crystallized') DESC, created_at DESC
      LIMIT $${params.length}`,
    params,
  );
  return rows.map(rowToBean);
}

module.exports = {
  TYPES,
  LAYERS,
  RELATIONSHIPS,
  ValidationError,
  captureUtterance,
  getBean,
  listTrail,
  crystallize,
  retag,
  connect,
  search,
};
