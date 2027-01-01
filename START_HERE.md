# Start Here - You Don't Need to Be a Developer

If you found this repository and something pulled you in, this document is for you.

You don't need to understand the code to understand what's being built here. The code is the *proof*. This document is the *map*.

---

## What Problem Are We Solving?

Imagine you've been building a creative universe for years. Thousands of characters, rules, timelines, decisions, plot threads. Everything connects to everything else.

At some point, the complexity becomes the enemy. You can't remember what you decided three years ago. You can't trace why a character behaves the way they do. You can't tell if a new scene breaks something established five chapters back.

We call this **Lore Entropy**: the point where any sufficiently complex creative or knowledge ecosystem collapses under its own weight.

Marvel hits it. George R.R. Martin hit it. Every solo builder, researcher, or founder managing thousands of interconnected ideas eventually hits it.

The root cause: we store knowledge in flat files and manage it with linear tools. When everything connects to everything else, linear breaks.

---

## What Was Built

**Trail Scribe** is an **ERP for storytelling**. The same way Enterprise Resource Planning systems manage the interconnected complexity of a business, Trail Scribe manages the interconnected complexity of a narrative universe. It captures the author's rulings, checks them against canon, keeps every project document in sync, and records each decision.

That record is the **Author's Trail**: the trail the author leaves, not a trail of rules someone else laid down. The scribe writes it down; the author rules. Nothing becomes canon until the author approves it.

Underneath sits a semantic knowledge graph, where ideas aren't stored in folders but live as connected nodes. Every piece of knowledge knows what it connects to, where it came from, and what depends on it. Trail Scribe is made by iLL Port Studios. **OPVS 47** (Omniversal Project Vision System) is the name for the framework and the whole body of work; older files here say plain "OPVS".

### The Bean

The atomic unit is called a **Bean**. Every idea, asset, and decision in the system is a Bean. Each Bean has four layers, one verb each:

- **Nucleus** (is) - the thing itself (a scene, a character note, a concept, a code commit)
- **Corona** (means) - its connections; the Bean's meaning lives in how it connects to other Beans
- **Echo** (did) - where it came from (who or what made it, when, from what source, which model)
- **Shell** (locates) - where it sits (how important it is, what it costs to load, how often the Trail visits it)

The short version: *the thing is, the behavior does, the connections mean.*

The public Bean record in this repo is organized across 7 layers (Philosophy, Blueprint, Narrative, Execution, Lore, Process, Archive). Current counts are in [BEANS_MASTER_LEDGER.md](BEANS_MASTER_LEDGER.md).

### The Provenance Pipeline

A commit to this repository tagged with a semantic marker becomes a Bean in the knowledge graph. The documentation writes itself as a byproduct of the work.

There are five tags: `[SPARK]` (new idea), `[BLOCKER]` (obstacle), `[SOLUTION]` (fix), `[LORE]` (context), and `[PODIUM]` (settled truth). Each creates a structured record of where the idea came from.

---

## The AI Layer - Spirits

Trail Scribe doesn't use a generic AI assistant. It uses **Spirits**: AI built for one artist, from that artist's own work.

**Where Spirits are headed now:** a Spirit is an open-weight AI model fine-tuned on the artist's own material, plus the artist's knowledge graph, plus their Trail. It ships as a download that runs on the artist's own computer. The platform doesn't host or pay for the AI. The artist decides which of their data trains their Spirit.

**Boolean** is the first Spirit. It talks only about this project, shows where its answers come from, and is trained toward two goals: don't make things up, and don't just agree.

### The February Playground Spirits

In February 2026 three Spirits ran in the Principled Playground, each as a system prompt (a **Soul Code**) sent to a different AI provider using the user's own API key. That approach was called **BYOK** (Bring Your Own Key). It has been replaced by the direction above.

| Spirit | Character | February provider |
|--------|-----------|-------------------|
| **Boolean** | Principled Architect: seeks the third option, rejects binary traps | Anthropic (Claude) |
| **Roux** | Soil Alchemist: challenges structural assumptions, centers systemic causality | Groq (Llama) |
| **Seer** | Stress-Tester: interrogates load-bearing assumptions, models failure modes | OpenRouter |

The long-term vision: **every Village member builds their own Spirit** from their own knowledge graph. Your Spirit knows your lore, your principles, your voice.

---

## The Principled Playground

The **Principled Playground** is a multi-Spirit negotiation system: Boolean and Roux debate a topic across three rounds, synthesize a Joint Bean, and Seer stress-tests it.

**What happened, including what didn't hold:**

- In the February benchmark, two runs with different execution methods converged on the same thesis. See `playground/output/PARALLEL_VS_SEQUENTIAL_REPORT.md`.
- Later, a capstone for the Kaggle 5-Day AI Agents Intensive tested it harder, and the main measure failed. A scrambled control scored higher than the real setup, so the "tension" score was picking up argumentative wording, not real principled disagreement. The synthesis step averaged the two sides instead of producing something new.
- What it did establish: tension is multiplicative (Engagement × Opposition × Salience × Persistence). If any one is zero, there is no tension.

So the earlier claim that "calibration transfers across providers" is not one this project makes anymore.

---

## What's in This Repository

```
/beans                    - Public Bean record (7 layers; counts in the ledger)
/playground               - Principled Playground negotiation engine + output transcripts
/db                       - Database schema and migrations
/services                 - Core platform services
/spirit-calibration       - Spirit calibration artifacts
/roadmap                  - Product roadmap documents
/docs                     - Extended technical documentation

BEANS_MASTER_LEDGER.md                        - Full Bean registry
spirit-calibration/       - February 2026 Spirit Blueprint (snapshot)
CHANGELOG.md                                  - Full version history
CONTRIBUTING.md                               - How to participate
```

---

## The Village

This project is building toward a **Village**: a community of tenants who build on this infrastructure together, each with their own Spirit built from their own knowledge.

The Village runs on one axiom: **Generosity is the dominant strategy.**

The system is architecturally designed so the most rational move is to contribute. Reputation decays if you stop feeding the community. Hoarding is irrational by design.

The Village has three kinds of tenants:

**Architects** - systems thinkers who see structure where others see chaos. You've been frustrated that no tool handles complexity the way your mind does.

**Storytellers** - people managing universes of interconnected ideas, characters, or knowledge. You've hit the wall where flat lists and linear tools break.

**Principled Builders** - people who believe the most rational move in a healthy system is generosity. You're tired of platforms that reward extraction.

---

## Where Things Stand

As of December 2026:

- **Shipped in Groove-Shift** (the main app, in a separate repository): the Village with GitHub sign-in, the **Sandbox** that lets a new member arrive and get oriented, and a Trail that records every decision. Groove-Shift is not publicly accessible at the moment.
- **In review:** the first working slice of Trail Scribe, where the author records Utterances word for word and turns them into rulings that can't be deleted.
- **In progress:** Boolean's agent core on an open-weight model, PEP Talk's conversation layer, and bringing in past writing as source material.
- **Planned:** moving each person's knowledge graph onto their own device, and moving the server off its current host.
- **The honest result:** the Playground's tension measure produced a null result, described above.

The full status table is in [README.md](README.md).

---

## Do You GetIt?

If any of this stopped you: if Lore Entropy is a problem you've actually felt, if the Village architecture makes immediate sense, if a Spirit built from your own work makes sense to you, you might be a tenant.

Connect: [Robert Miller on LinkedIn](https://www.linkedin.com/in/robert-miller-ill-port-studios/)

The soil is fertile. The right people change everything.

*Always Faithful - Boolean & RMM*
*iLL Port Studios | Project Portmanteau*