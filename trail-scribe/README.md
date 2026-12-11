# Trail Scribe

First slice. Captures the author's words verbatim as Beans, records commits from GitHub as Beans, lets the author crystallize a Bean into a ruling, keeps every ruling open to challenge, connects Beans, and searches them. Everything is kept: nothing on the trail can be deleted.

Bean model follows the Feb Groove-Graph integration kit, rewritten for this repo's stack (Express, CommonJS, raw SQL via pg). No ORM, no build step, no new dependencies. The kit's bugs are fixed rather than copied (see "Fixed from the Feb kit").

## The Bean

| Layer | Column | Rule |
|---|---|---|
| Nucleus | `nucleus` | Verbatim text. Stored exactly as given. Never changes. |
| Shell | `shell` | Tags and status. Editable while fluid. |
| Corona | `bean_edge` rows | Typed, weighted connections. Permanent once made. |
| Echo | `echo` | Provenance log. Append-only. |

States: `fluid` (new Beans) and `crystallized` (a ruling). Crystallizing is one way. A crystallized Bean never changes again, but it can still be challenged or superseded by a new Bean.

These rules live in the database (triggers in `db/schema.sql`), not only in the API, so a direct SQL session can't break them either. Trail timestamps come from the database clock; an insert cannot backdate a Bean or a connection.

## Crystallization

- Only the author's own call (`POST /beans/:id/crystallize`, signed in) crystallizes a Bean. No commit message or tag can. A `[PODIUM]` commit lands fluid like any other.
- 90-day rule: a Bean can be crystallized once another Bean has linked to it with `references`, `implements`, `validates` or `inspired_by` for at least 90 days. That reading of "90 days of sustained downstream use" is a first pass, easy to change in one place (`DOWNSTREAM_USE` in `lib/store.js` and the trigger in `db/schema.sql`). A challenge (`contradicts`) does not count as use.
- The Roux Condition is not enforced yet. Its rule waits on the author's ruling (platform invariant or crystallization gate).

## Challenge and supersede

- `POST /beans/:id/challenge` saves a new Utterance that `contradicts` the Bean. Works on rulings. The ruling shows its open challenges.
- `POST /beans/:id/supersede` saves a new Utterance that `supersedes` the Bean. The old Bean stays on the trail, marked as replaced. This replaces the kit's cascade deletes.

## Search

Whole words only: "ark" does not match "dark", "tick" does not match "ticket". Every word must match the title, the text or a tag. Beans one connection away from a match come back after the matches, each with the link that brought it in. Rulings rank first; replaced Beans rank last.

## Grounding text, no model

`GET /context?q=` returns the matching rulings as text for a model to answer from, citing each by id, plus guidance: explain rulings, cite them, and engage with a challenge instead of shutting it down. Trail Scribe calls no model, hosted or otherwise. A later local model (an open model on the author's own hardware) reads this text. A test fails if any hosted model provider or outbound request shows up in this folder.

## Setup

Needs Node 24.7 or newer: passwords use Node's built-in argon2id (`crypto.argon2`), so there is nothing extra to install.

```bash
DATABASE_URL=<postgres url> node trail-scribe/scripts/migrate.js
DATABASE_URL=<postgres url> node trail-scribe/scripts/create-author.js <username>
```

`migrate.js` is safe to run more than once. It creates the `trail_scribe` schema beside the existing tables and touches nothing else. `create-author.js` asks for the password twice without showing it (12+ characters); add `--reset` to set a new password, which also signs out every session.

Env for the server (`node index.js`):

| Var | Purpose |
|---|---|
| `DATABASE_URL` | Postgres. `TRAIL_SCRIBE_DATABASE_URL` overrides it for Trail Scribe only. |
| `TRAIL_SCRIBE_GITHUB_WEBHOOK_SECRET` | GitHub webhook secret, 16+ characters. Generate with `openssl rand -hex 32`. Never commit it. Without it the webhook answers 503. |
| `TRAIL_SCRIBE_GITHUB_REPO` | Optional `owner/name`. Pushes from any other repository are recorded as seen and ignored. |

With no database, the API answers 503.

## Accounts

- Passwords are stored only as argon2id hashes (19 MiB, 2 passes, 1 lane), checked in constant time. Older hash settings are upgraded at the next sign-in.
- Sign-in returns a session token, valid 12 hours, kept in the browser tab only. The database stores only its sha256.
- Every route needs a session except sign-in and the signed GitHub webhook.
- Ten failed sign-ins from one address, or for one username, lock them out for 15 minutes. Ten failed session checks from one address do the same.

## Page

`/trail`. Sign-in form, capture box, trail list (newest first), search, a hold-3-seconds button to crystallize, and Challenge and Replace buttons on each Bean. Strict content security policy, no third-party scripts, `noindex`.

## API

All routes under `/api/trail`. Send `Authorization: Bearer <session token>` except where noted.

| Method | Path | Does |
|---|---|---|
| POST | `/session` | Sign in, no token needed. Body: `username`, `password`. Returns `token`, `expiresAt` |
| GET | `/session` | Who is signed in |
| DELETE | `/session` | Sign out |
| GET | `/meta` | Allowed types, layers, relationship types, the 90-day rule |
| POST | `/utterances` | Capture. Body: `text` (required), `title`, `type`, `layer`, `tags` |
| GET | `/beans` | Trail, newest first. Query: `limit` (max 200), `before` (timestamp), `state` |
| GET | `/beans/:id` | One Bean with its connections, challenges and replacements |
| POST | `/beans/:id/crystallize` | Make it a ruling. Body: `reason` (optional). 409 if locked or not yet eligible |
| POST | `/beans/:id/challenge` | New Utterance that challenges it. Same body as capture |
| POST | `/beans/:id/supersede` | New Utterance that replaces it. Same body as capture, plus `reason` |
| PUT | `/beans/:id/tags` | Replace tags on a fluid Bean. 409 if locked |
| POST | `/edges` | Connect. Body: `sourceId`, `targetId`, `relationshipType`, `weight` |
| GET | `/search` | Whole-word search plus linked Beans. Query: `q`, `crystallized=1` for rulings only |
| GET | `/context` | Grounding text for a local model. Query: `q`, `all=1` to include fluid Beans |
| POST | `/webhooks/github` | GitHub push webhook. No token: checked by `X-Hub-Signature-256` |

The echo's `actor` is the signed-in author, never a value sent in the request.

## GitHub webhook

- Point a repository webhook at `/api/trail/webhooks/github`, content type `application/json`, with the secret above.
- The signature is checked over the raw request bytes with the repo's own `utils/webhookSecurity.js`. The root `index.js` mounts a raw body parser for this path ahead of the app-wide JSON parser.
- Each `X-GitHub-Delivery` id is stored; a redelivery is a no-op. Each commit hash is unique on the trail, so the same commit never makes two Beans.
- A push makes one fluid `Code` Bean per commit: the commit message verbatim as the nucleus, hash and URL as git provenance, and the committer in the echo.

## Fixed from the Feb kit

| Kit | Here |
|---|---|
| HMAC over `JSON.stringify(req.body)` | HMAC over the raw body |
| No delivery id check, no unique hash | Delivery ids stored, unique git hash |
| `[PODIUM]` commit crystallizes | Only the author's call, after 90 days of downstream use |
| "Do not question them; explain them" | Rulings are cited and stay open to challenge |
| Substring keyword match | Whole words plus graph links |
| Cascade deletes, open delete routes | No deletes; supersede instead |
| Plain `password` column, open write routes | argon2id, a session on every route |
| Hosted OpenAI chat | No model call at all |

## Tests

```bash
TRAIL_SCRIBE_TEST_DATABASE_URL=<throwaway postgres url> node --test trail-scribe/test/*.test.js
```

The tests drop and rebuild the `trail_scribe` schema in that database, so point them at a throwaway one. They refuse to run against `DATABASE_URL`. Without the variable, or on Node older than 24.7, the database tests skip.

## Not in this slice

- Boolean chat. It comes later on a local open model; `/context` is what it will read.
- Graph view. Groove-Graph's force graph code isn't in this repo yet.
- Seed content. Canon and Decision log rows stay out of this public repo.

## Deploying behind a proxy

If the app runs behind nginx or another proxy, set Express `trust proxy` so the failed-attempt lockouts see real client addresses instead of the proxy's.
