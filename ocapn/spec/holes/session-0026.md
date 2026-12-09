---
id: session-0026
kind: hole
about: [SES-SET-1, SES-SET-2, SES-FL-3, SES-FL-5, SES-SND-3]
found-by: implementer
class: clarification
status: open
evidence: []
---
# With flushing on, an answer whose promise was shortened is reported pending until the application asks for it

Reported by the implementer of the peer's fourth generation (2026-12-08)
as answers "still pending at quiescence" in three families of PEER-ORD-1,
and read by it as a cycle. Reproduced by the coordinator on the generated
units with the replay harness, in the model's own workloads: with flushing
on, the asker's answer for `x` is pending at quiescence in 100 of 100 runs
of `pingpong` and of `pingpong3`, and in 84 of 100 of the four-vat
scenario; with flushing off, in none. Every message is delivered in both
cases, in order.

It is not a cycle and nothing is lost. A question learns its resolution
through its resolver (SES-SND-3). When the Shortener flushes that resolver
in place of notifying it (SES-FL-1), the asker's promise is fulfilled with
a new local promise (SES-FL-3), and the flush response resolves that one
to End of the Shortener's target taken in that turn, which can be a
pending promise of the Shortener (SES-FL-5). The asker's answer then ends
at an import-promise that nothing listens to. `settlement` reports it
pending. Once the application calls `whenSettled` on the answer, the
engine sends `op:listen` (SES-SET-1) and the answer settles: after
`whenSettled` and a second run to quiescence no answer was still pending
in 300 of 300 runs of each of the three workloads, and every callback
fired (`replay/answers.test.ts` pins both halves).

What a caller sees: with flushing off, `settlement(q)` of a question
becomes fulfilled without the application having asked; with flushing on,
it can stay pending for ever unless the application calls `whenSettled`.
An application that polls `settlement` and never calls `whenSettled` waits
without end. The node says how each is reached and does not say that
`settlement` does not listen, nor that the two settings differ here.

Choices:

1. Say it: `settlement` never causes a listen; to learn a resolution the
   application calls `whenSettled`. No code changes.
2. Have the engine listen by itself when a question's promise comes to end
   at a remote promise through a flush response, as its resolver did for
   it before: one more `op:listen` per shortened answer, and `settlement`
   behaves the same with and without flushing. The ordering model's
   `Listen` is an application's choice (ORD-LSN-1), so this adds a rule
   the model would have to carry.

## Resolution

Ruled: choice 1, no change to the engine. Listening on a promise as soon
as it is imported is the business of the layer above the engine (the
sketch `research/eventual-spike/` does it with one `whenSettled` call per
imported promise). Open until the node's next revision says that
`settlement` never causes a listen.
