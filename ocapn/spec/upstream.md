# Upstream sources

Our spec is derived from these drafts but is authoritative on its own: once a
node exists, the node wins. Upstream changes are adopted by editing nodes.

| Source (`spec/sources.json` key) | Repository | Commit | Used for |
|---|---|---|---|
| `ocapn` | https://github.com/ocapn/ocapn | d05fd192be530b448e6d80c14714b9ff16644c4e | `draft-specifications/`: CapTP, Model, Notation, Locators, Netlayers (pre-September 2026 drafts; decision `target-pre-september-drafts`); also `implementation-guide/` |
| `syrup` | https://github.com/ocapn/syrup | 931fa528b8ddda976febba577fb09ee0726845d4 | `draft-specification.md` and `test-data/`: Syrup encoding |
| `ocapn-test-suite` | https://github.com/ocapn/ocapn-test-suite | 31f0b806108a55d76a6ede5af7e413818dfb9221 | Conformance reference (older than the drafts; diverges) |
| `ocapn-pr277` | https://github.com/ocapn/ocapn | 054a40016da0c587e867be542bf5fcff64d78fb9 | `draft-specifications/CapTP Specification.md` at the head of ocapn/ocapn PR #277; only its `op:flush` section is used (decision `op-flush-pr277`) |

`spec/sources.json` is the authority for these pins; `npm run
spec:fetch-upstream` clones each source at its pinned commit into
`.upstream/<key>/`.
