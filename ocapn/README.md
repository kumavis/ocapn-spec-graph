# OCapN in TypeScript

An implementation of [OCapN](https://github.com/ocapn/ocapn) (Object
Capability Network): the wire formats (Syrup encoding, the cryptographic
identifiers, peer locators and sturdyrefs, the CapTP message codec) and a
CapTP runtime (a session engine, a peer that dials, serves sturdyrefs and
does third-party handoffs, and a testing-only TCP transport). It is
built with the spec-graph workflow in [`../workflow`](../workflow/README.md):
`spec/` is the source and the only documentation, and everything in `gen/` is
generated from it and never edited by hand.

## Target protocol

The spec targets the protocol as drafted before September 2026: the CapTP
draft is pinned at `ocapn/ocapn` commit `d05fd192be530b448e6d80c14714b9ff16644c4e`
(decision [`target-pre-september-drafts`](spec/decisions/target-pre-september-drafts.md)).
All pinned sources (the drafts, the Syrup specification, the test suite, and
the reference implementation consulted once) are listed in
[`spec/upstream.md`](spec/upstream.md); `npm run spec:fetch-upstream` clones the
repositories of [`spec/sources.json`](spec/sources.json) into `.upstream/` so
`spec:status` can verify the upstream records' hashes.
Known gaps and divergences in the upstream documents are surveyed in
[`spec/upstream-divergences.md`](spec/upstream-divergences.md).

## Units

| Unit | Node | Depends on | State |
|---|---|---|---|
| `syrup` | [spec/nodes/syrup.md](spec/nodes/syrup.md) | — | fresh, 573 tests |
| `crypto` | [spec/nodes/crypto.md](spec/nodes/crypto.md) | syrup | fresh, 279 tests |
| `locators` | [spec/nodes/locators.md](spec/nodes/locators.md) | syrup | fresh, 979 tests |
| `messages` | [spec/nodes/messages.md](spec/nodes/messages.md) | syrup, locators, crypto | fresh, 464 tests |
| `ordering` | [spec/nodes/ordering.md](spec/nodes/ordering.md) | — | fresh, 622 TLC checks: a TLA+ model of message ordering in 12 workloads, with `op:flush` off (the pinned draft) and on |
| `netlayer-tcp` | [spec/nodes/netlayer-tcp.md](spec/nodes/netlayer-tcp.md) | messages, locators | fresh, 132 tests: the `tcp-testing-only` transport of the conformance suite |
| `session` | [spec/nodes/session.md](spec/nodes/session.md) | messages, crypto, locators, syrup | fresh, 312 tests: the CapTP engine of one vat with any number of sessions, with promise shortening by `op:flush` as a per-session option (no I/O; the embedder runs its turns in the order queued) |
| `peer` | [spec/nodes/peer.md](spec/nodes/peer.md) | session, messages, crypto, locators | fresh, 153 tests: sessions over an abstract transport, sturdyrefs, third-party handoffs as gifter, receiver and exporter; flushing as an option of the peer; the order of messages on one reference, and two peers dialling each other at once, checked over random interleavings |

As reported by `npm run spec:status` on 2026-12-08: all eight units fresh;
134 decisions (85 decided, 49 convention, none waiting for the owner); 110 upstream
records, all matching their pinned sources; 21 open holes, none blocking,
149 resolved. Build order: ordering, then syrup → crypto → locators →
messages → netlayer-tcp → session → peer.

**Outside measure of progress.** `npm run progress` serves the runtime over
TCP ([`conformance/`](conformance/README.md): the three runtime units and
185 lines of glue) and runs the pinned
[ocapn-test-suite](https://github.com/ocapn/ocapn-test-suite) against it. On
2026-12-08 it passes 24 of 24 tests. The suite does not test message order
when a promise is shortened, and it does not know `op:flush`: the runtime
sends `op:flush` only for a peer created with `flush: true`, which is off
by default (decisions `ordering-flush-gating`, `peer-flush-option`). With
flush off the runtime follows the pinned draft and loses the order where
the `ordering` model does. With flush on, the peer's own checks (PEER-ORD-1)
find the order kept in 16,000 random interleavings of two to four peers,
handoffs and two shortenings in a row included; the embedder must run each
peer's turns in the order queued (decision `peer-turn-order`).

**The runtime against the model.** `npm run replay`
([`replay/`](replay/README.md)) drives the generated runtime through the
schedules of the `ordering` model and compares what is delivered: the
verdict of each of the 12 workloads with flush off and on, the model's 88
saved TLC traces replayed step by step, and the sets of final delivery
orders where both sides can be enumerated. On 2026-12-08 the two agree in
every verdict, and all nine of the model's counterexamples replay on the
code with the same deliveries. It also holds the tests of the old protocol's
failure modes: the schedules on which CapTP pull request 277's rule delivers
out of order keep the order on the runtime with flush on.

The three runtime units were generated on 2026-12-08 by agents that saw
only the spec (`netlayer-tcp` twice, `peer` and `session` four times each, after their nodes were revised; the last revision applied the
owner's rulings of 2026-12-08 on the twenty decisions then open). Each generation passed all its checks the first time
code and checks met. On 2026-12-08 each had an adversarial code review:
one fault was found (the session engine handed out two kinds of value
unfrozen) and corrected; no other requirement was found broken.
Each of the three has a full mutation record
(`gen/<unit>/mutation.json`): every mechanical mutant run, every survivor
classified, and the gaps found in the checks (25, 71 and 15) closed by
added `adv-` tests (20, 53 and 7).

What the project would say to the OCapN authors, the correction of pull
request 277 and the gaps below, is collected in
[`research/FOR-UPSTREAM.md`](research/FOR-UPSTREAM.md); none of it has been
posted.

Where the pinned drafts are ambiguous or silent and the runtime had to
choose, the point is recorded as a hole of class `upstream-gap`;
[`research/upstream-gaps/`](research/upstream-gaps/README.md) lists all 36,
ordered by how much two implementations would disagree on the wire.

The `ordering` model checks the end-to-end ordering guarantee: with
`op:flush` on it holds in all 12 workloads under the concurrent-shortening
rule of decision `ordering-flush-concurrent-shortening`, which departs from
CapTP pull request 277; with `op:flush` off it is violated, as expected, in
the nine workloads whose reference changes path.

Each of the four wire-format units has a full mutation record (`gen/<unit>/mutation.json`):
every mechanical mutant run, every survivor classified, and the checks that
kill the survivors found to be gaps added as `adv-` checks on 2026-12-06.

## Commands

From this directory (after `npm install` at the repository root):

```
npm run spec:status          # which units are stale, and why
npm run check                # typecheck, constraint checks and tests of every unit
npm run progress             # the pinned conformance suite against the runtime: passed/24
npm run replay               # the runtime against the TLA+ model, and the old protocol's failing schedules (about 7 min)
node examples/remote-objects.ts   # using remote objects and promises: ten short cases, with what goes on the wire
npm run spec:holes           # open holes; -- --owner for what needs the owner
npm run spec:impact -- <id>  # what a decision, record or requirement affects
npm run spec:trace -- <ID>   # requirement <-> code and tests
npm run spec:explorer        # regenerate spec/explorer-data.json
npm run spec:graph           # regenerate spec/graph.svg
```

The interactive explorer is [`spec/explorer.html`](spec/explorer.html); it is
published together with `spec/explorer-data.json` and reads that file from
next to it.

## Open questions for the owner

`npm run spec:holes -- --owner` lists the holes and decisions awaiting a
ruling (decisions with status `needs-owner` or `open` in `spec/decisions/`).
Each node also ends with an `## Open questions` section naming the
requirement IDs a ruling would change.
