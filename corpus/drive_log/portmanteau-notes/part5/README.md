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

- `contains_praise_or_rating`: ratings or praise of Robert; keep out of canon unless re-earned.
- `duplicate_within_part`, `overlaps:<id>`: same text elsewhere.
- `merged_duplicate`: the same text appeared more than once; the later rows were folded into this one and listed in `source.also_at`.
- `verbatim_not_guaranteed`: Robert's line as the assistant quoted it back.
- `superseded_by_canon`: an early note that a later canon ruling contradicts; `review_note` names the ruling.
- `book_numbering_pre_duology`: written when the series was a trilogy; `review_note` maps it to Aware or Ascended.
- `name_collision_makers_mark`, `spelling_differs_from_canon`: a name or spelling that differs from canon.
- `ai_generated_structure`: an AI-written outline or world bible; not canon.
- `unplaced_no_canon_ruling`: an idea canon has not placed yet.

`review_note` holds the Dec 13 continuity review notes, coded H (conflicts with canon), M (fixes) and L (links). Robert's words are unchanged; where an assistant row only repeated his line, its nucleus now summarizes what the assistant added.

## Limits

No human turns. Robert's words appear only where the assistant quotes them ('User Request:' lines or quoted openers), so every Bean was curated by hand. Block order in the doc is not chronological. Each assistant turn becomes one candidate. Where the first line was only a lead-in, the nucleus is a one-line summary of the cited block; a reviewer may split long turns. Clusters are keyword-assigned.
