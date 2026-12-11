-- Trail Scribe: first slice schema
-- Bean model from the Feb Groove-Graph integration kit, adapted to raw SQL.
-- Nucleus = nucleus (verbatim text, never edited)
-- Shell   = shell (tags, status; editable while fluid)
-- Corona  = bean_edge rows (typed, weighted connections)
-- Echo    = echo (append-only provenance log)
-- A crystallized Bean is a ruling: locked for good.
-- Nothing on the trail can be deleted (sessions can; they are not the trail).
-- Safe to run more than once.

CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE SCHEMA IF NOT EXISTS trail_scribe;

CREATE TABLE IF NOT EXISTS trail_scribe.bean (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  type            text NOT NULL DEFAULT 'Spark'
                  CHECK (type IN ('Spark','Blocker','Solution','Lore','Code','Task')),
  layer           text NOT NULL DEFAULT 'L1_Vision'
                  CHECK (layer IN ('L1_Vision','L2_Roadmap','L3_Execution','L4_World','L5_Chronicle')),
  origin          text NOT NULL DEFAULT 'utterance'
                  CHECK (origin IN ('utterance','manual','git')),
  title           text NOT NULL CHECK (length(btrim(title)) > 0),
  nucleus         text NOT NULL CHECK (length(nucleus) > 0),
  shell           jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(shell) = 'object'),
  echo            jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(echo) = 'array'),
  state           text NOT NULL DEFAULT 'fluid' CHECK (state IN ('fluid','crystallized')),
  crystallized_at timestamptz,
  git_hash        text,
  git_url         text,
  created_at      timestamptz NOT NULL DEFAULT now(),
  CHECK ((state = 'crystallized') = (crystallized_at IS NOT NULL))
);

CREATE INDEX IF NOT EXISTS bean_created_at_idx ON trail_scribe.bean (created_at DESC);
CREATE INDEX IF NOT EXISTS bean_crystallized_idx ON trail_scribe.bean (crystallized_at) WHERE state = 'crystallized';
CREATE INDEX IF NOT EXISTS bean_tags_idx ON trail_scribe.bean USING gin ((shell -> 'tags'));
-- One Bean per commit: a redelivered webhook cannot make a duplicate.
CREATE UNIQUE INDEX IF NOT EXISTS bean_git_hash_uq ON trail_scribe.bean (git_hash) WHERE git_hash IS NOT NULL;

CREATE TABLE IF NOT EXISTS trail_scribe.bean_edge (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source_bean_id    uuid NOT NULL REFERENCES trail_scribe.bean(id) ON DELETE RESTRICT,
  target_bean_id    uuid NOT NULL REFERENCES trail_scribe.bean(id) ON DELETE RESTRICT,
  -- supersedes: source replaces target. The old Bean stays on the trail.
  -- contradicts: source challenges target. Rulings stay open to challenge.
  relationship_type text NOT NULL CHECK (relationship_type IN (
    'solves','contradicts','evolves_into','parent_of','inspired_by',
    'blocks','validates','references','implements','crystallizes','supersedes')),
  weight            real NOT NULL DEFAULT 1.0 CHECK (weight > 0 AND weight <= 1),
  created_at        timestamptz NOT NULL DEFAULT now(),
  CHECK (source_bean_id <> target_bean_id),
  UNIQUE (source_bean_id, target_bean_id, relationship_type)
);

-- Keep the relationship list current on databases made by an earlier slice.
ALTER TABLE trail_scribe.bean_edge DROP CONSTRAINT IF EXISTS bean_edge_relationship_type_check;
ALTER TABLE trail_scribe.bean_edge ADD CONSTRAINT bean_edge_relationship_type_check
  CHECK (relationship_type IN (
    'solves','contradicts','evolves_into','parent_of','inspired_by',
    'blocks','validates','references','implements','crystallizes','supersedes'));

CREATE INDEX IF NOT EXISTS bean_edge_target_idx ON trail_scribe.bean_edge (target_bean_id);
CREATE INDEX IF NOT EXISTS bean_edge_source_idx ON trail_scribe.bean_edge (source_bean_id);

-- GitHub webhook deliveries seen. A repeated X-GitHub-Delivery id is a no-op.
CREATE TABLE IF NOT EXISTS trail_scribe.webhook_delivery (
  delivery_id  text PRIMARY KEY CHECK (length(delivery_id) BETWEEN 1 AND 100),
  event        text NOT NULL,
  received_at  timestamptz NOT NULL DEFAULT now()
);

-- The author account. Passwords are stored only as argon2id PHC strings.
CREATE TABLE IF NOT EXISTS trail_scribe.author (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  username       text NOT NULL UNIQUE CHECK (username ~ '^[a-z0-9_.-]{3,40}$'),
  password_hash  text NOT NULL CHECK (password_hash LIKE '$argon2id$%'),
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now()
);

-- Sign-in sessions. Only a sha256 of the token is stored.
CREATE TABLE IF NOT EXISTS trail_scribe.author_session (
  token_hash  text PRIMARY KEY CHECK (token_hash ~ '^[0-9a-f]{64}$'),
  author_id   uuid NOT NULL REFERENCES trail_scribe.author(id) ON DELETE CASCADE,
  created_at  timestamptz NOT NULL DEFAULT now(),
  expires_at  timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS author_session_author_idx ON trail_scribe.author_session (author_id);

-- Nothing is ever deleted: the trail is the record.
CREATE OR REPLACE FUNCTION trail_scribe.forbid_delete() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'trail_scribe: % rows cannot be deleted', TG_TABLE_NAME
    USING ERRCODE = 'restrict_violation';
END;
$$;

DROP TRIGGER IF EXISTS bean_no_delete ON trail_scribe.bean;
CREATE TRIGGER bean_no_delete BEFORE DELETE ON trail_scribe.bean
  FOR EACH ROW EXECUTE FUNCTION trail_scribe.forbid_delete();

DROP TRIGGER IF EXISTS bean_edge_no_delete ON trail_scribe.bean_edge;
CREATE TRIGGER bean_edge_no_delete BEFORE DELETE ON trail_scribe.bean_edge
  FOR EACH ROW EXECUTE FUNCTION trail_scribe.forbid_delete();

DROP TRIGGER IF EXISTS bean_no_truncate ON trail_scribe.bean;
CREATE TRIGGER bean_no_truncate BEFORE TRUNCATE ON trail_scribe.bean
  FOR EACH STATEMENT EXECUTE FUNCTION trail_scribe.forbid_delete();

DROP TRIGGER IF EXISTS bean_edge_no_truncate ON trail_scribe.bean_edge;
CREATE TRIGGER bean_edge_no_truncate BEFORE TRUNCATE ON trail_scribe.bean_edge
  FOR EACH STATEMENT EXECUTE FUNCTION trail_scribe.forbid_delete();

DROP TRIGGER IF EXISTS webhook_delivery_no_delete ON trail_scribe.webhook_delivery;
CREATE TRIGGER webhook_delivery_no_delete BEFORE DELETE ON trail_scribe.webhook_delivery
  FOR EACH ROW EXECUTE FUNCTION trail_scribe.forbid_delete();

DROP TRIGGER IF EXISTS webhook_delivery_no_truncate ON trail_scribe.webhook_delivery;
CREATE TRIGGER webhook_delivery_no_truncate BEFORE TRUNCATE ON trail_scribe.webhook_delivery
  FOR EACH STATEMENT EXECUTE FUNCTION trail_scribe.forbid_delete();

-- Timestamps on the trail are the server's clock, never the caller's.
CREATE OR REPLACE FUNCTION trail_scribe.stamp_created_at() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  NEW.created_at := now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS bean_edge_stamp ON trail_scribe.bean_edge;
CREATE TRIGGER bean_edge_stamp BEFORE INSERT ON trail_scribe.bean_edge
  FOR EACH ROW EXECUTE FUNCTION trail_scribe.stamp_created_at();

-- Edges are permanent too: no edits after creation.
CREATE OR REPLACE FUNCTION trail_scribe.forbid_edge_update() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'trail_scribe: connections cannot be edited'
    USING ERRCODE = 'restrict_violation';
END;
$$;

DROP TRIGGER IF EXISTS bean_edge_no_update ON trail_scribe.bean_edge;
CREATE TRIGGER bean_edge_no_update BEFORE UPDATE ON trail_scribe.bean_edge
  FOR EACH ROW EXECUTE FUNCTION trail_scribe.forbid_edge_update();

-- Update guard:
--   nucleus, origin, created_at, git provenance never change
--   echo only grows (old entries kept as they were)
--   a crystallized Bean never changes again
--   crystallizing is one-way and stamps crystallized_at
CREATE OR REPLACE FUNCTION trail_scribe.guard_bean_update() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  i int;
BEGIN
  IF OLD.state = 'crystallized' THEN
    RAISE EXCEPTION 'trail_scribe: Bean % is crystallized and locked', OLD.id
      USING ERRCODE = 'restrict_violation';
  END IF;

  IF NEW.id <> OLD.id
     OR NEW.nucleus <> OLD.nucleus
     OR NEW.origin <> OLD.origin
     OR NEW.created_at <> OLD.created_at
     OR NEW.git_hash IS DISTINCT FROM OLD.git_hash
     OR NEW.git_url IS DISTINCT FROM OLD.git_url THEN
    RAISE EXCEPTION 'trail_scribe: verbatim and provenance fields cannot change'
      USING ERRCODE = 'restrict_violation';
  END IF;

  IF jsonb_array_length(NEW.echo) < jsonb_array_length(OLD.echo) THEN
    RAISE EXCEPTION 'trail_scribe: echo is append-only'
      USING ERRCODE = 'restrict_violation';
  END IF;
  FOR i IN 0 .. jsonb_array_length(OLD.echo) - 1 LOOP
    IF NEW.echo -> i IS DISTINCT FROM OLD.echo -> i THEN
      RAISE EXCEPTION 'trail_scribe: echo is append-only'
        USING ERRCODE = 'restrict_violation';
    END IF;
  END LOOP;

  IF NEW.state = 'crystallized' THEN
    -- 90-day rule: a Bean crystallizes only after downstream use has lasted
    -- 90 days, read here as a link from another Bean (references, implements,
    -- validates, inspired_by) that is at least 90 days old. Only the author's
    -- ruling calls this; no commit message or tag can.
    -- The Roux Condition is not enforced yet: its rule waits on the author's
    -- ruling (platform invariant or crystallization gate).
    IF NOT EXISTS (
      SELECT 1 FROM trail_scribe.bean_edge e
       WHERE e.target_bean_id = OLD.id
         AND e.relationship_type IN ('references','implements','validates','inspired_by')
         AND e.created_at <= now() - interval '90 days'
    ) THEN
      RAISE EXCEPTION 'trail_scribe: Bean % has not had 90 days of downstream use', OLD.id
        USING ERRCODE = 'restrict_violation';
    END IF;
    NEW.crystallized_at := now();
  ELSE
    NEW.crystallized_at := NULL;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS bean_guard_update ON trail_scribe.bean;
CREATE TRIGGER bean_guard_update BEFORE UPDATE ON trail_scribe.bean
  FOR EACH ROW EXECUTE FUNCTION trail_scribe.guard_bean_update();

-- New Beans start fluid. Crystallizing is a separate, deliberate step.
CREATE OR REPLACE FUNCTION trail_scribe.guard_bean_insert() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.state <> 'fluid' OR NEW.crystallized_at IS NOT NULL THEN
    RAISE EXCEPTION 'trail_scribe: new Beans start fluid'
      USING ERRCODE = 'check_violation';
  END IF;
  NEW.created_at := now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS bean_guard_insert ON trail_scribe.bean;
CREATE TRIGGER bean_guard_insert BEFORE INSERT ON trail_scribe.bean
  FOR EACH ROW EXECUTE FUNCTION trail_scribe.guard_bean_insert();
