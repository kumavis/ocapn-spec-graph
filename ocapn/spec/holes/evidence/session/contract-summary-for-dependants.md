# Text drafted for the session node's Contract, not applied

See hole `session-0004`. To be added to the Contract's prose, after the
**Resources** bullet, at the node's next revision.

- **For a unit that builds on this one.** A dependant sees this Contract
  and not the Requirements, so what it may rely on is repeated here; the
  requirements named are the definition.
  - *Export hook* (SES-HOOK-1). Before the engine writes on session S a
    Value that holds a live Ref r of another session T that has not ended,
    it calls `exportHook(r, T, S)` once for each such occurrence, in walk
    order, before any export position is allocated for the Value and before
    the operation that carries it is emitted on S. The descriptor returned
    is written in that occurrence's place. With no hook, or when it returns
    `undefined`, the Value cannot be written on S: the engine does what it
    does for an unpassable value and does not call the hook for the later
    occurrences.
  - *Import hook* (SES-HOOK-2). For each handoff descriptor in `args`
    received on S, in walk order, after the operation has passed its checks,
    the engine calls `importHook(d, S)` and puts the returned Value in the
    descriptor's place; with no hook, or when it returns `undefined`, the
    descriptor stays.
  - *Inside a hook* (SES-HOOK-3) the embedder may call `makeObject`,
    `makePromise`, `settlement`, `vat.sessions`, the properties and
    `bootstrap()` of every session, and `send` with a target whose End is a
    remote target of a session other than S. Such a `send` takes effect at
    once: an operation it emits on its session precedes there every
    operation emitted after the hook returns.
  - *Bootstrap methods* (SES-BOOT-2). A delivery to the bootstrap object of
    S whose first argument is not `symbol('fetch')` is handled by S's
    `bootstrapMethods` as a `Handler`, in a turn: its result fulfills the
    message's answer, and what it throws breaks it.
  - *One session per peer* (SES-HS-6). When a session's peer has passed the
    handshake checks, the engine aborts that session with
    `DUPLICATE_SESSION` if the vat already has an established session with
    the same peer. When the vat has a handshaking session it opened with an
    `expectedPeer` that is the same peer (a crossed connection), the engine
    aborts one of the two with `CROSSED_HELLOS`, the dialled one or the new
    one, by comparing public identifiers. An aborted session ends as
    `abort` ends it: its `onEnd` is called, and it leaves `vat.sessions`.
  - *Sessions* (SES-API-8, SES-HS-3). `vat.sessions` lists the sessions that
    have not ended, in the order opened. `onEstablished` is called once, as
    the last action of the `receive` that establishes the session;
    `bootstrap()` throws `NOT_ESTABLISHED` before that.
