---
id: session-0024
kind: hole
about: [SES-NQ-1, SES-NQ-3, SES-HOOK-1, SES-NOT-1, SES-LSN-1]
found-by: adversary-code
class: contradiction
status: open
blocks: false
blocks-reason: the work is proportional to what the protocol makes the engine send; the bound is misstated, and whether to limit listeners is a policy the owner has not been asked for until now
evidence: [spec/holes/evidence/session/adv-nq-listen-amplification.test.ts.txt]
---
# SES-NQ-1 bounds the engine's time by the size of what it receives, but a peer can make it send, and so write, far more: n listeners on one large answer

SES-NQ-1: "The total time of all method calls and turns of one vat and
its sessions ... is O(N log N), where N is the total size of the received
operations and of the Values passed in, plus the number of calls and
turns." What the engine sends is not in N.

The input: a peer sends one `op:deliver` whose answer is fulfilled with a
Value of n elements (an object that returns its arguments, as the suite's
echo does), then n `op:listen` on that answer, each a few bytes. SES-NOT-1
notifies every listener with the Value, so the engine must emit n
operations of size n: n² in all, for O(n) received. The evidence check
measures a time ratio of 46 to 48 between n = 1000 and 8n (36 ms against
1.7 s), above the limit of 24 (run by the reviewer and again by the
coordinator, 2026-12-08).

Two things are mixed in it:

- **The bound cannot hold as stated.** With a Value that holds Refs of
  another session, SES-HOOK-1 calls the export hook once per occurrence per
  write, so the hook calls alone are n² (640,000 at n = 800). No
  implementation can meet a bound in received size only.
- **The code does more than it must** for a Value without Refs: it walks
  and rewrites the whole Value for every listener, where it could build the
  written form once. That is an improvement, not what the requirement, once
  corrected, would demand.

The underlying matter is the protocol's: `op:listen` lets a peer have a
value sent to it as many times as it asks, so n bytes of requests can cost
n² bytes of replies. The pinned draft sets no limit on listeners.

Choices:

1. State the bound in what is received and sent: N also counts the size of
   the operations the engine emits. The code as locked then meets it. The
   amplification stays, as the protocol has it.
2. As 1, and limit it: at most one notification per listener position, or
   a number of listeners per promise and session beyond which the session
   is aborted. The draft gives no such rule; a peer of another
   implementation that listens often would be cut off.
3. As 1, and write a Value without Refs once per resolution (the code
   improvement), which removes the engine's own n² and leaves the bytes.

## Resolution

Ruled: choice 1, no change to the engine and no limit on listeners. A
well-behaved peer listens once per promise and reuses the answer, as this
engine does (SES-SET-1). Open until the node's next revision corrects
SES-NQ-1 to count what the engine sends.
