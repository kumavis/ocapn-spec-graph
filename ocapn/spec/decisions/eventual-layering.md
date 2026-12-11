---
id: eventual-layering
kind: decision
status: decided
affects: [session, peer]
sources: []
---
# A JavaScript program reaches remote objects through an eventual-send layer above the engine, specified so that it is the only part of the graph that knows JavaScript's programming model

## Decision

The runtime is built in layers. `session` (the engine of one vat) and `peer`
(connections, sturdyrefs, handoffs) know nothing of JavaScript promises,
`E()`, `Far` or garbage collection: their values are Syrup values and their
own `Ref`s, their turns are handed to the embedder, and a reference is held
until it is released explicitly. A separate unit above `peer`, the
eventual-send layer, gives a JavaScript program the programming model of
Endo's OCapN client: remote references as presences and promises, `E()`
sends with pipelining, `Far` objects, promises passed in arguments, a
promise listened to as soon as it is imported, and release when the program
drops a reference.

The eventual-send layer's node is written in two parts. Its surface part
states what a JavaScript program observes and what goes on the wire, in
terms of `E()`, `Far`, promises and wire operations only, without naming
the engine; an implementation of the same surface without an intermediate
engine, as Endo's client is built, could be checked against those
requirements. Its second part states how this implementation uses the
engine's and the peer's contracts.

So no unit below the layer is changed for JavaScript's sake, and a request
for an implementation in another language takes the units below the layer
and is not touched by `E()`, `HandledPromise` or `FinalizationRegistry`.

Not decided here: lifting the protocol rules out of `session` and `peer`
into nodes that name no language, with a relation in the method by which an
implementation's node says which of them it implements. That is the step
the coordinator proposed for when a second implementation is asked for.

Reason: the owner asked to keep the layer and to preserve the layering,
"with enough clean separation that if we ask for a rust implementation its
not affected by the E/HandledPromise stuff", and may later want an
implementation "like endojs ocapn" that has no intermediate layer.

## Alternatives

- **Give the engine JavaScript promises and `E()` directly**: one unit
  fewer; every other language's engine would have to leave out part of the
  node.
- **Lift the protocol rules into language-free nodes now**: the separation
  is complete before a second implementation exists, at the cost of
  rewriting `session` and `peer` and their checks now.
