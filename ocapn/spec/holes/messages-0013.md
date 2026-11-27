---
id: messages-0013
kind: hole
about: [MSG-REC-1]
found-by: spec-author
class: clarification
status: resolved
evidence: []
---
# `op:flush` at PR #277: what the wire text leaves open

Adding `op:flush` (decision `op-flush-pr277`, upstream record
`captp-pr277-op-flush`) met three loose points in the PR's text at 054a400:

- `confirm-desc` "MUST be a `desc:import`", a label that does not exist,
  while the grammar comment lists `<desc:import-object> | <desc:import-promise>`;
  and it must represent "a resolver", which is an object. Readings: accept
  both import descriptors, or only `desc:import-object`. Input that tells them
  apart: `<op:flush <desc:export 0> <desc:import-promise 9007199254740991>>`
  (OP31).
- `to-desc` "corresponds to a resolver on the remote side": a shape rule
  (`desc:export`) and a semantic one (it names a resolver) in one sentence.
- The PR's typed field names are `to-desc` and `confirm-desc`; the typed
  names are this unit's choice.

## Resolution

Ruled by the coordinator (2026-11-27), recorded in decision `op-flush-pr277`:
`confirm` accepts both import descriptors on decode and encode (OP31; MF154
shows that a `desc:export` there is `BAD_FIELD_TYPE`); that `to` names a
resolver, and which import descriptor a sender emits, are session policy
(node D10, D22), so the codec checks only the `desc:export` label (MF151);
the field names are `to` and `confirm`. Node text: MSG-REC-1's `op:flush` row,
Contract `OpFlush`, D22.
