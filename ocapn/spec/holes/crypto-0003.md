---
id: crypto-0003
kind: hole
about: [CRYPTO-PRIV-4]
found-by: checker
class: outside-contract
status: resolved
blocks: false
evidence: []
---
# `util.inspect` output is pinned for two forms only

CRYPTO-PRIV-4 pins `util.inspect(k)` as `'PrivateKey <redacted>'` and
`util.inspect({ k })` as `'{ k: PrivateKey <redacted> }'`. Other forms are
covered only by the contract's "no seed bytes appear":
- `util.inspect(k, { showHidden: true })`;
- `util.inspect(k, { colors: true })`;
- `util.inspect(k, { depth: -1 })`;
- `util.format('%o', k)`;
- `console.dir(k)`.

A checker cannot know whether their exact text is part of the contract.
Attributed to the checker (the item is about what can be asserted).

## Resolution

Declare the exact text of every other form outside the contract. Restate the
observable rule as: "for every `util.inspect` option set and every
`util.format` directive, the output contains neither the seed nor the public
key's bytes, in hex, base64 or decimal". Add a K check over the forms
listed above with a fixed seed, asserting that the seed's hex is absent.

Resolved (2026-11-26) by decision `closed-world-contracts`: `util.inspect` forms other than the two pinned is outside the contract. Nothing is pinned; checks must not assert it. No vector is added, since there is no reading to tell apart.
