# Evidence from the adversarial pilot on `syrup` (generation 2)

Run against the locked unit, which passed 747 blind checks.

## Code reviewer (adversary-code)

Differential fuzz against its own reference decoder: ~3.2M decode cases, 2M
encode cases, 1,200 long streams, exhaustive 1–3 byte UTF-8. No deviation in
the main algorithm. Tests here import the unit by absolute path and FAIL on
generation 2.

- **A1** `SYRUP-STREAM-6.failed-decoder-memory.test.ts` — a failed stream
  decoder retains a buffer ~2x the failing chunk with `pending` 0
  (SYRUP-STREAM-6: buffered memory is O(pending)). Code fault.
- **A2** `SYRUP-OPT-3.subclass-subarray.test.ts` — decode/decodePrefix call
  the caller's own `subarray` method, so an overridden method (plain method or
  own data property; not a getter/Proxy) changes results or leaks a plain
  Error. Adjudicated as a spec gap: the contract's out-of-contract list names
  getters and proxies but not overridden methods on the input.
- **B1** SYRUP-ENC-14 ("a cyclic value throws LIMIT_DEPTH") vs SYRUP-ENC-15
  (first fault in walk order): `s={kind:'struct',entries:[]};
  s.entries.push([s,1n],[1n])` and `c=['\uD800']; c.push(c)` give
  INVALID_VALUE / LONE_SURROGATE, not LIMIT_DEPTH.
- **B2** Which Uint8Array properties are read intrinsically vs by ordinary
  access: an own `byteLength` data property changes decode/encode results;
  `instanceof Uint8Array` admits `Object.setPrototypeOf(new Int8Array([-1]),
  Uint8Array.prototype)` and `Object.create(Uint8Array.prototype)` (the latter
  leaks a raw TypeError from encode).
- **B3** The receiver of `push` is unpinned: `const {push}=d; push(chunk)`
  throws a TypeError about `this`.
- **B4** Resources: for a stream, is n the bytes examined or |S|? A 64 MiB
  chunk whose first byte is invalid is copied before one byte is examined.
- **B5** Encode has no output-size limit and no error code for allocation
  failure ("nothing else is thrown" cannot hold).

## Check reviewer (adversary-checks)

Source-level mutation testing: 1,016 mutants, 890 killed, 126 survived = 101
equivalent, 2 known spec gaps, 23 real gaps in the checks (score 97.3% with
equivalents removed). The other `*.test.ts` files here pass on generation 2
and fail on the mutants named in `mutation-survivors.tsv`:

| Requirement | Gap in the checks |
|---|---|
| SYRUP-STREAM-6 | memory is never measured (buffer never shrinking survives) |
| SYRUP-STREAM-4 | only chunks under 64 bytes are tested (retaining a large first chunk survives) |
| SYRUP-STREAM-1/5 | no case with pending > 64 after a large completed value |
| SYRUP-LIM-3 | only a 128 MiB declared length is tested (preallocating ≤ 16 MiB survives) |
| SYRUP-ENC-7 | no surrogate-range edge cases |
| SYRUP-ENC-13 | inheritance tested for `kind`/`entries` only; typed arrays with a `kind`; record-shaped object without a `kind` |
| SYRUP-TYPE-2/4 | never decoded from a Buffer that contains bytes |
| SYRUP-OPT-1/2 | inherited options tested for `decode` only; array options object only with input `t` |
| SYRUP-ERR-1 | only a one-character message |

Also: the NQ-1 timing tests are flaky under parallel load (the unmodified
control failed with 3 suites running at once); S033 (NaN test on the decoded
number) is equivalent only because V8's DataView preserves NaN payloads.

# Evidence from the full mutation run of 2026-12-06

`mutation-2026-12-06/` holds the killing tests the check adversary wrote for
the 9 `gap` survivors of the full mechanical mutation run (1,046 mutants,
856 killed, 70 timed out, 118 survived: 109 classified `equivalent`, 9 `gap`;
the classes and notes are in `gen/syrup/mutation.json`). Each test loads the
unit from the directory named by the environment variable `SYRUP_UNIT`
(`common.ts`), so the same assertions run against a mutated tree written by
`mutate syrup --materialize <mutant> <dir>` and against `gen/syrup`. Each
fails on its mutants and passes on the locked unit. Holes `syrup-0028` to
`syrup-0032` describe the gaps.
