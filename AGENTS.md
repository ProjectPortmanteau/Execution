# AGENTS.md

Rules for any coding agent working in ProjectPortmanteau/Execution (Claude Code, Copilot, Codex, or others). `.github/copilot-instructions.md` adds Bean formatting and contribution detail; where the two differ, this file is newer.

Last updated: 2026-12-30.

## What this repo is, and is not

- **Is:** the public build record of Project Portmanteau and Trail Scribe. It holds the Bean registry (`beans/`), the Ark-to-Soil sync, the semantic commit parser, the February 2026 Principled Playground, and the docs.
- **Is not:** Groove-Shift. Groove-Shift is the main app and lives in a separate repository. Its auth, Village, Sandbox, Trail, and PEP Talk candidate detector are not here. Open PR #54 adds only PEP Talk's LLM layer to this repo, and open PR #57 adds a separate Trail Scribe module. Do not describe Groove-Shift's security internals in this repo.

## Stack

- Node.js (CommonJS) with Express. Entry point `index.js`.
- PostgreSQL on Neon through raw SQL with the `pg` driver. Schema in `db/schema.sql`. No ORM, no TypeScript build, no bundler.
- `gray-matter` parses Bean frontmatter. `utils/parser.js` recognizes five commit tags: SPARK, BLOCKER, SOLUTION, LORE, PODIUM.
- `public/dashboard.html` loads `public/App.tsx` with no build step and does not run.
- Scripts: `npm start`, `npm run dev`, `npm run seed`.

Planned, not done: hosting moves off Neon and Replit to a self-managed VPS. Each person's knowledge graph moves to device-local SQLite; the shared Village graph and crystallization stay on Postgres. Do not write code or docs that assume either has happened.

## Names

- **Trail Scribe:** the product, an ERP for storytelling.
- **The Author's Trail** (the Trail): the record Trail Scribe keeps. The scribe writes it down; the author rules.
- **iLL Port Studios:** the maker.
- **OPVS 47:** the framework and body of work. Bare "OPVS" is the earlier form. Do not lead the product name with OPVS.
- **Utterance:** one verbatim statement of the author before it becomes a ruling. It is the only feature name to use publicly.

## Terms

- **MDS** means Moral Defense System (author's ruling, Dec 2026). The February Blueprint's "Meaning Drift Safeguard" is not the canon name.
- **Boolean** is always spelled Boolean.

## The Bean

Four layers, one verb each: Nucleus **is**, Corona **means**, Echo **did**, Shell **locates**. There is no fifth layer. Tags live in Shell as retrieval shortcuts and are never the sole source of what a model says about a Bean. Echo records the model checkpoint for anything an AI produced.

## Rules

### Honesty
- Verify every claim against code or files in this repo before writing it. If you cannot verify it, leave it out and say so in the PR description.
- Never label anything Live, Proven, Online, or Complete unless code here shows it working.
- Report results that did not hold. The Playground's tension metric produced a null result; do not restate February's convergence or portability claims as current.

### Canon and provenance
- Narrative canon is held by the author outside this repo. The in-repo roadmap is a draft. Archived files are history and never canon.
- Nothing becomes canon until the author approves it. Do not turn an AI proposal into a ruling.
- Archive or annotate instead of deleting. Never overwrite a record without leaving a pointer to where the old version lives.
- `beans/00_Philosophy.md` (Layer 0) is locked without the author's approval.
- Keep `beans/_sources.json` and `BEANS_MASTER_LEDGER.md` in sync with any Bean change.

### Training data for Boolean
- Only the author's own words may train Boolean. AI-written text, even text the author approved, is runtime context only.
- Personal material is excluded from both training and runtime.
- The artist has final say over which of their data trains their Spirit.

### Security
- Never commit keys, tokens, passwords, or connection strings. This repo is public.
- Security fixes are code changes and belong in their own PR, separate from docs.

### Commits and PRs
- A commit whose message starts with `[SPARK]`, `[BLOCKER]`, `[SOLUTION]`, `[LORE]`, or `[PODIUM]` becomes a Bean when it reaches the webhook. Use a tag only when you mean to create one.
- Several PRs are open at once (see the README status table). Check which files they touch before editing the same ones, and name any overlap in your PR description.
- Do not edit `package.json` without checking the open PRs; several of them change its scripts block.

### Writing
- Plain, direct prose. No em-dashes. No trademark symbols.
- No line counts, commit counts, or build dates in new public material (README, docs, agent prompts).
- Personal or family details stay out of this repo. Narrative production notes and raw story material stay out too, unless the author approves a file: `docs/narrative/DREAM_DUMP_2026-12.md` was approved on 2026-12-31 and is a draft, not canon.

## Decisions that belong to the author

Do not decide these, and do not write docs that present them as decided:

- How the Roux Condition behaves on the device schema: platform invariant or crystallization gate.
- Boolean's base model (PR #51 proposes Qwen3.5-4B, Apache 2.0).
- Whether "calibration, not fine-tuning" survives as a phrase.
- The open terminology decisions listed in PR #53.
- Any change to Layer 0, and any narrative canon question.
- The code license. `LICENSE` is AGPL-3.0-only; do not change it.
