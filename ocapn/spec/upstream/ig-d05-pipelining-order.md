---
id: ig-d05-pipelining-order
kind: upstream
source: ocapn:implementation-guide/Implementation Guide.md
section: Stage 4: promise pipelining
lines: 366-376
sha256: 23b101ec1df40f61a1f815e747c978e2751564b2a48a4ff13ede4d14577e8b79
affects: [ORD-E2E-1]
---
Non-normative anecdote: after delaying resolve-me-desc in favour of a later op:listen, "some messages are now arriving in a strange order", fixed by delaying the other messages too. At d05fd19.
