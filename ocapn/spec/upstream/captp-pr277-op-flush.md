---
id: captp-pr277-op-flush
kind: upstream
source: ocapn-pr277:draft-specifications/CapTP Specification.md
section: op:flush
lines: 756-779
sha256: 5efe8f80d3062aecd17a1836f49bf37537c8dc956a3d9ef2b84fd37f723d14a6
affects: [MSG-REC-1]
---
`<op:flush to-desc confirm-desc>`: to-desc "MUST be a `desc:export` which corresponds to a resolver on the remote side"; confirm-desc `<desc:import-object> | <desc:import-promise>` in the grammar comment, "MUST be a `desc:import` representing a resolver on the sender's side". The receiver creates a promise-resolver pair, fulfills to-desc with the promise and confirm-desc with the resolver. At ocapn/ocapn PR #277 head 054a400; absent at d05fd19.
