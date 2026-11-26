---
id: shared-0004
kind: hole
about: [CRYPTO-DET-1, CRYPTO-RAND-2, CRYPTO-RAND-3, CRYPTO-VER-3, MSG-ERR-1, MSG-TYPE-1, MSG-FRAME-4, LOC-LIM-2, SYRUP-DEC-8]
found-by: checker
class: clarification
status: resolved
blocks: false
evidence: [spec/holes/evidence/syrup/mutation-survivors.tsv]
---
# Requirements that are not observable through the contract

Several requirements state *how* something is done, which no test can see
through the contract. Each one is either untestable or testable only through
a proxy:
- crypto: CRYPTO-DET-1 ("no clock; only `systemRandom` reads randomness");
- crypto: the ordering in CRYPTO-RAND-2 ("before any randomness is
  requested"); a spy source can see this only for `RandomSource`, not for the
  platform;
- crypto: CRYPTO-RAND-3, "copy immediately";
- crypto: CRYPTO-VER-3, "platform throws → `false`";
- messages: in MSG-ERR-1, the `cause` is "the `SyrupError` the syrup contract
  threw (identical objects)"; a test can compare only class and code;
- messages: in MSG-TYPE-1, "the one `peerFromSyrup` returns" can be tested
  only as deep equality;
- messages: in MSG-FRAME-4, passing `maxValueBytes: maxFrameBytes` to
  `decode`;
- locators: in LOC-LIM-2, "decide `TOO_MANY_HINTS` without reading any struct
  entry" can be seen only by timing;
- syrup: SYRUP-DEC-8, "the test is on the 8 input bytes". Mutant S033 (which
  tests NaN on the decoded number) survives and is equivalent only because
  V8's `DataView` preserves NaN payloads.

## Resolution

Adopt a shared rule, a constraint or a README paragraph: a requirement states
only what is observable through the contract. A design rule (for example "no
clock", or "read the 8 bytes") moves to the node's Decisions, or becomes a
source-scan constraint check, as DET-1 already does for `Date` and
`Math.random`. Restate each item in observable terms:
- MSG-ERR-1: "`cause` is a `SyrupError` with the code `decode` gives for the
  same bytes";
- MSG-TYPE-1: "deep-equals `peerFromSyrup(v)`";
- LOC-LIM-2: "the time to reject 33 hints does not grow with the size of the
  entries", checked by NQ-1 scaling on entries of n and 8n bytes;
- CRYPTO-RAND-3: "mutating the returned array after the call has no effect"
  (already testable).

Each restated item gets the check named.

## Applied in syrup

SYRUP-DEC-8 now states only the observable rule (exactly one NaN bit pattern accepted, tested by M21–M23 and M63–M75); the "test the 8 input bytes, not the decoded number" design note moved to node D5. SYRUP-STREAM-4 is phrased as "behaves as if it copied the chunk" and SYRUP-PREFIX-4 as "the result depends only on bytes ≤ T", both with vectors (S26, S27; the T column of tables M and P).

## Applied in crypto

CRYPTO-DET-1 now states only observable determinism (same arguments, same results); "no clock" and "only `systemRandom` reads the CSPRNG" moved to node D9 as design rules. CRYPTO-RAND-2 drops "before any randomness is requested" (the contract's validation-order rule keeps the observable part: no `RandomSource` is called before validation succeeds). CRYPTO-RAND-3 "copy immediately" is restated as "mutating the returned array after the call returns has no effect" (vector G6), with copying as a D9 design rule. CRYPTO-VER-3 "platform throws → false" is restated as "never throws for arguments that pass these checks"; the platform handling moved to D3's implementation note.

## Applied in locators

LOC-LIM-2 is restated in observable terms: `TOO_MANY_HINTS` for a 33-entry struct is thrown in time that does not grow with the size of the entries, checked by an NQ-1 scaling test on entries of n and 8n bytes. Left open for crypto and messages.

## Applied in messages

MSG-ERR-1 now says the `cause` is a `LocatorError` / `CryptoError` / `SyrupError` with the code the dependency gives (class and code, vectors O3, O23 and every cause column); MSG-TYPE-1 says a `PeerLocator` deep-equals what `peerFromSyrup` returns; MSG-FRAME-4 no longer names `maxValueBytes` and states the observable rule instead (a payload up to `maxFrameBytes` never fails with `LIMIT_SIZE`). Messages is the last node this hole lists: resolved.
