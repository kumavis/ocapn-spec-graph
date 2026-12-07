# OCapN in TypeScript

An implementation of [OCapN](https://github.com/ocapn/ocapn) (Object
Capability Network) wire formats: Syrup encoding, the cryptographic
identifiers, peer locators and sturdyrefs, and the CapTP message codec. It is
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

As reported by `npm run spec:status` on 2026-12-07: all five units fresh; 98
decisions (64 decided, 33 convention, 1 needs-owner); 110 upstream records,
all matching their pinned sources on 2026-12-06; 13 open holes, none
blocking, 108 resolved. Build order: ordering, then syrup → crypto →
locators → messages.

The `ordering` model checks the end-to-end ordering guarantee: with
`op:flush` on it holds in all 12 workloads under the concurrent-shortening
rule of decision `ordering-flush-concurrent-shortening`, which departs from
CapTP pull request 277; with `op:flush` off it is violated, as expected, in
the nine workloads whose reference changes path.

Each TypeScript unit has a full mutation record (`gen/<unit>/mutation.json`):
every mechanical mutant run, every survivor classified, and the checks that
kill the survivors found to be gaps added as `adv-` checks on 2026-12-06.

## Commands

From this directory (after `npm install` at the repository root):

```
npm run spec:status          # which units are stale, and why
npm run check                # typecheck, constraint checks and tests of every unit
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
