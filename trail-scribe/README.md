# Trail Scribe

First slice. Captures the author's words verbatim as Beans, lets the author crystallize a Bean into a locked ruling, connects Beans, and searches them. Everything is kept: nothing in the trail can be deleted.

Bean model follows the Feb Groove-Graph integration kit, rewritten for this repo's stack (Express, CommonJS, raw SQL via pg). No ORM, no build step, no new dependencies.

## The Bean

| Layer | Column | Rule |
|---|---|---|
| Nucleus | `nucleus` | Verbatim text. Stored exactly as given. Never changes. |
| Shell | `shell` | Tags and status. Editable while fluid. |
| Corona | `bean_edge` rows | Typed, weighted connections. Permanent once made. |
| Echo | `echo` | Provenance log. Append-only. |

States: `fluid` (new Beans) and `crystallized` (a ruling). Crystallizing is one way. A crystallized Bean never changes again.

These rules live in the database (triggers in `db/schema.sql`), not only in the API, so a direct SQL session can't break them either.

## Setup

```bash
DATABASE_URL=<postgres url> node trail-scribe/scripts/migrate.js
```

Safe to run more than once. Creates the `trail_scribe` schema beside the existing tables and touches nothing else.

Env for the server (`node index.js`):

| Var | Purpose |
|---|---|
| `DATABASE_URL` | Postgres. `TRAIL_SCRIBE_DATABASE_URL` overrides it for Trail Scribe only. |
| `TRAIL_SCRIBE_TOKEN` | Author token, 32+ characters. Generate with `openssl rand -hex 32`. Never commit it. |

With no token set, the API answers 503 and stays locked. With no database, it answers 503.

## Page

`/trail`. Asks for the author token, keeps it in that browser tab only. Capture box, trail list (newest first), search, and a hold-3-seconds button to crystallize. Strict content security policy, no third-party scripts, `noindex`.

## API

All routes under `/api/trail`, all need `Authorization: Bearer <token>`. Ten failed attempts from one address lock that address out for 15 minutes.

| Method | Path | Does |
|---|---|---|
| GET | `/meta` | Allowed types, layers, relationship types |
| POST | `/utterances` | Capture. Body: `text` (required), `title`, `type`, `layer`, `tags` |
| GET | `/beans` | Trail, newest first. Query: `limit` (max 200), `before` (timestamp), `state` |
| GET | `/beans/:id` | One Bean with its connections |
| POST | `/beans/:id/crystallize` | Lock as a ruling. Body: `reason` (optional). 409 if already locked |
| PUT | `/beans/:id/tags` | Replace tags on a fluid Bean. 409 if locked |
| POST | `/edges` | Connect. Body: `sourceId`, `targetId`, `relationshipType`, `weight` |
| GET | `/search` | Every word must match title, text or a tag. Query: `q`, `crystallized=1` for rulings only |

`search` with `crystallized=1` is the grounded view a later Boolean chat can draw on.

## Tests

```bash
TRAIL_SCRIBE_TEST_DATABASE_URL=<throwaway postgres url> node --test trail-scribe/test/*.test.js
```

The tests drop and rebuild the `trail_scribe` schema in that database, so point them at a throwaway one. They refuse to run against `DATABASE_URL`. Without the variable they skip.

## Not in this slice

- Boolean chat. The kit's chatbot calls hosted OpenAI; Trail Scribe stays BYOK, so the chat comes later behind a provider the author picks.
- Graph view. Groove-Graph's force graph code isn't in this repo yet.
- Git-sourced Beans. `origin`, `git_hash` and `git_url` are ready; the existing webhook still writes to the older `beans` table.
- Seed content. Canon and Decision log rows stay out of this public repo.

## Deploying behind a proxy

If the app runs behind nginx or another proxy, set Express `trust proxy` so the failed-attempt lockout sees real client addresses instead of the proxy's.
