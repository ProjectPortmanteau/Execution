-- Trail Scribe: first slice schema
-- Bean model from the Feb Groove-Graph integration kit, adapted to raw SQL.
-- Nucleus = nucleus (verbatim text, never edited)
-- Shell   = shell (tags, status; editable while fluid)
-- Corona  = bean_edge rows (typed, weighted connections)
-- Echo    = echo (append-only provenance log)
-- A crystallized Bean is a ruling: locked for good.
-- Nothing in this schema can be deleted.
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

CREATE TABLE IF NOT EXISTS trail_scribe.bean_edge (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source_bean_id    uuid NOT NULL REFERENCES trail_scribe.bean(id),
  target_bean_id    uuid NOT NULL REFERENCES trail_scribe.bean(id),
  relationship_type text NOT NULL CHECK (relationship_type IN (
    'solves','contradicts','evolves_into','parent_of','inspired_by',
    'blocks','validates','references','implements','crystallizes')),
  weight            real NOT NULL DEFAULT 1.0 CHECK (weight > 0 AND weight <= 1),
  created_at        timestamptz NOT NULL DEFAULT now(),
  CHECK (source_bean_id <> target_bean_id),
  UNIQUE (source_bean_id, target_bean_id, relationship_type)
);

CREATE INDEX IF NOT EXISTS bean_edge_target_idx ON trail_scribe.bean_edge (target_bean_id);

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
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS bean_guard_insert ON trail_scribe.bean;
CREATE TRIGGER bean_guard_insert BEFORE INSERT ON trail_scribe.bean
  FOR EACH ROW EXECUTE FUNCTION trail_scribe.guard_bean_insert();
