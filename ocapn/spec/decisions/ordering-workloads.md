---
id: ordering-workloads
kind: decision
status: convention
affects: [ORD-WL-1, ORD-WL-2, ORD-SEND-1, ORD-DLV-1]
sources: [upstream:captp-d05-promise-pipelining, upstream:captp-d05-op-deliver]
---
# Application behaviour is a fixed workload chosen by one constant

## Decision

The application (which vat sends which message on which reference, after
what, and what an object returns) is not protocol: it is the environment the
protocol is checked in. The `ordering` model takes one constant, `Workload`,
naming one of the workloads the node's table defines, and the model defines
`Vats`, `Objects`, `Home`, `Holds`, `Msgs` and `Prog` from it. Within a
workload, everything the protocol and the scheduler leave open is
nondeterministic: when each message is sent (after its precondition), every
interleaving of receipts and turns, and every choice the rules state as
"may". So each check is "over all interleavings, for this application
program", and the node says so in its bounds.

Why not constants for vats, objects and messages with a nondeterministic
application: a nondeterministic application (any vat sends on any reference
it holds, any object returns any reference) multiplies the state space by
the choices at every turn, while the scenarios of interest need particular
programs; and a program written in a cfg (functions as constants, by `<-`
substitution) would be transcribed by the property writer, outside the
model author's view. A table in the node is read by both.

Every workload is finite by construction (each message is sent once, and
every protocol message is caused by one), so no state constraint is needed.
The first nine workloads send answer-requesting messages only on references
to objects. Workload `bounceq` (added with the `op:flush` revision, with
`pingpong` and `pingpong3`; decision `ordering-flush-mechanics`) sends one on
a promise, which the host forwards by ORD-REF-6 (decision
`ordering-forward-answer-requests`).

Triage: convention — scope of the check, stated as bounds.

## Alternatives

- **Generic constants (`Vats`, `Objects`, `Msgs`, bounds) and a
  nondeterministic application**: more general checks, much larger state
  spaces; a candidate if the owner wants checks beyond the named workloads.
- **The program as a constant substituted from the property module**: the
  same programs, but transcribed by the property writer.
