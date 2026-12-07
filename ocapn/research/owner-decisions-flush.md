# Owner decisions on `op:flush` and the ordering model

A log of what the spec owner decided, in the owner's words, with the question
each answer was given to. Recorded by the coordinator on 2026-11-27. The
matching decision records under `spec/decisions/` are the graph nodes; this file
is the plain record they are drawn from. Readings marked "coordinator" are
interpretations, not the owner's words.

## Order of work

- Owner: "our implementation should try to adopt TLA+ first, then add op:flush
  and see how the code rework plays out. commit incrementally"
- Owner, on the TLA+ unit: "the TLA+ would not need a full implementation, just
  the relevant parts"; "the idea is the spec graph changing should update the
  TLA implementation as well".
- Owner, on the earlier attempt (kumavis/ocapn-tla-plus): "i dont want our
  implementation to be too influenced by this approach, so separate the agents
  that touch this and work on the other."

## Gifts in a handoff

- Owner: "promises and answers can be gifts. note that local answers, if ever
  exported, get re-exported as a normal promise, its rare but the only way to
  handle this correctly"
- The coordinator first read the second sentence as "the Gifter re-exports its
  question as its own promise". Shown both readings, the owner said: "\"The
  alternative\" is correct, verify against endo".
  - The alternative: the deposit names the Exporter's own answer with
    `desc:answer` (it travels on the Gifter–Exporter session that created it);
    the Exporter re-exports that local answer to the Receiver as an ordinary
    promise.
  - Verified by the coordinator against Endo master 04974c80,
    `packages/ocapn/src/codecs/descriptors.js` (`local:answer` → import-promise,
    `remote:answer` → `desc:answer` in value positions). Divergence noted: Endo's
    Exporter accepts only settled, local, remotable gifts.
- Graph record: `ordering-answers-as-gifts`.

## `op:flush`

1. **Wire shape.** Asked: upstream PR #277's `<op:flush to-desc confirm-desc>`,
   or the Endo draft PR #3248's `<op:flush position resolve-me-desc>`?
   Owner: "follow pr".
   Graph record: `op-flush-pr277` (applied to the `messages` unit, locked).
2. **Gating.** Asked: always accept an incoming flush; emit only when enabled
   per session (neither Endo master nor Goblins understands it)? Owner: "yes".
   Asked: "enabled" means local configuration only, off by default, set per
   session, optionally switched on once the peer has itself sent an `op:flush`,
   with no handshake change? Owner: "ok".
3. **Trigger.** Asked: flush whenever a reference becomes reachable by a
   different path, including resolutions to the Holder's own objects? Owner:
   "yes - interesting 277 doesnt cover that. can i have a concise STE write up
   on that? 2 vat coverage is essential. the other part of this where flush is
   important is promise shortening".
   - Coordinator's correction to the question as asked: PR #277 does cover two
     vats ("It is possible for the Holder and the Terminator to be the same
     peer"). What it leaves out is resolution to an **object**; its trigger is
     "a promise on another peer". The extension beyond the PR is objects.
4. **Concurrent shortening.** Asked first: no further shortening while a flush
   is outstanding, until the model says PR #277's rule is safe? Owner: "ok".
   Then told that this means parking a second `op:flush`, a wait that brings
   back the deadlock upstream removed in commit `7db1e2f`, and asked whether to
   use PR #277's own rule instead (answer the second flush at once, keep
   forwarding the Holder's messages to the second Shortener until the first
   confirmation arrives, then pass on that reference "even if it has access to
   an even shorter promise"). Owner: "ok".
   ~~In force: PR #277's rule as amended by `7db1e2f`; no parking.~~
   Superseded by the 2026-12-07 entry below.
   - **2026-12-07.** Shown three rules for the concurrent case: PR #277's
     paragraph as written (keep forwarding the Holder's messages to the second
     Shortener until the Holder's flush response, then pass the second
     Shortener's reference); the delayed answer (as the PR, but the first
     Shortener holds back its confirmation of the second flush until its own
     Holder's response arrives); and the node's rule (confirm the second flush
     at once, no forwarding after that turn, the confirmation passes `End` of
     the committed target). Shown with them the results of the independent
     model saved at `pr277-blind-check/` (rules PR, FIX and C2 there; C2 is the
     node's rule): PR violates end-to-end reference FIFO on its `pp3` (31
     states) under every reading tried with vats that forward at once, and on
     `pp4` narrowed by `Restrict` (37 states); FIX holds in 13 small
     workloads, is violated on narrowed `pp4` (32 states), and on a promise
     cycle both vats wait for each other for ever (12 states); C2 holds every
     guarantee checked (end-to-end FIFO, no deadlock, every message delivered,
     every flush completed) in 13 workloads × 3 forwarding policies (`pp3`
     under both: 9,764,154 states) and on narrowed `pp4` under forward and
     both (2,763,912 states), with liveness on a promise cycle not established
     (the state space does not close), `pp4` unrestricted and three or more
     vats untested; the violation under PR needs a vat that forwards queued
     messages at once; the coordinator re-ran three of the `pp4` runs with
     matching verdicts.
     Owner: "lets try the "default" in TLA+".
     **In force: the node's rule (decision
     `ordering-flush-concurrent-shortening`, decided).**

## Coordinator rulings (conventions, not owner decisions)

- Field names in the TypeScript record: `to`, `confirm`. `confirm` accepts
  `desc:import-object` and `desc:import-promise`; the session emits
  `import-object`.
- Flush-off configurations of the model are kept as the reorder demonstrations;
  with flush off the model must be exactly the pinned-draft model.
- At confirmation the Shortener passes the end of the committed target, with no
  deferral. The Holder handles `op:flush` as a run-queue turn.
- `op:flush` is not an implicit gc. Malformed `to-desc` and failure mid-flush are
  outside the model.
- The end-to-end guarantee is claimed only where every Shortener on the path has
  flush enabled toward its Holder.
- When a promise resolves to another unresolved promise, both "forward queued
  messages at once" and "hold until it resolves further" are modelled (the draft
  allows both; Endo holds).

## Still open for the owner

- Wording of the end-to-end reference FIFO guarantee, which goes beyond the
  pinned draft (`e2e-reference-fifo`, needs-owner).
- Draft silences kept nondeterministic: order of forwarding versus notifying at
  resolution (hole `ordering-0003`); when a listener learns of a resolution to
  another promise (`ordering-0005`); forward-at-once versus hold
  (`ordering-0022`).
- Ambiguities in PR #277's text worth raising upstream: `confirm-desc` "MUST be a
  `desc:import`" (no such label); which descriptor carries the new resolver in
  the confirmation; behaviour when `to-desc` is not a resolver; the object case.

## State when this was written

- `messages` (TypeScript): `op:flush` wire record specified, code reimplemented
  blind, comparison with the previous generation clean, locked.
- `ordering` (TLA+): pinned-draft model locked (196 checks, nine workloads,
  end-to-end guarantee violated in six). The revision that adds `op:flush` to
  the node is being written; its impact on the model and checks is not yet
  assessed.
