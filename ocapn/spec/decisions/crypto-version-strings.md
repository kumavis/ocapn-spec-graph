---
id: crypto-version-strings
kind: decision
status: decided
affects: [MSG-CONST-1, MSG-REC-1, MSG-SIG-2, MSG-SIG-3, MSG-DEC-3]
sources: [upstream:captp-op-start-session, upstream:ig-starting-sessions, upstream:ts-op-start-session]
---
# `op:start-session` has no crypto-version field; a five-field start-session is `WRONG_ARITY`

## Decision

`op:start-session` has exactly four fields, `captpVersion`, `sessionPubkey`,
`acceptableLocation` and `acceptableLocationSig` (MSG-REC-1); there is no
crypto-version field and no constant for one (MSG-CONST-1 defines only
`CAPTP_VERSION === '1.0'`). `buildStartSession` emits the four fields
(MSG-SIG-2, SG1, SG2) and `verifyStartSession` validates them as `opToSyrup`
does (MSG-SIG-3). On decode, a five-field `op:start-session` carrying a
crypto-version String, such as `<op:start-session "1.0" "Ed25519_SHA256" …>`,
is `WRONG_ARITY` (MSG-DEC-1 step 3, MSG-DEC-3, MF47), whatever the string. The
version check is on `captpVersion` alone: any String other than `'1.0'` is
`UNSUPPORTED_VERSION` (MSG-REC-2, MF50, MF51).

Reason: the pinned CapTP draft (d05fd19) defines four fields,

```text
<op:start-session captp-version             ; String value
                  session-pubkey            ; CapTP public key value
                  acceptable-location       ; OCapN Reference type
                  acceptable-location-sig>  ; CapTP signature
```

and states no crypto-version (section `op:start-session`, upstream record
`captp-op-start-session`; the Implementation Guide's example,
`ig-starting-sessions`, also has four). The decision
`target-pre-september-drafts` fixes that draft as the target. Every peer that
starts a session observes this choice. The ocapn-test-suite (31f0b80) asserts
`len(record.args) == 4` when it reads an `op:start-session` (upstream record
`ts-op-start-session`), and Endo's record codec at 04974c8 has the same four
fields and exact arity, sends `captpVersion` `'1.0'` and aborts on any other
version; both reject a five-field start-session and accept the four-field one
this unit emits.

## Alternatives

- **A fifth field, emitted as `"Ed25519_SHA256"` and accepted as
  `"Ed25519_SHA256"` or `"Ed25519"`**: MSG-REC-1 gains a `cryptoVersion` field
  and a version set, the `OpStartSession` type and MSG-CONST-1 gain it,
  MSG-SIG-2 emits it, MSG-SIG-3 checks it, MSG-DEC-3 no longer lists the
  five-field form, OP1 to OP3, SG1, SG2 and SV5 change, and MF47 is accepted.
  Every start-session sent would be rejected by the test suite and by Endo
  (wrong arity), so no session could start with either, and the pinned draft
  has no such field.
