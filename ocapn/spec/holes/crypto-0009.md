---
id: crypto-0009
kind: hole
about: [CRYPTO-VER-1, CRYPTO-VER-2, CRYPTO-VER-5]
found-by: adversary-checks
class: check-gap
status: resolved
blocks: false
evidence: [spec/holes/evidence/crypto/mutation-2026-12-06/kill-CRYPTO-VER-1-CRYPTO-VER-5-canonical-key-patterns.test.ts]
---
# No check verifies a signature under a valid key that is one byte pattern away from the rejected encodings

Five mutants of the byte test of CRYPTO-VER-2 in `sign.ts` survive the full
mutation run of 2026-12-06: `cmp-f9d657d4` (line 37) and `cond-51887abf`
(line 38), which treat every key with `A[31] & 0x7f = 0x7f` and
`A[0] >= 0xed` as having y ≥ p without looking at bytes 1 to 30; and
`cmp-f371a43f` (line 48), `cond-b864cced` (line 49) and `cond-26cf5a36`
(line 54), which treat every key of the form `01 … 80` as the encoding
`01 00{30} 80` without looking at the middle bytes. With each, `verify`
returns `false` for valid signatures under valid keys of that pattern (about
one key in 1,700 for the first pair, one in 65,536 for the others). The
checks assert that the 40 rejected encodings are rejected, but verify no
signature under a valid key of either pattern; the seeds they use produce
none.

The killing test uses two seeds found by searching SHA-256 of
`adv-crypto-<i>`: one whose public key is
`f530ac13de3fdc759836bf45b014ae564034cd30141566739b2a64b783c4eaff`, one whose
public key is
`017535fb1a85d43e3d43f2eeba26fe87b74d344c076b97c056dd7cc554728a80`. For each
it derives the key and signatures with `node:crypto` independently of the
unit, and asserts that `keyPairFromSeed` gives the same public key, that
`isValidPublicKey` is `true`, that `sign` gives the same signature for three
messages, and that `verify` and `verifyValue` return `true`. It fails on
each of the five mutants and passes on the locked unit.

## Resolution

Resolved (2026-12-06): the killing test is ported without a change to its
assertions as `gen/crypto/check/adv-CRYPTO-VER-1-CRYPTO-VER-5-canonical-key-patterns.test.ts`,
its two tests, one per key ("… a canonical prime-order key f5…ff outside the byte test verifies its own signatures" and the same for `01…80`), and locked with the unit (279 tests pass). It is an `adv-` check,
written by an agent that saw the code: it is to be promoted into the node as
a vector or a stated property at the node's next revision.
