# [Promise Shortening](#promise-shortening)

When a promise is fulfilled with a reference that a peer holding the promise would reach by a different
path (a promise or an object on another peer, including one hosted by the holding peer itself), the path
that messages sent to the promise take changes. Where this removes a layer of indirection, the promise is
said to be "shortened". Extra steps must be taken beyond ordinary reference passing so that messages a
peer sends to the promise before the path changes and messages it sends after it reach the eventual
target in the order they were sent.

Promise shortening involves peers with the following roles:
- **Holder**: The peer holding a reference to a promise hosted by the Shortener.
- **Shortener**: The peer hosting a promise that wishes to pass a shorter reference to the Holder.
- **Terminator**: The peer hosting the promise or object that the Shortener will be passing to the Holder.

**Note**: It is possible for the Holder and the Terminator to be the same peer. The same algorithm applies
in that case as it does when the Holder and Terminator are separate peers.
**Note**: A Terminator may also play the role of Shortener for a yet-shorter promise on another peer.
In that case the Shortener of the prior shortening also plays the role of Holder for the further shortening.
**Note**: A peer may hold several of these roles at once, for different promises. Each rule below applies
to every role the peer holds.
**Note**: In the concurrent case described below, the reference a Shortener passes may be a promise it
hosts itself. No Terminator is involved in that step.

## Promise shortening from the Shortener's perspective

When a Shortener becomes aware that a promise it is sharing to a Holder has been fulfilled with a promise
or an object on another peer (which could be the Holder), and it would notify the listener's resolver for
the Shortener's promise with that reference, the Shortener instead sends the Holder an
[`op:flush`](#opflush) message targeting that resolver. If the promise was fulfilled with a promise, the
Shortener MAY instead leave the listener waiting until that promise settles, which it learns as any
holder of a promise does, by listening on it. This paragraph then applies to what the promise settled
to. A promise fulfilled with a
promise or an object hosted by the Shortener itself keeps the Holder's path through the Shortener and does
not require an [`op:flush`](#opflush).

While waiting for a response to the [`op:flush`](#opflush) message, the Shortener MUST continue to handle
any [promise pipelining](#promise-pipelining) messages received from the Holder for the promise being
shortened exactly as it handles any other message sent to that promise. It sends them on toward what the
promise was fulfilled with, unless it has itself answered an [`op:flush`](#opflush) for that reference: they
then wait at its new local promise (see **Important** below).

The response from the Holder will contain a reference to a new resolver. When the Shortener handles the
response, it fulfills the new resolver, in the same step and without waiting for anything else, with the
reference at the current end of its chain. The end of the chain is found by starting from the promise
being shortened and following what each promise was fulfilled with, for as long as that is a promise the
Shortener hosts that has itself been fulfilled. It is the first reference reached that is a promise the
Shortener hosts and that is still unresolved, an object the Shortener hosts, or a reference on another
peer. This is the shorter reference the [`op:flush`](#opflush) was sent for, unless the Shortener has
answered an [`op:flush`](#opflush) for that reference since (see below). If the reference is hosted by
neither the Holder nor the Shortener, this will involve a [Third Party Handoff](#third-party-handoffs).
The Shortener does not send another [`op:flush`](#opflush) for this fulfillment.

**Important**: It is possible that while waiting for a response to the [`op:flush`](#opflush) message it
sent to the Holder, the Shortener receives an [`op:flush`](#opflush) message of its own, from a second
Shortener, for the promise it is shortening to. The first Shortener is then the second Shortener's Holder
and handles that message as any Holder does (see below). In particular:

- It MUST send its response to the second Shortener at once. It MUST NOT wait for the response from its
  own Holder first.
- From the moment it has sent that response, every message it would send to the second Shortener's
  promise waits at the new local promise it created, in the order it handles them. This includes
  messages it receives from its own Holder. The first Shortener MUST NOT forward its Holder's messages to
  the second Shortener.
- When the response from its own Holder arrives, the first Shortener fulfills the Holder's new resolver
  with the reference at the current end of its chain. If its new local promise is still unresolved, that
  is the new local promise. The Holder then keeps sending through the first Shortener, and its messages
  wait there in the order they arrive. If the new local promise has been fulfilled since, the end of the
  chain is found from what that promise was fulfilled with, as above. The first Shortener MUST NOT pass the second Shortener's
  promise, nor any reference that lies beyond a promise at which messages it has received may still be
  waiting.

When the first Shortener's new local promise is later fulfilled with a reference the Holder would reach by
a different path, that promise is shortened toward the Holder like any other, by a further
[`op:flush`](#opflush), provided the Holder listens on it. A Holder that does not listen keeps its path
through the first Shortener. Message order is the same either way.

## Promise shortening from the Holder's perspective

When a peer receives an [`op:flush`](#opflush) message, it acts as the Holder, whatever
[`op:flush`](#opflush) messages of its own are outstanding. It creates a new
[promise-resolver pair](#promise-objects), fulfills the target resolver of the [`op:flush`](#opflush) with
the new promise, and then sends the new resolver to the resolver specified in the Shortener's
[`op:flush`](#opflush) message. It MUST NOT wait for any other peer before sending that response.

As the new promise is a local promise, this prevents any further [promise pipelining](#promise-pipelining)
messages being sent through the flushed promise to the Shortener. This holds for every message the Holder
would send to that promise, in every role it holds: after the Holder has sent its response, it MUST NOT
send any further message to the Shortener addressed to the flushed promise, whether the message is its own
or one it is forwarding for another peer. All such messages wait at the new local promise, in the order
the Holder handles them. The Shortener relies on this: when the response arrives, every message the Holder
sent to the flushed promise has arrived before it.

Later, when the Shortener fulfills the new resolver with a reference, any messages waiting at the new
promise are [promise pipelined](#promise-pipelining) on that reference, in order. The reference may be a
promise hosted by the Shortener itself (see the **Important** paragraph above). The Holder then sends
through the Shortener, and the promise may be shortened again later.

## [`op:flush`](#opflush)

This operation is used during [promise shortening](#promise-shortening) to
preserve message ordering.

```
<op:flush   to-desc             ;; <desc:export>
            confirm-desc>       ;; <desc:import-object> | <desc:import-promise>
```

### Sending

`to-desc` MUST be a `desc:export` which corresponds to a resolver on the remote side.

`confirm-desc` MUST be a `desc:import` representing a resolver on the sender's side
that will receive the flush confirmation containing a new resolver to send the
shortened promise reference.

### Receiving

Upon receiving the `op:flush` message, create a new [promise-resolver pair](#promise-objects). Fulfill the
target resolver at `to-desc` with the new promise and fulfill the remote resolver at `confirm-desc` with
the new resolver. Do this without waiting for the response to any `op:flush` the receiver has sent itself.
After doing so, the receiver MUST NOT send the sender any further message addressed to the promise whose
resolver was `to-desc` (see [Promise Shortening](#promise-shortening)).
