# Diagrams for readers

`story.py` draws a model-checker run as an annotated space-time diagram:
named promises, one colour per kind of message, numbered notes at the steps
that matter. `python3 story.py <scenario>.json > <scenario>.svg`. A scenario
file is written by hand from the run its `source` names: a saved trace
(step numbers are the trace's state numbers) or a hand-built event table
(step numbers are its rows). The diagrams are illustrations of those runs,
not tool output: the runs are the evidence.

| Diagram | What it shows | Trace |
|---|---|---|
| `concurrent-shortening-four-vats.svg` | PR 277's concurrent-shortening rule on four vats: three chained shortenings, the sender a vat of its own, the concurrent case at the third vat. A hand construction from the PR's text, checked row by row by a second agent; not a model-checker trace. | `../pr277-four-party/REVIEW.md`, section 5 (22 rows) |
| `replacement-rule-four-vats.svg` | The same four-vat scenario under the proposed replacement text: the relayed message waits at the vat in the concurrent case, each Shortener passes its own new promise, and the order is kept. What differs from PR 277's rule is drawn in magenta. A hand construction, checked by a second agent; not a model-checker trace. | `../pr277-four-party/REPLACEMENT-RUN.md` (20 rows) |
| `object-on-holders-own-vat.svg` | The same failure with two vats: the promise resolves to an object on the sending vat itself, so the later message never leaves that vat and is delivered while the earlier one is still on the wire. | `../../gen/ordering/traces/OrderingProps.bounce.off.witness.E2EFifoBounce.json` (9 states) |
| `object-on-third-peer.svg` | With no flush when a promise resolves to an object on a third vat, a later message overtakes an earlier one. PR 277's trigger covers only resolution to a promise, so its rules give the same run. | `../../gen/ordering/traces/OrderingProps.handoff.off.witness.E2EFifoHandoff.json` (14 states) |

The two-vat counterexample to PR 277's concurrent-shortening rule is drawn
by an earlier, single-purpose script: `../pr277-blind-check/story.py`.
