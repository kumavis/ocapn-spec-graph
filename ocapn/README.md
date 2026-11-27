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
| `syrup` | [spec/nodes/syrup.md](spec/nodes/syrup.md) | — | fresh, 547 tests |
| `crypto` | [spec/nodes/crypto.md](spec/nodes/crypto.md) | syrup | fresh, 275 tests |
| `locators` | [spec/nodes/locators.md](spec/nodes/locators.md) | syrup | fresh, 977 tests |
| `messages` | [spec/nodes/messages.md](spec/nodes/messages.md) | syrup, locators, crypto | fresh, 438 tests |

As reported by `npm run spec:status` and `npm run check` at the time of
writing: all four units fresh and passing; 77 decisions (56 decided, 21
convention); 79 upstream records; 6 open holes (2 contradiction, 3
clarification, 1 outside-contract), none blocking, 67 resolved. Build order:
syrup → crypto → locators → messages.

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
