# Sources for the proposal: what the pull request's authors and reviewers wrote

Collected on 2026-12-07 from the public pages of `ocapn/ocapn` pull request
277 and issue 11, by an agent that could quote at most 125 characters at a
time from them. **[Q]** marks exact quoted text; **[P]** marks a close
paraphrase. The specification texts and the diff are quoted from git and are
exact.

## The rule before 17 August 2026 (commit `d4b4290`), removed by `7db1e2f`

> **Important**: It is possible that while waiting for a response to the
> `op:flush` message the Shortener sent to the Holder, the Shortener becomes
> aware of a yet-shorter promise by receiving its own `op:flush` message. In
> that case the Shortener MUST wait until it receives the yet-shorter promise
> and then pass *that* promise to the original Holder rather than the promise
> it originally intended to.

## The rule from 17 August 2026 (commit `7db1e2f`, "Remove inability to detect cycles"; wording as at the head, `054a400`)

> **Important**: It is possible that while waiting for a response to the
> `op:flush` message the Shortener sent to the Holder, the Shortener becomes
> aware of a yet-shorter promise on a second Shortener by receiving its own
> `op:flush` message. In that case the first Shortener MUST continue to forward
> any messages from the Holder to the second Shortener until the first
> Shortener receives the flush response from the Holder. Upon receiving the
> flush response from the Holder, the first Shortener MUST pass the reference
> to the second Shortener, even if it has access to an even shorter promise.
>
> While the first Shortener still forwards messages from the Holder to the
> second Shortener during flushing, the first Shortener MUST still prevent any
> other messages from being sent through to the second Shortener.

The Holder's side is unchanged by `7db1e2f`: on `op:flush` the Holder
"creates a new promise-resolver pair and fulfills the target resolver of the
`op:flush` with the new promise. As the new promise is a local promise, this
prevents any further promise pipelining messages being sent through this
promise to the Shortener. The Holder then sends the new resolver to the
resolver specified in the Shortener's `op:flush` message."

## Issue 11, comment 4608367438, kumavis, 2026-06-03

- [Q] "a 4 party race in (some version of) op:flush, involving concurrent shortenings"
- [Q] "I think this case shows that for op:flush simultaneous shortenings MUST be joined (not just an optimization)."
- [P] A model linked from the comment fails to make sure B–C is flushed
  through the handoff, because messages travel over B–D. In a TLA+ trace the
  A–C shortening partly resolved to C; it should have joined the shortenings
  and resolved to D, which would have fixed that case.

## Pull request 277, comment 5024550480, tsyesika, 2026-07-20

Out-of-order worry (the Shortener–Terminator link is slow):
1. [Q] "The Shortener sends their op:flush to the Holder"
2. [Q] "The Holder sends a message to the Shortener for the unresolved promise."
3. [Q] "The Holder receives the flush and replies with their resolver to confirm-desc."
4. [Q] "The Shortener receives the message for the promise and forwards it to the Terminator (slow)"
5. [Q] "The Shortener gets the confirm-desc message and does the handoff to the promise on the Terminator."
6. [Q] "The Holder gets the handoff and makes a new connection to the Terminator getting the promise on that peer."
7. [Q] "The Holder sends a message to the Terminator."
8. [Q] "The Terminator receives the message sent in step 7."
9. [Q] "The Terminator receives the forwarded message from step 4."

Deadlock, about the rule before 17 August:
- [Q] "Which I think might cause a dining philosophers problem if a certain set of conditions are met"
- [Q] "if you create a loop with three peers where each has sent their op:flush"
- [P] Each peer then reads the `op:flush` from the next peer, so each waits for
  the next to respond, and all wait on each other.

## Pull request 277, RidleyWrites, 2026-07-21

Comment 5029658929, on the out-of-order worry:
- [Q] "the deposit-gift MUST arrive at the Terminator after any messages that were forwarded by the Shortener"
- [Q] "because of the FIFO connection between peers."
- [P] So the Holder may send messages on its handoff-withdraw promise, but that
  promise is not connected to the handed-off promise until the Terminator has
  processed all forwarded messages.

Comment 5029676680, on the wait of the rule before 17 August:
- [Q] "I will think more about this, but the feature in question was necessary in order to guarantee the message order."
- [Q] "Otherwise this algorithm does not work."
- [P] It credits kumavis with working this out (issue 11, comment 4608367438).

Comment 5034993113, the cycle in two parties:
- [Q] "Unfortunately I failed to consider cycle scenarios."
1. [Q] "Alice has p1/r1 and Bob has p2/r2"
2. [Q] "Alice shares p1 with Bob"
3. [Q] "Bob shares p2 with Alice"
4. [Q] "Concurrently, Alice shortens p1 to p2 and Bob shortens p2 to p1"
   - [Q] "Alice and Bob concurrently send each other op:flush"
   - [Q] "Both Alice and Bob can't respond to the flush they receive" [P] because
     each is still waiting for a reply to the flush it sent.

## Issue 11, comment 5040928304, RidleyWrites, 2026-07-22

- [Q] "It is possible to construct a cycle by which all of the included promises will wait forever"
- [Q] "I know both the Goblins implementation and my implementation check for cycles" [P] and the shortener-initiated approach stops the cycle from being caught.
- [Q] "the wait is necessary in order to preserve message order in certain 4+ party cases."
- [Q] "I believe it to be possible to adjust the shortener-initiated approach so that it could still preserve message order and properly detect cycles."

## 2026-08-17, RidleyWrites

- Issue 11, comment 5319032057: [Q] "In the end I found an adjustment for the shortener-initiated approach that permits proper cycle detection"
- Pull request 277, comment 5319007120: [Q] "removes the previous cycle issue while still preserving message order even in 4+ party cases"
- Neither comment explains why the adjusted rule preserves message order or
  how a cycle is detected; no page fetched does.

## Review of the adjusted rule, 2026-08-25 to 2026-09-09

- tsyesika, approving: [Q] "I don't think it has the same cycle issues if I'm thinking about this right."
- tsyesika, inline: [Q] "I suspect you must pass the reference to the current closest promise you have access to on resolution?"
- RidleyWrites, reply (discussion_r3853906286), with Alice, Bob, Carol and Derek:
  - [P] Bob sends a flush to Alice to start shortening to Carol's promise.
  - [Q] "Bob MUST always complete that shortening with the promise on Carol regardless of whether Bob receives a flush from Carol during that time."
  - [Q] "If he does not, then our message guarantees are broken."
  - [P] Carol sends Bob a flush to start shortening to Derek's promise. Bob may
    complete the shortening with Derek's promise only if it receives that
    promise before it sends its flush to Alice:
    [Q] "then and only then can Bob complete the shortening with the promise on Derek."

## An unanswered question, 2026-07-10, RidleyWrites (comment 4936338155)

- [Q] "Is flushing also necessary when fulfilling a promise with an object on another peer?"
- No reply appears on the page, and no commit addresses it.
