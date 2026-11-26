---
id: args-stay-raw
kind: decision
status: convention
affects: [MSG-TYPE-1, MSG-REC-2, MSG-ENC-2, MSG-BYTES-1]
sources: [messages#D14]
---
# Message args stay raw Syrup values

## Decision

`args` is the very list object found in the input, neither copied, frozen nor
validated; passable-value encoding is a later node's job and only the traversal
functions look inside. Chosen by the messages author (D14).

Triage: convention — which unit decodes args is internal layering; no wire effect.

## Alternatives

- **Decode args into passable values in this unit**: MSG-TYPE-1, the args kind
  in MSG-REC-2, MSG-ENC-2 and MSG-BYTES-1 change, and messages would depend on
  the passable-value model. Not chosen.
