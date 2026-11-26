# Upstream sources

Our spec is derived from these drafts but is authoritative on its own: once a
node exists, the node wins. Upstream changes are adopted by editing nodes.

| Source | Commit | Used for |
|---|---|---|
| https://github.com/ocapn/ocapn `draft-specifications/` | 5b68f2c69c98fd2b98cd637c5cffe074c5674d1f | CapTP, Model, Notation, Locators, Netlayers |
| https://github.com/ocapn/syrup `draft-specification.md`, `test-data/` | 931fa528b8ddda976febba577fb09ee0726845d4 | Syrup encoding |
| https://github.com/ocapn/ocapn-test-suite | 31f0b806108a55d76a6ede5af7e413818dfb9221 | Conformance reference (older than the drafts; diverges) |
| https://github.com/endojs/endo `packages/ocapn`, `packages/pass-style` | 04974c806dcc8617feb3a1fc8ca3eaf20ed2d3b6 | Reference implementation, consulted once to triage the open choices (see the `## Endo` section in each decision record); not a standing authority |

`tools/fetch-upstream.sh` clones these at the pinned commits into `.upstream/`.
