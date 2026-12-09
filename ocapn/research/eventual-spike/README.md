# Sketch: `E()` and HandledPromise over the low-level runtime

Not a unit and not generated: a hand-written sketch, made on 2026-12-09 to
answer the owner's question of whether an eventual-send interface like the
one in endojs/ocapn can be layered on the engine. It can. `eventual.ts`
(about 150 lines) puts `@endo/eventual-send` and `@endo/pass-style` on top
of `gen/session` and `gen/peer` without changing either.

```
npm install        # in this folder; it is not part of the workspace
npm run demo       # node --expose-gc demo.ts
```

## What the layer does

| Concern | In the sketch | What it uses of the engine |
|---|---|---|
| Sending | `E(x).method(a, b)` sends `['method a b]` and returns a JS promise; `E(x)(a)` sends `[a]`; send-only forms ask for no answer | `vat.send(ref, args, { answer })` |
| Pipelining | the JS promise of a result is a HandledPromise whose handler sends to the engine's promise Ref | sending to a `question` or `import-promise` Ref |
| Promises arriving | an imported promise becomes a JS promise and is listened to at once | `vat.whenSettled(ref, …)`, which sends the one `op:listen` |
| Promises leaving | a JS promise passed as an argument becomes a local engine promise, resolved when the JS one settles | `vat.makePromise`, `vat.resolve`, `vat.breakPromise` |
| Objects leaving | a `Far` object is exported the first time it is passed; a message `['method …]` calls the method | `vat.makeObject(handler)` |
| Objects arriving | an imported object becomes a presence, the same one while it is alive | Ref identity (SES-IMP-2) |
| Release | a presence or promise the program drops is released | `FinalizationRegistry` → `vat.release(ref)` |
| Turns | the engine's turns run in order in a microtask | `enqueue` |
| Values | arrays, plain records, `undefined`, `Error`, atoms | lists, structs, `<void>`, `<desc:error>` |

The demo's seven cases all pass on the generated units: a call, pipelining,
a callback, a promise as an argument (the `op:listen` goes out by itself),
a throwing handler, a handoff to a third peer, and release after garbage
collection (`op:gc-exports` and `op:gc-answers` appear on the wire).

## What the sketch found

- **The Endo packages need the SES environment.** `@endo/eventual-send`
  reads a global `assert`, and `@endo/pass-style` needs `harden`: the demo
  runs `lockdown()` from `ses` first. Decision `endo-pass-style-runtime`
  names two packages as the exception to the no-dependencies constraint; in
  practice `ses` comes with them. The generated units run under lockdown
  unchanged.
- **The engine needed no change.** In particular it does not have to listen
  by itself on imported promises (hole `session-0026`): the layer asks as
  soon as it wraps one.
- **A method call is a convention, not protocol.** The sketch sends the
  method name as a leading Symbol and treats a message without one as a
  call of the object itself. Whatever endojs/ocapn and Goblins do must be
  matched exactly for the two to talk; the sketch did not check it.

## What a real unit would have to decide

- The method-call convention above, and `E.get`.
- The passable types the sketch leaves out: `null`, byte arrays (pass-style
  wants an immutable ArrayBuffer, the engine has `Uint8Array`), tagged
  values, floats against integers, symbols that are not registered, and
  what of an `Error` crosses (the engine sends the message only).
- Objects the layer exports are held for ever (`localOf`); the engine tells
  nobody when the peer has collected an export, so dropping them needs a
  hook the session Contract does not have.
- Release timing: finalizers run when the collector likes, so
  `op:gc-exports` is sent late and in bursts.
- When turns run: the sketch drains them in a microtask after each event;
  a handler's own `E()` sends go out after the whole batch.
- `op:get`, `op:index`, `op:untag`, which the engine answers as
  unsupported.
