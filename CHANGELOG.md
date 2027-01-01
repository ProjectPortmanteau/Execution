# CHANGELOG

## 2026-12 Docs sync, second pass
- LICENSE switched to AGPL-3.0-only (PR #58, merged)
- README status table adds open PRs #54 (PEP Talk LLM layer), #57 (Trail Scribe first slice) and #59 (Bean candidates from Portmanteau notes), and Trail Scribe on illportstudios.com as planned
- MDS recorded as Moral Defense System; the February Blueprint keeps its old expansion with a dated note
- AGENTS.md adds the MDS and Boolean spellings and the rule against line counts, commit counts and build dates in public material
- Build-date range removed from the README header
- README, START_HERE and the settings guide note that Groove-Shift is not publicly accessible at the moment
- Landing page (`public/index.html`): the three green Live badges and the ONLINE badge now read Not publicly accessible at the moment
- Landing page status notes: February Bean and tag counts removed; provider note corrected to Anthropic, Groq and OpenRouter
- `docs/narrative/DREAM_DUMP_2026-12.md` added on the author's approval: the sorted Dream Dump with the Dec 29 and Dec 30 mini-dumps and the Trim and Boolean tone note, marked as a draft, not canon

## 2026-12 Docs sync
- README.md and START_HERE.md rewritten to the current state: product name Trail Scribe, the Author's Trail, OPVS 47, the four-verb Bean, the current Spirit direction, and a dated status table with honest labels
- February claims that did not hold removed from current docs; the Kaggle capstone null result recorded
- AGENTS.md added for all coding agents; CLAUDE.md points to it
- `.github/copilot-instructions.md`: stack corrected (raw SQL via `pg`, no ORM, no build step) and a Canon, Status, and Naming section added
- Spirit Calibration Blueprint kept as a single marked snapshot in `spirit-calibration/`; root copy replaced with a pointer; LORE-009 citation corrected to LORE-001
- `03_OPVS_PLATFORM/README.md` marked as a January 2026 snapshot
- GitHub settings guide updated to the current framing
- LICENSE switched to AGPL-3.0-only (PR #58); README, AGENTS.md and Copilot instructions updated to match

## 2026-10 Naming, architecture, and open PRs
- Product name settled on 2026-10-24: Trail Scribe, which keeps the Author's Trail. OPVS 47 names the framework and body of work (adopted 2026-10-06)
- Bean layers recorded with one verb each: Nucleus is, Corona means, Echo did, Shell locates
- Spirit direction recorded: open-weight models run on the user's own hardware, replacing February's BYOK approach
- PR #51 opened: Boolean agent core on Qwen3.5-4B (Apache 2.0)
- PR #52 opened: February Layer 2 roadmap archived, current draft and changelog added
- PR #53 opened: terminology and prior art

## 2026-08 Ingestion and hosting
- PR #50 opened: Claude chat export ingestion into `corpus_raw` and `corpus_candidate`
- Hosting direction set: move off Neon to a self-managed VPS; personal graphs to device-local SQLite (planned)

## 2026-03 Security contact
- SECURITY.md contact information updated

## 2026-02 Landing Page Redesign & Repository Streamlining
- Landing page redesigned: hero section, four-pillar layout, status table, principles grid, resource links, feedback form
- `public/index.html` updated with consistent branding and meta description
- `App.tsx` dashboard cleaned up: typed styles, syncing state, improved layout
- `CONTRIBUTING.md` rewritten: removed conversational artefacts, added validation checklist

## 2026-02 Spirit Marketplace & Repository Audit
- Spirit Calibration Genesis Blueprint V1.0 published
- Blueprint expanded to V1.1 full specification with Red Team protocol, MDS post-mortem, and creator template
- BYOK architecture documented
- Repository README rewritten for public visibility
- Copilot agent instructions established
- LICENSE, SECURITY.md added
- Documentation reorganized: docs/ directory created for extended technical docs
- GitHub Settings Guide updated with expanded topics, release instructions, and SEO guidance
- Repository structure audit and discoverability improvements

## 2026-01 Phase Transition
- Genesis Engine activated
- First PODIUM crystallized: "The Krystallum Breathes" (f62c6568)

## 2025 Infrastructure
- Genesis Engine backend (Node.js/Express)
- GitHub webhook pipeline for semantic commits
- NeonAuth integration for GitHub OAuth
- GitHub Actions workflow (Neon branch-per-PR)
- Beans Master Ledger and provenance system (_sources.json)

## 2024 Foundation Building
- Six-layer Bean architecture formalized
- 85 Beans documented across Layers 0-6
- OPVS platform schema designed (PostgreSQL)

## 2023 Project Inception
- Initial repository created
- Core philosophy (Layer 0) established
- Bean knowledge system designed