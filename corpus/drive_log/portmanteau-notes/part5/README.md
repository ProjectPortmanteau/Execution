# Portmanteau Original Notes/Convo Part 5: BEAN_CONVERTER output

Made 2026-12-11 for review. Shapes follow the Execution repo's `corpus_raw` and `corpus_candidate` tables (PR #50, `db/schema.sql` section 8).

- `corpus_raw.jsonl` (kept with the source docs, not in the repo): one row per speaker turn. `source_type` is `drive_log`; `source_path` is `drive_log://<doc id>#L<start>-L<end>`; `shard_id` is the doc id; `sha256` is of the turn text.
- `corpus_candidate.jsonl`: one row per proposed Bean, `review_status: pending`.
- `beans.md`: the same candidates grouped by cluster for reading.

Line numbers refer to the doc's plain-text export with the byte-order mark and carriage returns removed (sha256 of that text: `fbccf243b14bc8e054c7bf70da588eb662dc968369518b2fd25524f2fb54d9b5`). `excerpt_sha256` on each candidate is the hash of its cited lines.

## Tiers

| Tier | provenance | Meaning |
|---|---|---|
| [C] | human_stated, assistant_proposed_ratified | Robert said it, or adopted the assistant's wording, inside this doc |
| [?] | unclassified | Attributed to Robert but the source turn isn't in this doc, or the speaker is unclear |
| [P] | assistant_proposed_unratified, assistant_synthesis | The assistant proposed or summarized it and no approval is in this doc |

Tier reflects evidence inside this doc only. Matches in the repo canon go in `corroboration` and never raise a tier.

## Flags

- `real_world_claim_unsupported_by_source`: the assistant talks about a deal, contact or acquisition with an outside company. Nothing in the doc shows real contact.
- `contains_praise_or_rating`: ratings or praise of Robert; keep out of canon unless re-earned.
- `duplicate_within_part`, `overlaps:<id>`: same text elsewhere.
- `verbatim_not_guaranteed`: Robert's line as the assistant quoted it back.

## Limits

No human turns. Robert's words appear only where the assistant quotes them ('User Request:' lines or quoted openers), so every Bean was curated by hand. Block order in the doc is not chronological. Each assistant turn becomes one candidate whose nucleus is its first substantive line; a reviewer may split long turns. Clusters are keyword-assigned.
