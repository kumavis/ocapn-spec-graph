---
id: shared-0002
kind: hole
about: [SYRUP-OPT-3, SYRUP-ENC-8, SYRUP-ENC-13, CRYPTO-OUT-2, MSG-FRAME-5, MSG-BYTES-2, syrup, crypto]
found-by: adversary-code
class: outside-contract
status: resolved
blocks: false
evidence: [spec/holes/evidence/syrup/SYRUP-OPT-3.subclass-subarray.test.ts]
---
# Input typed arrays: which properties are read intrinsically, and which fakes count

Every node accepts "a `Buffer` or any other subclass" of `Uint8Array`, tests it
with `instanceof`, and says "exactly the bytes in the view". None says
whether the view's `byteOffset`, `byteLength`, `buffer` and methods are read
through the intrinsic `%TypedArray%.prototype` accessors or by ordinary
property access. Pilot findings in syrup:

- **A2** (`SYRUP-OPT-3.subclass-subarray.test.ts`, fails on generation 2).
  The subclass `class Sub extends Uint8Array { subarray() { return new
  Uint8Array([0x5a]) } }` overrides `subarray`. With it, `decode(Sub.from([0x31,
  0x3a, 0x41]))` returns `[0x5a]` instead of `[0x41]`. With a `subarray` that
  throws, a plain `Error` escapes. The out-of-contract list names getters and
  proxies but not overridden methods.
- **B2**. An own `byteLength` data property changes `decode` and `encode`
  results. `Object.setPrototypeOf(new Int8Array([-1]), Uint8Array.prototype)`
  passes `instanceof`. `Object.create(Uint8Array.prototype)` passes
  `instanceof` too, and `encode` of it leaks a raw `TypeError`.

The crypto pending list records the same gap: "an object that passes
`instanceof Uint8Array` without being a real typed array is neither covered
nor declared outside the contract". Messages accepts `Uint8Array` chunks the
same way (MSG-FRAME-5) and passes bytes on to syrup (MSG-BYTES-2).

## Resolution

Add one shared declaration, a constraint or a shared contract paragraph cited
by every node:
- a view's bytes, `byteOffset` and `byteLength` are read through the
  intrinsic accessors;
- no method of the argument is called;
- an object that passes `instanceof Uint8Array` but has no `[[TypedArrayName]]`
  of `Uint8Array`, or that has own properties or overridden methods shadowing
  `%TypedArray%.prototype`, is outside the contract.

Under that rule, `Sub` is inside the contract and must decode to `[0x41]`.
So A2's test joins the checks and the code regenerates: an outside-contract
declaration that turns the existing finding into a code-fault. The
alternative is to put overridden methods outside the contract too, in which
case A2's test is dropped.

Resolved (2026-11-26) by decision `closed-world-contracts`: how input typed arrays are read, overridden methods, imitation typed arrays is outside the contract. Nothing is pinned; checks must not assert it. No vector is added, since there is no reading to tell apart.
