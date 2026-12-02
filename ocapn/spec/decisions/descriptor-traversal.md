---
id: descriptor-traversal
kind: decision
status: decided
affects: [MSG-WALK-1, MSG-WALK-2, MSG-WALK-3, MSG-WALK-4, MSG-WALK-5, MSG-WALK-6]
sources: [upstream:captp-sending-handoff-give, upstream:captp-d05-handoff-gifter, upstream:captp-d05-op-gc-exports]
---
# Every descriptor-labelled record in a value is one reference, envelopes are not entered, and a malformed one fails the whole walk before any mapping

## Decision

`collectDescriptors` and `mapDescriptors` walk a value depth-first in
pre-order through lists, structs (each entry's key, then its value) and
records (the label, then the fields) (MSG-WALK-1). Every record reached whose
label is a Symbol naming one of the seven descriptor labels is a descriptor
occurrence, including one used as a struct key or a record label (TR4, TR6);
each occurrence counts separately, so a descriptor present k times yields k
occurrences (TR3) (MSG-WALK-2). An occurrence is parsed by `descFromSyrup` and
its children are not walked: a `desc:sig-envelope`, with the give or receive
it signs, is one occurrence (TR8). Any other record, a String-labelled
`desc:export` or a `desc:error` included, is an ordinary container (TR5,
TR7). A descriptor-labelled record that `descFromSyrup` rejects fails the whole
call with that error, and the first failure in walk order is thrown (MSG-WALK-3,
TR10 to TR12, TR19). `collectDescriptors` returns the occurrences in walk
order (MSG-WALK-4). `mapDescriptors` completes the walk and all its checks
before its first `fn` call, so `fn` is never called for a value that fails
(MSG-WALK-5). The walk uses an explicit stack bounded by `maxDepth`, up to
1000 levels without a stack overflow (MSG-WALK-6, O41, O42).

Reason: the session uses the occurrences to count references received, and
the pinned draft counts per send: "Each time a reference is sent, the count
MUST be incremented" (section `op:gc-exports`, upstream record
`captp-d05-op-gc-exports`). Counting every occurrence, wherever it sits,
means no position in a value can carry a reference the count misses; failing
on a malformed descriptor-labelled record means a reference cannot pass as
data. A signed give stands in for one third-party reference: "The signed
`desc:handoff-give` is used in any place that takes a Passable value (such as
`op:deliver` args) to represent the third-party Reference" (section "Sending
the `desc:handoff-give`", upstream record `captp-d05-handoff-gifter`), so the
envelope counts once and its contents are not separate references. Validating
before mapping means a session never applies part of a message's reference
changes for a message it then rejects. The draft does not say whether a
descriptor in a struct key or record label is a reference; this record
decides it.

Who observes it: the peer, through the reference counts its `op:gc-exports`
messages report. Endo at 04974c8 counts each descriptor it reads, reads a
`desc:sig-envelope` as one unit, commits counts only after the whole message
decodes, and aborts the session on a malformed descriptor; its struct keys
must be Strings and it rejects records with unknown labels, so it never sends
a descriptor as a key or label. For every message Endo sends, both sides
therefore count the same references.

## Alternatives

- **Treat a malformed descriptor-labelled record as data**: MSG-WALK-3
  changes and TR10 to TR12 and TR19 return results instead of throwing. A
  record such as `<desc:export -1>` would be passed through uncounted, while
  Endo at 04974c8 aborts the session on it, so the two sides would disagree
  on whether the message was valid.
- **Walk into envelopes**: MSG-WALK-2 changes and TR8 also yields the signed
  give. One handoff would be counted as two references.
- **Look for descriptors only outside struct keys and record labels**:
  MSG-WALK-1 changes, and TR4 and TR6 yield fewer occurrences. A descriptor
  placed in a key or label would carry a reference no count records.
- **Call `fn` during the walk**: MSG-WALK-5 changes. When a later occurrence
  is malformed, `fn` has already run for the earlier ones, and the session
  must undo reference changes for a message it rejects.
- **A recursive walk**: MSG-WALK-6 changes; a deeply nested value can
  overflow the stack, a failure the Contract excludes.
