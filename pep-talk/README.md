# PEP Talk LLM layer

Turns a candidate principle (flagged once 5+ implicit decisions are logged) into a proposition the Spirit puts to the user for debate. Plain Node.js (CommonJS), no dependencies, no database or HTTP access. The candidate detector calls it and stores the result.

## Status

The candidate detection scaffold lives in Groove-Shift, which is not in this repo. This module is the LLM step on its own, ready to be called from the scaffold once that code is here. No model provider is wired in yet: that choice is open.

## Use

```js
const { articulateCandidate } = require('./pep-talk');

const result = await articulateCandidate({
  id: 'candidate-id',
  decisions: [{ id: 'd1', summary: 'Kept the draft private', at: '2026-01-04', chose: 'wait', over: 'post a teaser' } /* 5+ */],
  stated: ['Build in public'], // optional: principles the user has stated
});
// result.status: 'ok' | 'not_ready' | 'no_provider' | 'rejected' | 'error'
```

Only `status: 'ok'` is ever shown to the user. `provenance` (provider, decision ids, attempts, times) is for the Trail.

## Providers

A provider is `{ name, generate({ system, messages }) -> Promise<string> }`, the same shape as Boolean's model adapters. Register one with `registerProvider(name, env => provider)` and select it with `PEP_TALK_PROVIDER`. Unset or `none` means PEP Talk stays quiet.

## What the validator refuses

- Decision ids the model wasn't given.
- Any decision left out of both `supporting` and `complicating` (smoothing over what doesn't fit).
- Certainty or verdict language in the proposition or opening ("clearly", "proves", "you are").
- Praise anywhere.
- An opening that doesn't speak of "us".
- A closing line that isn't a question.

A broken reply gets one repair turn with the problems listed, then is dropped.

## Tests

```
node --test pep-talk/test/*.test.js
```
