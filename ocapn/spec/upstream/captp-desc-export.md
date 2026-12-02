---
id: captp-desc-export
kind: upstream
source: ocapn:draft-specifications/CapTP Specification.md
section: desc:export
lines: 902-915
sha256: 3774fe4d56d51942142208b2b7c5401937a4bdaec00626f0868c5edcf38c217f
affects: [MSG-REC-1, MSG-TYPE-2, MSG-WALK-2]
---
`<desc:export position>` refers to an object imported in the session the
message is sent to (by `desc:import-object` or `desc:import-promise`); "The
position MUST be the positive integer provided in the import descriptor." A
reference from a different session is sent by Third Party Handoffs.
