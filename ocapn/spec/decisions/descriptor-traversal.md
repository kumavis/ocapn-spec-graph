---
id: descriptor-traversal
kind: decision
status: decided
affects: [MSG-WALK-1, MSG-WALK-2, MSG-WALK-3, MSG-WALK-4, MSG-WALK-5, MSG-WALK-6]
sources: [upstream:captp-sending-handoff-give, messages#D15, divergences#33]
---
# Descriptor traversal: every occurrence counts, envelopes are opaque, validate before mapping

## Decision

Every descriptor-labelled record anywhere (including labels and struct keys) is
an occurrence, counted per occurrence; a malformed one fails the whole call;
envelope contents are not walked (a handoff is one reference); `mapDescriptors`
validates everything before the first `fn` call; the walk uses an explicit
stack. Chosen by the messages author (D15) so a session never miscounts or
half-applies reference counts.

Triage: needs-owner — fills an upstream gap in what counts as a reference (keys, labels, envelopes) and rejects messages with malformed descriptors, which affects GC counting between peers.

## Alternatives

- **Skip malformed descriptors as data**: MSG-WALK-3 changes; references could
  be hidden. Not chosen.
- **Walk into envelopes**: MSG-WALK-2 changes. Not chosen.

## Endo

Endo has no separate walk: references are translated while the message is
decoded. The passable union's record branch includes the reference codecs
(`packages/ocapn/src/codecs/passable.js:144-153`, `...ReferenceCodec.getChildCodecs()`),
and each descriptor codec's `read` calls the reference kit directly, e.g.
`return referenceKit.provideRemoteObjectValue(position);`
(`packages/ocapn/src/codecs/descriptors.js:152`). Each occurrence counts:
`ocapnTable.recordReceivedSlot(slot)` runs per read
(`packages/ocapn/src/client/ref-kit.js:246`), and the counter adds 1 per call
(`packages/ocapn/src/captp/refcount.js:29-30`). Counts are only committed after the
whole message decodes (`packages/ocapn/src/client/ocapn.js:1213-1219`,
`ocapnTable.commitReceivedRefCounts()`, with `clearPendingRefCounts()` on a failure).
A `desc:sig-envelope` is read as one unit by `HandOffUnionCodec`
(`packages/ocapn/src/codecs/descriptors.js:225-236`), so envelopes are opaque. A
malformed descriptor throws and the session is aborted. Descriptors can't occur as
keys or labels: struct keys must be strings (`packages/ocapn/src/codecs/subtypes.js:124`,
`const key = syrupReader.readString();`), and records with unknown labels are
rejected (`packages/ocapn/src/syrup/codec.js:681-684`). Unlike ours, the decode
recurses and has no depth limit. It also runs side effects before the rest of the
message is checked: new import slots are registered
(`packages/ocapn/src/client/ref-kit.js:241-244`), and reading a handoff-give starts
`provideSession` for the exporter at once (`packages/ocapn/src/client/ocapn.js:1092-1098`).

Endo-verdict: same
Endo-change: none on the wire: occurrence counting, opaque envelopes and
whole-message failure match. Endo's recursive single pass with commit-after-success
is an API difference from MSG-WALK-5 and MSG-WALK-6, not a change to which inputs
are accepted.

Ruling (2026-11-26, triaged against endojs/endo 04974c8 at the owner's request; where Endo and the drafts conflict the drafts win): decided — Endo does the same; the working choice stands.
