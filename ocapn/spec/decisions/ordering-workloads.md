---
id: ordering-workloads
kind: decision
status: convention
affects: [ORD-WL-1, ORD-WL-2, ORD-SEND-1, ORD-DLV-1]
sources: [upstream:captp-d05-promise-pipelining, upstream:captp-d05-op-deliver]
---
# The application is a fixed program, one of the twelve workloads of ORD-WL-1, named by the constant `Workload`

## Decision

The application (which vat sends which message on which reference, after
what, and what each object's turn returns) is the environment the protocol
is checked in, not protocol. The model takes one constant, `Workload`,
naming one of the twelve programs of the node's table `WL` (ORD-WL-1), and
defines `Vats`, `Home`, `Objects`, `Holds`, `Prog` and `Msgs` from it; the
initial state follows from the same entry (ORD-WL-2). A message is sent once,
by its sender's application turn when its precondition (`after`) holds
(ORD-SEND-1), or by the delivery turn of the message it follows (ORD-DLV-1),
and an object's turn returns exactly the reference `Prog[m].result`.

Within a workload, everything the protocol and the scheduler leave open is
nondeterministic: when each message is sent once its precondition holds,
every interleaving of receipts and turns, and every option the rules state
with "may". Each check is therefore "over all interleavings, for this
application program", and every result in the node holds only for the
workloads it names.

Every workload is finite by construction (each workload message is sent
once, and every protocol message is caused by one), so no state constraint
is used. In every workload but `bounceq`, every answer-requesting message is
sent on a reference to an object; `bounceq` sends one on a promise, which
the host forwards by ORD-REF-6 (decision `ordering-forward-answer-requests`).

Reason. A nondeterministic application (any vat sends on any reference it
holds, any object returns any reference) multiplies the state space by those
choices at every turn, while each scenario of interest needs one particular
program (Scenario A needs three vats and a handoff, Scenario B two vats and a
resolution to the sender's own object). A program written in a cfg, as
functions substituted for constants, would be transcribed by whoever writes
the properties, outside the model author's view; a table in the node is read
by both, so the model and the checks run the same programs.

## Alternatives

- **Generic constants (`Vats`, `Objects`, `Msgs`, bounds) and a
  nondeterministic application**: ORD-WL-1, ORD-WL-2, ORD-SEND-1 and
  ORD-DLV-1 change, and the cfgs gain bounds and a state constraint. The
  checks cover more programs, at state spaces far larger than the twelve
  fixed ones.
- **The program as a constant substituted from the property module**: the
  same programs, but transcribed by the property writer, so the model and
  the checks can disagree on what is run.
