# Project Portmanteau - Execution

**The public build record of Project Portmanteau and Trail Scribe.**

`knowledge-graph` · `provenance` · `open-weight` · `local-first` · `spirit-marketplace` · `semantic-git` · `opvs-47`

Built by [Robert Miller](https://github.com/ProjectPortmanteau) · iLL Port Studios

This repo is built in public. History is part of the work: older files are archived or annotated, not deleted, and every snapshot says where the current version lives.

-----

## Names

- **Trail Scribe** is the product: an ERP for storytelling. It captures the author's rulings, checks them against canon, keeps every project document in sync, and records each decision.
- **The Author's Trail** (the Trail for short) is the record Trail Scribe keeps. It is the trail the author leaves, not a trail of rules laid down by others. "Don't follow the trail, leave one." The scribe writes it down; the author rules. Nothing becomes canon until the author approves it.
- **Utterance** is one example of how the Trail works: one verbatim statement of the author, kept as said, before it becomes a ruling.
- **iLL Port Studios** is the maker.
- **OPVS 47** names the framework and the body of work. OPVS stands for Omniversal Project Vision System. Bare "OPVS" is the earlier form, and older files in this repo still use it.

-----

## What This Is

A recursive five-layer ecosystem. Each layer feeds the next, and the last feeds the first:

1. **The Codex** - the philosophical framework.
2. **PFE / Follow Pull** - the methodology: intrinsic motivation as the primary navigational signal.
3. **The platform** - Trail Scribe and the Bean graph.
4. **The Portmanteau duology** - the fiction.
5. **Behind the Curtain** - the public record of how it is made. It is also infrastructure: the record trains and calibrates Boolean.

Then back to the Codex.

-----

## The Bean

The atomic unit of meaning. Foundational ontology: *The thing is. The behavior does. The connections mean.* Four layers, one verb each:

|Layer      |Verb   |Function                                                                                                     |
|-----------|-------|-------------------------------------------------------------------------------------------------------------|
|**Nucleus**|is     |The thing itself: text, URL, hash                                                                            |
|**Corona** |means  |Typed connections to other Beans; meaning lives in the connections                                           |
|**Echo**   |did    |Provenance: who or what produced it, when, from what source, including the model checkpoint for AI-produced content|
|**Shell**  |locates|Where it sits: salience, token cost, and Trail aggregates such as visit frequency and connection density      |

Tags live in Shell as retrieval shortcuts. They are never the sole source of what a model says about a Bean. There is no fifth layer.

-----

## Where Things Stand (2027-01-01)

|Component                           |Status            |Notes                                                                                          |
|------------------------------------|------------------|-----------------------------------------------------------------------------------------------|
|Village Phase 2 with GitHub OAuth   |Shipped (Groove-Shift)|Groove-Shift is the main app and lives in a separate repository. It is not publicly accessible at the moment|
|Sandbox onboarding ritual           |Shipped (Groove-Shift)|The front door for new Village members                                                     |
|Trail recording every decision      |Shipped (Groove-Shift)|                                                                                           |
|PEP Talk                            |Shipped (Groove-Shift), partial|Scaffold in place in Groove-Shift; its LLM layer is Open PR #54                   |
|Bean registry and Ark-to-Soil sync  |In this repo      |Express, raw SQL via `pg`, PostgreSQL on Neon                                                  |
|Semantic commit parser              |In this repo      |Five tags: SPARK, BLOCKER, SOLUTION, LORE, PODIUM                                              |
|Principled Playground               |In this repo      |February 2026 prototype; see the results below, including the ones that did not hold          |
|Dashboard (`public/dashboard.html`) |In this repo      |Loads `public/App.tsx` with no build step and does not run                                     |
|Claude chat export ingestion        |Open PR #50       |`corpus_raw` and `corpus_candidate` tables plus a review page                                  |
|Boolean agent core                  |Open PR #51       |On Qwen3.5-4B (Apache 2.0)                                                                     |
|Layer 2 roadmap draft and status sync|Open PR #52      |Archives the February roadmap, adds the current draft and its changelog                       |
|Trail Scribe first slice            |Open PR #57       |Sign-in page at `/trail`: capture Utterances word for word, rulings, search; nothing on the Trail can be deleted|
|PEP Talk LLM layer                  |Open PR #54       |Turns a PEP Talk candidate into a question for debate; no model provider chosen yet          |
|Bean candidates from Portmanteau notes|Open PR #59     |Candidates for review only; nothing added to `beans/`                                          |
|Terminology and prior art           |Open PR #53       |Every coined term mapped to its nearest prior art, with open decisions for the author         |
|`viberank` CLI                      |Open PR #43       |Based on a pre-rewrite commit                                                                  |
|Self-managed VPS hosting            |Planned           |Moving off Neon and Replit                                                                     |
|Trail Scribe on illportstudios.com  |Planned           |                                                                                               |
|Device-local knowledge graph        |Planned           |Each person's graph in device-local SQLite; the shared Village graph and crystallization stay on Postgres|
|Polygon minting                     |Planned           |Schema fields exist; no contracts deployed; current status not confirmed                       |

Scale: one person. Four shipped apps: Groove-Shift (the main app), Groove-Chatbot, Groove-Graph, and Dual-Agent-Synthesis. Groove-Shift is not publicly accessible at the moment.

-----

## Spirits

A Spirit is an AI identity built for one artist.

**Current direction:** a Spirit is a fine-tuned open-weight model (a LoRA adapter on a license-clean base, such as Apache 2.0) plus the artist's Knowledge Graph plus the Trail. The graph and the Trail are part of the Spirit, not extras. Spirits ship as downloadable weights that run on the user's own hardware. The platform does not host or pay for inference.

- The artist has final say over which of their data trains their Spirit.
- A two-tier constitution applies: platform principles that hold for every Spirit, and artistic principles unique to each artist.
- **Boolean** is the first Spirit. It talks only about the project, cites its reasons from the corpus and the Trail, and is trained toward two objectives: do not fabricate, do not acquiesce.

**February 2026 approach, now superseded: BYOK.** A system prompt (Soul Code) plus Bean context was sent to the user's own LLM API key. The [Spirit Calibration Blueprint V1.1](spirit-calibration/SPIRIT_CALIBRATION_GENESIS_BLUEPRINT_V1.md) records that approach as a snapshot.

-----

## Results, Including the Ones That Did Not Hold

- **February 2026 TRI-BRAIN benchmark.** Boolean, Roux, and Seer ran on Anthropic, Groq, and OpenRouter. Parallel and sequential runs converged on the same synthesis thesis. See [`playground/output/PARALLEL_VS_SEQUENTIAL_REPORT.md`](playground/output/PARALLEL_VS_SEQUENTIAL_REPORT.md).
- **Later: the Kaggle 5-Day AI Agents Intensive capstone.** It ran the Principled Playground with Gemini via ADK as a fourth provider.
  - The tension metric produced a null result: a SCRAMBLED control outscored the calibrated condition. The metric measured disagreement-flavored language, not principled friction.
  - The Loom averaged its inputs instead of synthesizing them, with near-zero novelty lift.
  - The capstone established that tension is multiplicative: Engagement × Opposition × Salience × Persistence, so any zero factor collapses it.
  - The write-up (`PRINCIPLED_TENSION_PAPER.md`) is not in this repo yet.

So this repo makes no claim that convergence or portability is proven. Older files that say so are February snapshots.

-----

## Architecture in This Repo

```mermaid
flowchart LR
    subgraph ARK ["The Ark (GitHub)"]
        GC[Semantic commits] --> WH[Webhook]
        BF[beans/ files] --> SY[Ark-to-Soil sync]
    end

    subgraph SOIL ["The Soil (PostgreSQL)"]
        BG[Bean graph]
        BS[Bean strings]
    end

    subgraph INV ["The Invisible Ledger (planned)"]
        NFT[Crystallized Beans]
    end

    WH --> BG
    SY --> BG
    BG -.->|"[PODIUM], planned"| NFT
```

### Semantic Commit Tags

`utils/parser.js` recognizes five tags. A tagged commit that reaches the webhook becomes a Bean.

|Tag         |Type        |Purpose                                |
|------------|------------|---------------------------------------|
|`[SPARK]`   |Spark       |New idea                               |
|`[BLOCKER]` |Blocker     |Problem or obstacle                    |
|`[SOLUTION]`|Solution    |Fix                                    |
|`[LORE]`    |Lore        |Context, worldbuilding                 |
|`[PODIUM]`  |Crystallized|Settled truth, marked for minting      |

-----

## Repository Structure

```
Execution/
├── beans/                      # Public Bean record, layers 0-6 (counts in BEANS_MASTER_LEDGER.md)
│   ├── 00_Philosophy.md        # Layer 0: Soul Code (locked without the author's approval)
│   ├── 01_Layer_1_Visionary_Blueprint.md
│   ├── 02_Layer_2_Narrative_Roadmap.md    # February roadmap (PR #52 archives it and adds the current draft)
│   ├── 03_Layer_3_Execution.md
│   ├── 04_Layer_4_Lore.md
│   ├── 05_Layer_5_Process.md
│   ├── 06_Layer_6_Ark_Consolidated.md     # The Ark: index of the public Bean record
│   └── _sources.json           # Registry and provenance mapping (not a Bean)
├── docs/                       # Extended documentation
│   ├── GENESIS_ENGINE_README.md           # Backend technical docs
│   └── narrative/DREAM_DUMP_2026-12.md    # Raw story material, draft, not canon
├── playground/                 # Principled Playground prototype (February 2026)
├── roadmap/                    # Product roadmap
├── spirit-calibration/         # Spirit Calibration Blueprint V1.1 (February snapshot)
├── db/                         # Database schema (raw SQL)
├── services/                   # GitHub sync, Ark-to-Soil
├── utils/                      # Semantic parser, webhook security
├── public/                     # Landing page and dashboard
├── 03_OPVS_PLATFORM/           # January 2026 platform notes (snapshot)
├── .github/                    # CI workflow, Copilot instructions
├── AGENTS.md                   # Rules for coding agents working in this repo
├── BEANS_MASTER_LEDGER.md      # Bean registry index
├── START_HERE.md               # Non-developer entry point
├── CONTRIBUTING.md             # Contribution guidelines
├── CHANGELOG.md                # Version history
├── SECURITY.md                 # Security policy
└── README.md                   # You are here
```

Narrative canon is held by the author outside this repo. Files here are a draft record, and archived files are history, never canon.

-----

## Governing Principles

Seven axioms that cascade into every architectural, economic, and narrative decision:

1. **Meaning is not a thing but a connection**
2. **Broken systems, not broken people**
3. **Good-in leads to good-out**
4. **The Journey > The Finality** (Process is Product)
5. **Door Number 3** (Reject binary traps)
6. **We never leave anyone behind** (Positive-sum economics)
7. **Be yourself, please** (No authenticity suppression)

-----

## Tech Stack

- **Runtime:** Node.js (CommonJS) with Express
- **Database:** PostgreSQL on Neon, raw SQL via the `pg` driver (no ORM)
- **Parsing:** gray-matter for Bean frontmatter
- **CI:** GitHub Actions (Neon branch-per-PR)
- **Version control:** GitHub with semantic commit webhooks
- **Planned:** self-managed VPS hosting; device-local SQLite for each person's graph

-----

## Background

Built by a solo architect: disabled veteran, primary caregiver, constrained budget. Four interconnected applications. The cross-domain coherence (philosophy, platform, narrative, economics, AI) is a property of single vision, not replicable by committee.

The methodologies (RMM Human-AI Collaboration, PFE Project Fun Execution, Bizarre Logic Axiom Framework) were practiced before they were formalized. The documentation follows the work, not the other way around.

-----

## License

Copyright iLL Port Studios. The code in this repository is licensed under the GNU Affero General Public License v3.0 (AGPL-3.0-only); see [LICENSE](LICENSE). Individual directories may note their own licensing.

-----

## Links

- **Organization:** [ProjectPortmanteau](https://github.com/ProjectPortmanteau)
- **Start Here (non-developer entry point):** [START_HERE.md](START_HERE.md)
- **Agent rules:** [AGENTS.md](AGENTS.md)
- **Spirit Blueprint (February snapshot):** [spirit-calibration/SPIRIT_CALIBRATION_GENESIS_BLUEPRINT_V1.md](spirit-calibration/SPIRIT_CALIBRATION_GENESIS_BLUEPRINT_V1.md)
- **Genesis Engine (Backend):** [docs/GENESIS_ENGINE_README.md](docs/GENESIS_ENGINE_README.md)
- **Roadmap - Principled Playground:** [roadmap/PRINCIPLED_PLAYGROUND_CONCEPT.md](roadmap/PRINCIPLED_PLAYGROUND_CONCEPT.md)
- **Beans Master Ledger:** [BEANS_MASTER_LEDGER.md](BEANS_MASTER_LEDGER.md)
- **Security Policy:** [SECURITY.md](SECURITY.md)
- **First crystallized commit:** [`f62c6568`](https://github.com/ProjectPortmanteau/Execution/commit/f62c6568) - `[PODIUM] The Krystallum Breathes`
