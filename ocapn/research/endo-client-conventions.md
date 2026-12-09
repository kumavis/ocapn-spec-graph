# Endo's OCapN client: the conventions an eventual-send layer must match

Source: endojs/endo at commit `04974c806dcc8617feb3a1fc8ca3eaf20ed2d3b6`
(2026-11-25), read as data and not run. Every citation below is
`packages/...:<line>` at that commit.

The default branch (`master`) head is
`2f13f862e8e0365a320ce28b7e9a7bc3943c21ce` (2026-12-07T19:44:48-08:00). The 13
commits between the two change, in `packages/ocapn`, `eventual-send`,
`pass-style`, `marshal`, `harden`, `bytes`, `immutable-arraybuffer`,
`syrup-frame`, `stream`, `promise-kit`, `nat` and `errors`, only
`SECURITY.md` files, two `CHANGELOG.md` files, `marshal/README.md` and the
version fields of two `package.json` files. No source file differs, so every
statement below holds at both commits.

The client is `@endo/ocapn` (`packages/ocapn`). It uses `@endo/eventual-send`
for `E()` and `HandledPromise`, `@endo/pass-style` and `@endo/marshal` for
`passStyleOf`, `Far` and `Remotable`, and `@endo/bytes` with
`@endo/immutable-arraybuffer` for byte arrays. It does not use
`packages/captp`, which is a separate JSON-based CapTP.

"The sketch" is `ocapn/research/eventual-spike/eventual.ts`. "The engine" and
"the peer" are the `session` and `peer` nodes of this project.

## a. Sending and dispatching

**A method call.** `E(x).method(a, b)` reaches the remote handler's
`applyMethod`, which refuses any property that is not a string and sends the
method name as a selector in front of the arguments:

```
packages/ocapn/src/client/ocapn.js:426  if (typeof prop !== 'string') {
packages/ocapn/src/client/ocapn.js:427    throw new Error('OCapN APPLY METHOD: Property must be a string');
packages/ocapn/src/client/ocapn.js:429  const methodSelector = makeSelector(prop);
packages/ocapn/src/client/ocapn.js:430  return sendDeliver([methodSelector, ...args], externalAnswerPromise);
```

`makeSelector` refuses names starting with `@@` and otherwise returns
`passableSymbolForName(name)`, which is `Symbol.for(name)` for such names
(`packages/ocapn/src/selector.js:9-15`, `packages/pass-style/src/symbol.js:99-116`).
On the wire the selector is a Syrup symbol (`packages/ocapn/src/codecs/passable.js:53-62`).
So `E(x).method(a, b)` sends `args` = `['method a b]`.

**A plain call.** `E(x)(a, b)` reaches `applyFunction`, which sends the
arguments unchanged: `return sendDeliver(args, externalAnswerPromise);`
(`packages/ocapn/src/client/ocapn.js:407-413`). So `args` = `[a b]`.

**Answers.** Both forms take a new answer position and a new local resolver,
and send both:

```
packages/ocapn/src/client/ocapn.js:316-327
  const { internalPromise, position: answerPosition, resolver: resolveMeDesc }
    = takeNextRemoteAnswer(externalAnswerPromise);
  send({ type: 'op:deliver', to: targetGetter(), args: harden(args),
         answerPosition, resolveMeDesc });
```

Answer positions count from 0 per session and are never reused
(`packages/ocapn/src/client/ref-kit.js:234`, `:354-355`). The resolver is a
`Far('OcapnResolver', { fulfill, break })` (`ref-kit.js:219-231`), written as
`desc:import-object` at a new export position (`packages/ocapn/src/codecs/descriptors.js:298-308`).

**Send-only.** `E.sendOnly(x).m(...)` and `E.sendOnly(x)(...)` send
`answerPosition: false, resolveMeDesc: false`
(`packages/ocapn/src/client/ocapn.js:335-343`, `:414-420`, `:432-442`).

**Dispatch of a received `op:deliver`.** The target is awaited; it must have
pass-style `remotable`. For a local target of `typeof` `'object'` the first
argument names the method, as a selector or as a string; anything else is
called as a function with all arguments:

```
packages/ocapn/src/client/ocapn.js:747  const resolvedTarget = await Promise.resolve(to);
packages/ocapn/src/client/ocapn.js:750  if (passStyle !== 'remotable') { throw ... }
packages/ocapn/src/client/ocapn.js:760  if (isLocal && targetType === 'object' && resolvedTarget !== null) {
packages/ocapn/src/client/ocapn.js:761    const [methodName, ...methodArgs] = args;
packages/ocapn/src/client/ocapn.js:762    // Coerce selector to string for method name. Note: This is a deviation from the spec.
packages/ocapn/src/client/ocapn.js:763-766  typeof methodName === 'string' ? methodName : getSelectorName(methodName);
packages/ocapn/src/client/ocapn.js:767    return HandledPromise.applyMethod(resolvedTarget, methodNameString, methodArgs);
packages/ocapn/src/client/ocapn.js:773    return HandledPromise.applyFunction(resolvedTarget, args);
```

So a `Far` object (an object) receives every message as a method call; a
`Far` function receives every message as a call with all arguments, a leading
selector included; a target that resolved to a remote presence gets the
arguments forwarded unchanged. A missing method fails with eventual-send's
`target has no method ...` (`packages/eventual-send/src/local.js:114-121`),
which breaks the answer. A first argument that is neither a string nor a
passable symbol makes `getSelectorName` throw (`selector.js:23-28`), which also
breaks the answer.

**Results.** If `answerPosition` is not `false`, a local answer promise is
registered there and settled from the delivery (`ocapn.js:797-803`,
`ref-kit.js:423-432`). If `resolveMeDesc` is not `false`, the delivery's
promise is awaited and the result sent to the resolver with
`E.sendOnly(resolveMeDesc).fulfill(val)` or `.break(reason)`
(`ocapn.js:777-788`, `:805-806`): an `op:deliver` of `['fulfill val]` or
`['break reason]` with `false`, `false`. A delivery that fails without a
resolver is only logged (`ocapn.js:807-814`).

**`E.get`.** `E.get(x).p` calls `HandledPromise.get(x, p)`
(`packages/eventual-send/src/E.js:164-168`), which reaches the handler's
`get`. A property that is not a string is refused locally. Otherwise a
question is taken and either `op:index` (for a property of decimal digits
without a leading zero) or `op:get` is sent, followed at once by an `op:listen`
on the question's answer with the question's resolver:

```
packages/ocapn/src/client/ocapn.js:379-386  if (/^(0|[1-9][0-9]*)$/.test(prop)) { send({ type: 'op:index', receiverDesc, index: BigInt(prop), answerPosition }) }
packages/ocapn/src/client/ocapn.js:389-394  send({ type: 'op:get', receiverDesc: targetGetter(), fieldName: prop, answerPosition })
packages/ocapn/src/client/ocapn.js:398-403  send({ type: 'op:listen', to: answerPromise, resolveMeDesc, wantsPartial: false })
```

The handler has no `getSendOnly`, so `E.sendOnly(x).p` falls back to `get`
(`packages/eventual-send/src/handled-promise.js:150-155`).

## b. Passable values and Syrup

The writer picks a codec by `passStyleOf` (extended with `sturdyref` and the
two signed handoff envelopes, `packages/ocapn/src/codecs/ocapn-pass-style.js:19-45`);
the reader picks one by the Syrup type and, for records, by label
(`passable.js:180-218`, `packages/ocapn/src/syrup/codec.js:581-635`,
`:649-710`). A Syrup value outside these tables, a record with any other label
included, is a decode error.

The last column compares with the project: decision
`unattested-passable-encodings` (U), decision `native-js-symbols` (S), the
`syrup` node (SYRUP-...), and the sketch.

| Passable | Endo writes / reads | Citation | Project and sketch |
|---|---|---|---|
| `undefined` | `<void>`, no fields | `passable.js:27-38`, `:197` | Same as U and the sketch. |
| `null` | `<null>`, no fields | `passable.js:40-51`, `:198` | Same as U. The sketch: not handled (`toEngine` throws on `null`). |
| boolean | `t` / `f` | `passable.js:67`, `:199` | Same. |
| bigint | Syrup integer | `passable.js:68`, `:203` | Same (SYRUP-ENC-2); the sketch passes it through: same. |
| number | float64 `D`, always, even for integral numbers; NaN canonical | `passable.js:69`, `:200`; `syrup/encode.js:104-108` | Same (SYRUP-ENC-3, SYRUP-ENC-4); the sketch: same. |
| string | Syrup string | `passable.js:70`, `:201` | Same. |
| symbol | Syrup symbol named `nameForPassableSymbol(sym)`; refused if the name starts with `@@`, so well-known symbols and registered symbols whose name starts with `@@` cannot be sent. Read: `Symbol.for(name)`; a name starting with `@@` is a decode error | `passable.js:53-62`, `:165`; `selector.js:9-15`, `:23-40`; `pass-style/src/symbol.js:65-74` | Different from S: the project encodes and decodes names starting with `@@` as ordinary registered symbols. The sketch sends any registered symbol, so a symbol named `@@x` reaches Endo and fails its decode. |
| byte array | pass-style `byteArray`, an immutable `ArrayBuffer`; Syrup bytestring; read as an immutable `ArrayBuffer` | `passable.js:72`, `:204`; `pass-style/src/byteArray.js:56-63`; `syrup/codec.js:97-101` | Wire form same. The sketch: not handled as a passable; it passes a `Uint8Array`, which pass-style does not accept, and hands one out on receipt. |
| copyArray | Syrup list | `passable.js:95-99`, `:209` | Same. |
| copyRecord | Syrup dictionary with string keys. Keys are written in JS string order (`keys.sort()`), and a dictionary is read only if its keys are strings, unique and in JS string order | `codecs/subtypes.js:112-159`, lines `124`, `125-136`, `148-149` | **Different.** The project writes and requires the Syrup canonical order, ascending bytes of the encoded key (SYRUP-ENC-11, SYRUP-DEC-14), so the length prefix sorts first: `{to, amount}` is `2"to` before `6"amount` in the project and `amount` before `to` in Endo. Each side rejects the other's dictionary whenever the two orders differ. Endo's generic Syrup codec uses the canonical order (`syrup/js-representation.js:202-212`, `:232-242`); its OCapN struct codec does not. The sketch builds a struct of `Object.entries`, which the syrup unit sorts canonically. |
| tagged | `<desc:tagged 'tag payload>`, tag a Syrup symbol, payload any passable | `passable.js:102-120`, `:207` | Same as U. The sketch: not handled (`toEngine` throws "cannot pass a tagged"; a received one becomes `{ label, fields }`). |
| error | `<desc:error message>`: only `message` crosses; read as `Error(message)` with `stack` deleted and hardened | `passable.js:128-141`, `:205` | Same as U and SES-OBJ-2. The sketch: same on the wire (it keeps the local stack of the new Error). |
| remotable | local: `desc:import-object e`, export positions from 1, shared by objects and promises; imported: `desc:export k`; imported from a third peer: a handoff give | `ref-kit.js:120-132`, `:443-487`; `descriptors.js:340-360`; `codecs/util.js:198-228` | Same as SES-EXP-1, SES-EXP-2 and PEER-GIVE-1. The sketch: same. |
| promise | local: `desc:import-promise e` at a new position; imported: `desc:export k`; a question: `desc:answer n`; a local answer is re-exported as a new `desc:import-promise` | `descriptors.js:352-358`; `captp/ocapn-tables.js:27-38` | Same as the engine. The sketch: different for the promise `E()` returns, see c. |
| sturdyref | a tagged `'ocapn-sturdyref'` with payload `undefined`, recognised by identity, written `<ocapn-sturdyref peer swiss>` and read from that record in any passable position | `client/sturdyrefs.js:15-16`, `:34-36`, `:101-107`; `descriptors.js:311-334` | Same as decision `locator-passable-extension`. The sketch: not handled. |
| handoff | `desc:sig-envelope` with a `desc:handoff-give` read as a promise for the gift; with a `desc:handoff-receive` read as the envelope | `descriptors.js:225-269` | Same as SES-HOOK-2 and PEER-RCV-1. |

Syrup sets, dictionaries with non-string keys and records with other labels
are refused on read (`passable.js:180-193`, `subtypes.js:124`,
`syrup/codec.js:680-685`). The engine accepts and hands out all three
(SES-VAL-1, decision `session-value-layering`).

## c. Promises

**Import.** Registering an imported promise slot calls the import hook, which
sends `op:listen` at once, during the decode of the message that carried the
promise, with a new local resolver and `wantsPartial: false`:

```
packages/ocapn/src/client/ocapn.js:1035-1038  // Only subscribe to promises, not questions.
                                              if (!isLocal && type === 'p') { eagerlySubscribeToRemotePromise(val); }
packages/ocapn/src/client/ocapn.js:1022-1027  send({ type: 'op:listen', to: promise, resolveMeDesc, wantsPartial: false });
```

The slot is registered once while its import entry lives
(`ref-kit.js:249-260`, `captp/pairwise.js:152-168`), so there is one listen per
entry, and a new one if the entry is collected and the position arrives again.
`op:listen` is read and written with exactly three fields
(`packages/ocapn/src/codecs/operations.js:112-120`).

**Answers.** A question's answer is learned only through its resolve-me
resolver (a, *Answers*); Endo sends no `op:listen` on its own questions except
after `op:get` and `op:index`. When the resolver receives `fulfill` or
`break`, the settler resolves the promise `E()` returned
(`ref-kit.js:367-383`).

**A local promise as an argument.** It is exported as `desc:import-promise`
at a new export position (`ref-kit.js:121-131`, `:308-319`). Endo sends its
resolution only in answer to an `op:listen` from the peer, after the promise
has fully settled, as `['fulfill v]` or `['break r]` to the listener's
resolver with no answer (`ocapn.js:816-823`, `:777-788`). It never sends a
promise as a fulfillment value: JavaScript resolution has followed the chain to
its end. An `op:listen` whose target is not a `Promise` throws, which aborts
the session (`ocapn.js:819-821`, `client/index.js:58-67`). `wantsPartial` is
ignored (`ocapn.js:817`).

**Pipelining.** The promise `E()` returns is registered as the question's
value at answer position n (`ref-kit.js:150-187`, `:359-365`), so a message
sent to it before it settles goes to `desc:answer n`, and the same promise
passed as an argument is written `desc:answer n`
(`descriptors.js:357`). A message to an imported promise goes to
`desc:export k` (`descriptors.js:271-283`). Once the answer settles, the
handler's target is cleared and later messages follow the resolution
(`ref-kit.js:167-180`).

## d. Lifetime

`packages/ocapn/src/captp/pairwise.js:79-95` keeps three tables: a `WeakMap`
from value to slot; an export table holding values strongly
(`makeFinalizingMap(undefined, { weakValues: false })`, which
`captp/finalize.js:56-69` builds as a plain `Map`); and an import table holding
values through `WeakRef`, with a `FinalizationRegistry` whose finalizer reports
the slot and its count (`finalize.js:70-82`, `pairwise.js:84-95`). Import
collection can be turned off with `enableImportCollection: false`
(`client/index.js:188`).

- **Imports** (`o-k`, `p-k`) and **questions** (`a-n`, the promise `E()`
  returned) are in the import table. When one is collected, Endo sends one
  operation for that slot alone (`ocapn.js:1045-1074`):
  `op:gc-exports([k], [count])` for an object or promise, `count` being the
  number of times position k was read in received messages since the entry was
  made, resolvers read as `resolve-me-desc` or as `op:listen` resolvers
  included (`ref-kit.js:238-287`, `pairwise.js:122-150`, `:196-207`);
  `op:gc-answers([n])` for a question. The peer's bootstrap presence is held
  for the life of the session (`ocapn.js:1260-1263`) and never collected, and
  its occurrences are not counted at registration (`ref-kit.js:288-296`).
- **Exports** stay until a received `op:gc-exports` brings their count to 0
  or below; a delta larger than the count removes the export without error
  (`ocapn.js:925-952`, `pairwise.js:174-194`). Endo's own bootstrap is export
  0, registered without a count (`ocapn.js:1248-1258`), so any
  `op:gc-exports` for position 0 removes it. A local answer is dropped by
  `op:gc-answers` (`ocapn.js:953-961`, `ocapn-tables.js:58-64`).
- When the session ends, unsettled imported promises and questions are
  rejected and the tables cleared without sending anything
  (`pairwise.js:214-228`, `ocapn.js:721-738`).
- Sending any message clears the pending received counts
  (`ocapn.js:170`, `pairwise.js:196-199`). The `op:listen` sent from the import
  hook is sent in the middle of a decode, so occurrences read earlier in the
  same message are not counted. Endo then sends a smaller delta, or none (a
  delta of 0 fails `PositiveIntegerListCodec`, `operations.js:46-53`), and the
  export is never freed at the peer.

## e. Sessions and handoffs for the user

```
makeClient({ debugLabel, verbose, swissnumTable, giftTable, captpVersion = '1.0', enableImportCollection, debugMode, logger })
  .registerNetlayer(makeNetlayer)          // client/index.js:429-437
  .provideSession(location) -> { getBootstrap(), abort(reason) }   // :442-450
  .makeSturdyRef(location, swissNum)        // :457-459
  .enlivenSturdyRef(sturdyRef) -> promise   // :465-472
  .registerSturdyRef(swissStr, object)      // :478-480
  .shutdown()
```

- **First reference.** `enlivenSturdyRef` finds or opens the session and
  sends `E(bootstrap).fetch(swissNum)` (`client/sturdyrefs.js:55-80`), a
  question with a resolver. A local location is served without a session.
  The bootstrap object answers `fetch`, `deposit-gift` and `withdraw-gift`
  (`ocapn.js:511-660`); `fetch` looks the swiss number up as a string decoded
  with `TextDecoder('ascii')` (`client/util.js:51`, `ocapn.js:516-525`), and
  an unknown one throws an Error whose message holds that string.
- **Handoffs** are invisible to the program. A presence imported from peer A
  and passed to peer B is written as a signed give after an
  `E(bootstrapA)['deposit-gift'](giftId, gift)` with a 16-byte random gift id
  (`codecs/util.js:198-228`, `ocapn.js:1128-1179`, `cryptography.js:314-316`).
  A received give becomes a promise, resolved by
  `E(bootstrapExporter)['withdraw-gift'](signedReceive)` (`ocapn.js:1084-1125`).
  As Exporter, Endo accepts only a local remotable as a gift
  (`ocapn.js:531-538`); keys gifts by gifter session and gift id; refuses a
  second deposit; returns a promise to a withdrawal that arrives first,
  replacing any earlier waiting one (`ocapn.js:655-658`); and keeps gifts and
  session keys after the gifter session ends (`client/index.js:114`,
  `:121-130`).
- **Netlayer.** A netlayer is `{ location, locationId, connect(location) ->
  Connection, shutdown() }` (`client/types.js:22-28`). The client gives it
  `{ makeConnection(netlayer, isOutgoing, socket), handleMessageData(connection,
  bytes), handleConnectionClose(connection, reason) }`
  (`client/types.js:114-129`, `client/index.js:415-419`). Each call of
  `handleMessageData` must carry whole messages (`ocapn.js:1207-1246`). The
  TCP test netlayer frames each message as `<length>:<payload>` by default,
  the framing of MSG-FRAME-1, and has an unframed mode for the Python suite
  (`netlayers/tcp-test-only.js:18-37`, `:187-198`); its location hints are
  `host` and `port` (`:229-235`).
- **Peers and sessions** are keyed by a location id that includes every hint
  (`client/util.js:26-49`). A pending dial is resolved only by an
  `op:start-session` whose location has the same id as the locator dialled
  (`client/handshake.js:159`, `:234`; `client/index.js:106-120`, `:244-248`).
  Each connection gets a new key pair (`client/index.js:389`). The dialler
  sends its start at once; the accepting side sends its start after receiving
  the dialler's (`handshake.js:205-214`).
- **Crossed hellos.** When a start arrives on an inbound connection while a
  dial to the same location id is pending, Endo compares the public ID of its
  own key on the outgoing connection with the peer's on the inbound one, keeps
  the outgoing connection if its ID is greater and the inbound one otherwise
  (ties included), and sends `op:abort` with the reason
  `'Crossed hellos mitigated'` on the other (`handshake.js:51-67`, `:181-203`).
  A start from a location that already has an active session throws, which
  aborts the connection with `'internal error'` (`handshake.js:160-163`,
  `:317-321`). When a dialled connection closes before any session for that
  location is established, the pending session is rejected
  (`client/index.js:131-141`, `:357-377`).

## f. The environment

The code needs two globals that only the Endo environment installs: `assert`
(used unimported at `ocapn.js:281` and `captp/finalize.js:114`; SES installs
it) and `HandledPromise` (read as a global by
`packages/eventual-send/src/no-shim.js:7`; `@endo/eventual-send/shim.js`
installs it). `harden` comes from `@endo/harden`, which uses the global
`harden` when there is one and otherwise installs its own
(`packages/harden/make-selector.js:26-48`). Byte arrays need the immutable
`ArrayBuffer` shim, which `@endo/bytes` imports itself
(`packages/bytes/src/to-immutable.js`). The package depends on `@endo/init`
and runs its tests with `ses-ava` (`packages/ocapn/package.json:32`, `:43`,
`:58`), so it is written for, and tested only under, `lockdown()`.

## g. `op:get`, `op:index`, `op:untag`, `op:flush`

- `op:get`, `op:index`, `op:untag` are decoded and answered
  (`ocapn.js:824-924`): `op:get` returns an own field of a copyRecord,
  `op:index` an element of a copyArray, `op:untag` the payload of a tagged
  value whose tag matches; anything else breaks the answer. Their answer
  position must be positive (`operations.js:171-195`). Endo sends `op:get`
  and `op:index` for `E.get` (a) and never sends `op:untag`.
- `op:flush` is absent: the message union has no such label
  (`operations.js:197-207`), so a received `op:flush` is a decode error that
  ends the connection and sends `op:abort` `'internal error'`
  (`ocapn.js:1213-1243`, `client/index.js:58-67`).

## h. How the client is divided

There is no engine between the values and the wire. Encoding a value *is*
exporting it, decoding a descriptor *is* importing it, and JavaScript
promises are the promise state.

- `src/syrup/` is the byte codec and a set of codec combinators
  (`makeRecordCodec`, union codecs by Syrup type or by `passStyleOf`).
- `src/codecs/` holds the OCapN codecs. `passable.js` maps passables to Syrup
  (b). `descriptors.js` builds the `desc:*` codecs around a *reference kit*:
  reading `desc:import-promise k` calls `referenceKit.provideRemotePromiseValue(k)`,
  which makes or finds the HandledPromise, counts the occurrence and, through
  the table's import hook, sends the `op:listen` (c); writing a `Far` object
  calls `provideLocalObjectPosition`, which allocates the export position and
  counts it. `codecs/util.js:198-228` decides per value whether it is written
  as an import, an export, an answer or a handoff. `operations.js` holds the
  `op:*` records.
- `src/captp/` is the table: slots `o`/`p`/`a` with `+` (local) or `-`
  (remote) and a position (`pairwise.js:38-55`), the strong export map, the
  weak-value import map with its finalizer, per-message reference counts
  committed after a whole message is read or written, and the settlers that
  ending rejects (d).
- `src/client/ref-kit.js` makes presences (`Remotable` with a
  HandledPromise handler), remote promises, questions and resolvers, and
  allocates positions (a, c).
- `src/client/ocapn.js` is one session: the HandledPromise handler that turns
  `E()` into `op:deliver`, `op:get`, `op:index`, `op:listen` (a); the table of
  handlers for received operations, with local dispatch through
  `HandledPromise.applyMethod` (a, g); the import hook and the collection hook
  that send `op:listen`, `op:gc-exports` and `op:gc-answers` (c, d); the
  bootstrap object; and the gifter and receiver halves of a handoff (e).
- `src/client/index.js` and `handshake.js` are the client: netlayers, the
  session manager, the handshake and crossed hellos (e).
  `grant-tracker.js` remembers which session each import came from, which is
  how a third-party reference is recognised when written.

A "direct" implementation of the same surface is therefore one in which the
codec consults the import and export tables while it walks a value, the
eventual-send handler of each presence writes operations itself, and
JavaScript's promise resolution and microtask queue replace the engine's
promise states and turns.

## 3. Where the project and Endo would not interoperate

Most severe first. "Aborts" means the session ends.

1. **Dictionary key order.** Endo writes copyRecord keys in JS string order
   and rejects any other order (`codecs/subtypes.js:125-136`, `:148-149`); the
   project writes and requires ascending bytes of the encoded key
   (SYRUP-ENC-11, SYRUP-DEC-14, `UNSORTED_KEYS`). Any record holding a key
   that is shorter than another but sorts after it as a string, such as
   `{ to, amount }`, makes the receiver abort, in either direction
   (project: `INVALID_MESSAGE`, SES-ERR-1; Endo: `'internal error'`,
   `client/index.js:58-67`). Records whose keys all have the same length, or
   whose two orders agree, pass.
2. **`op:flush`.** Endo has no `op:flush` (`operations.js:197-207`) and aborts
   on one. A peer of the project created with `flush: true` sends one whenever
   it notifies a listener about a promise whose end is a remote target
   (SES-FL-1, SES-NOT-1, PEER-CONN-6). Endo listens on every promise it
   imports (`ocapn.js:1035-1038`), so with flush on this happens as soon as
   the project passes Endo a promise that resolves to another vat's
   reference. Flush is a per-peer option, not per session; hole
   `ordering-0001`.
3. **Locator identity.** Endo identifies a peer by a location id that includes
   every hint (`client/util.js:26-49`) and resolves its dial only when the
   project's `op:start-session` carries a location with the same id
   (`handshake.js:159`, `:234`; `client/index.js:106-120`). The project
   compares transport and designator only (LOC-ID-1) and advertises
   `options.location` as given (PEER-CONN-2). If the project advertises a
   location whose hints differ in any way from the locator an Endo program
   dialled, such as `localhost` against `127.0.0.1`, Endo's `provideSession`
   and `enlivenSturdyRef` never settle.
4. **Crossed hellos.** Both sides drop the connection whose dialler has the
   lower public ID (`handshake.js:51-67`; SES-HS-6, hole `session-0008`), so
   they choose the same connection, but Endo aborts it with the reason
   `'Crossed hellos mitigated'` (`handshake.js:196`). When that `op:abort`
   reaches the project's dialled session before the project aborts the
   session itself, the session ends with that reason, which is not
   `'CROSSED_HELLOS'`, so the dial's requests fail (PEER-DIAL-5, hole
   `peer-0008`); PEER-DIAL-7 holds only between two peers of this project. In
   the other direction, Endo rejects its own pending request when its dialled
   connection closes before the winning inbound session is established
   (`client/index.js:131-141`, `:357-377`).
5. **The bootstrap at position 0.** The project counts the peer's bootstrap
   import from 1 at establishment and removes it, sending
   `op:gc-exports([0], [c])` with c ≥ 1, once the application releases it
   (SES-IMP-3, SES-GC-1, SES-GC-4; hole `session-0012`). Endo's export 0 is
   registered with count 0 and removed by any delta not smaller than its count
   (`ocapn.js:1248-1258`, `pairwise.js:174-194`). After that, every message to
   `desc:export 0` on the session, including `fetch`, `deposit-gift` and
   `withdraw-gift`, makes Endo throw "No export value found" and abort
   (`ref-kit.js:262-275`). The peer never releases the bootstrap Ref; an
   eventual-send layer that wraps it in a presence and releases it on
   collection would.
6. **Promises and answers as gifts.** The project hands off any Ref of
   another session, promises and questions included (PEER-GIVE-1; holes
   `ordering-0007`, `ordering-0017`). Endo as Exporter refuses a gift that is
   not a local remotable (`ocapn.js:531-538`); the deposit carries no answer
   (PEER-GIVE-1), so nobody hears of the refusal, and the receiver's
   `withdraw-gift` waits for ever (`ocapn.js:654-658`).
7. **Symbols named `@@...`.** The project encodes and decodes them as ordinary
   symbols (decision `native-js-symbols`, SYRUP-ENC-6, SYRUP-DEC-7). Endo's
   decode of any symbol in a passable position whose name starts with `@@`
   throws and aborts (`passable.js:53-56`, `:165`; `selector.js:10-14`).
8. **Syrup values that are not passables.** The engine carries any Syrup value
   in `args` (SES-VAL-1, decision `session-value-layering`). Endo aborts on a
   record with a label outside its passable union, a dictionary with a
   non-string key, or a set (`syrup/codec.js:680-685`, `subtypes.js:124`,
   `passable.js:180-193`).
9. **Size and depth.** Endo's Syrup reader has no nesting limit and its frame
   reader allows 999,999,999 bytes (`packages/syrup-frame/reader.js:22`). The
   project aborts on deeper values or larger frames than its limits
   (MSG-FRAME-1, MSG-BYTES-3, SES-VAL-1; holes `session-0014`,
   `syrup-0024`, `messages-0009`). Ordinary traffic is far inside both.
10. **`E.get` and `op:get`.** An Endo program's `E.get` on a project object
    sends `op:get` or `op:index`; the project breaks the answer with
    `'unsupported operation'` (SES-ERR-4, hole `session-0020`). The session
    survives; the program sees a rejection.
11. **Undercounted imports.** Through the defect at the end of d, Endo can
    report fewer occurrences than the project wrote. The project then never
    frees the export (SES-GC-5). Nothing aborts; memory leaks at the project.

Points where the two agree, among the gaps of `upstream-gaps/README.md`:
resolvers counted toward `op:gc-exports` (`session-0011`: Endo counts read
resolvers, `ref-kit.js:277-287`, and sent ones, `descriptors.js:298-308`);
three-field `op:listen` emitted (`session-0017`; Endo accepts exactly three,
`operations.js:112-120`); nothing but the bootstrap exported at position 0
(`session-0013`; `ref-kit.js:120`); the accepting side speaks second
(`session-0007`); `<desc:error message>` (`session-0015`); gifts keyed by
gifter session and gift id, a second deposit refused, a withdrawal taking the
gift, gifts outliving the gifter session (`peer-0003`, `peer-0004`); a
handoff count used only by a successful withdrawal (`peer-0006`;
`ocapn.js:638-652`); a resolver answering `<void>` (`session-0016`); the
`<length>:<payload>` framing of the TCP test netlayer. The project never sends
`op:listen` on an object, which Endo would abort on (`session-0018`;
`ocapn.js:819-821`).

## 4. What the eventual-send layer must pin to talk to Endo

Each statement matches Endo at `04974c8` unless marked otherwise.

**Sending**

1. `E(x).m(...args)`, where `m` is a string not starting with `@@`, sends
   `op:deliver` with `args` = `[symbol m, ...args]`, the symbol being
   `Symbol.for(m)`. Matches Endo: `ocapn.js:429-430`, `selector.js:9-15`.
2. `E(x).m(...)` where `m` is a symbol, or a string starting with `@@`, is
   refused locally: the returned promise is rejected and nothing is sent.
   Matches Endo: `ocapn.js:426-428`, `selector.js:10-14`. (The sketch sends a
   symbol property as the selector.)
3. `E(x)(...args)` sends `args` unchanged. Matches Endo: `ocapn.js:407-413`.
4. An answering send writes a new answer position and a new resolver as
   `resolve-me-desc` (`desc:import-object`). Matches Endo:
   `ocapn.js:316-327`, and the engine (SES-SND-2).
5. A send-only form writes `false` for both. Matches Endo:
   `ocapn.js:335-343`.
6. `E.get(x).p` is rejected locally, without sending, while the engine
   answers `op:get` and `op:index` as unsupported. Endo sends `op:get` or
   `op:index` and an `op:listen` (`ocapn.js:369-405`); a layer that copies it
   only gets the rejection from a peer like this project.

**Receiving**

7. A delivery to a local `Far` object whose first argument is a passable
   symbol calls the method of that name with the rest; to a `Far` function,
   calls it with all arguments; a missing method or a first argument that is
   not a symbol breaks the answer. Matches Endo for symbols:
   `ocapn.js:760-773`.
8. The answer is the full settlement of the call's result; the resolve-me
   resolver gets `['fulfill v]` or `['break r]` with no answer. Matches Endo:
   `ocapn.js:777-788`.

**Values** (b, rows "Same"):

9. `undefined` ↔ `<void>`, `null` ↔ `<null>`, Error ↔ `<desc:error message>`
   (message only), tagged ↔ `<desc:tagged 'tag payload>`, bigint ↔ integer,
   number ↔ float64, byte array (immutable `ArrayBuffer`) ↔ bytestring,
   copyArray ↔ list, copyRecord ↔ dictionary with string keys, sturdyref ↔
   `<ocapn-sturdyref ...>`. Matches Endo: `passable.js:27-51`, `:102-141`,
   `:195-218`; `descriptors.js:311-334`.
10. The layer refuses to send a value with a symbol named `@@...`, a record
    label outside the passable union, a non-string dictionary key or a set,
    and treats one received as a protocol fault or a broken argument. Matches
    what Endo accepts: `passable.js:144-193`.

**Promises**

11. An imported promise is listened to once, when its import entry is made,
    with `wantsPartial` false. Matches Endo: `ocapn.js:1018-1039`. (The sketch
    listens when it wraps the Ref, which is at the same time.)
12. A question's answer is learned from its resolve-me resolver only.
    Matches Endo: `ocapn.js:1035-1038` (questions are not listened to).
13. A local promise passed as an argument is exported as
    `desc:import-promise` and its settlement sent only to listeners, after full
    settlement. Matches Endo: `ref-kit.js:121-131`, `ocapn.js:816-823`.
14. The promise `E()` returns, passed as an argument while unsettled, is
    written `desc:answer n` of its question. Matches Endo:
    `ref-kit.js:150-187`, `descriptors.js:357`. (The sketch exports it as a
    new local promise.)

**Lifetime**

15. A presence, imported promise or question the program no longer reaches is
    released on collection: `op:gc-exports([k], [wire count])` or
    `op:gc-answers([n])`. Matches Endo: `pairwise.js:84-95`,
    `ocapn.js:1045-1074`.
16. The peer's bootstrap Ref is never released while the session lives.
    Matches Endo: `ocapn.js:1260-1263`. Required by point 5 of section 3.
17. A local export is dropped when the peer's `op:gc-exports` brings its
    count to 0. Matches Endo: `pairwise.js:174-194`. The engine needs a way to
    tell the layer this (the sketch holds exports for ever).

**Sessions**

18. A peer that talks to Endo runs with flush off. Required by Endo's lack of
    `op:flush` (`operations.js:197-207`).
19. A peer advertises in `op:start-session` exactly the locator, hints
    included, that Endo programs are given for it. Required by
    `client/util.js:26-49`.
20. A handoff to an Endo Exporter carries only remotables, not promises or
    answers. Required by `ocapn.js:531-538`.

**Endo behaviour the project should not copy**

- **JS string order of dictionary keys** (`subtypes.js:125-136`, `:148-149`).
  It contradicts the Syrup canonical order, the order of Endo's own generic
  dictionary codec (`js-representation.js:232-242`) and the text of its own
  error message ("bytewise sorted order"). The project keeps SYRUP-ENC-11;
  whether to accept Endo's order on decode is a decision to make, not a
  convention to copy.
- **A string first argument as a method name** (`ocapn.js:762-766`, marked
  "a deviation from the spec" in the source). With it, `E(x)('m', 1)` and
  `E(x).m(1)` coincide on an object.
- **A plain call to a `Far` object read as a method call.** Endo treats the
  first argument as the method name for every object target
  (`ocapn.js:760-771`), so it has no plain call to an object. That is a
  JavaScript limitation of `Far` objects, not a protocol rule.
- **`op:get` with answer position 0.** Answer positions start at 0
  (`ref-kit.js:234`) but the `op:get` and `op:index` codecs require a positive
  one (`operations.js:174`, `:183`), so an `E.get` that is a session's first
  question fails to encode.
- **Bootstrap export uncounted and removable; a delta above the count
  accepted** (`ocapn.js:1248-1258`, `pairwise.js:174-194`).
- **Received counts cleared by the `op:listen` sent from inside a decode**
  (`ocapn.js:170`, `:1030-1039`; d).
- **A second waiting withdrawal replaces the first; a waiting withdrawal does
  not use its handoff count; a deposit that meets a waiting withdrawal leaves
  the pending entry** (`ocapn.js:542-546`, `:654-658`).
- **Peer identity including hints** (`client/util.js:26-49`).
- **Free-text abort reasons** (`'Crossed hellos mitigated'`,
  `'internal error'` for every fault, `handshake.js:196`,
  `client/index.js:65`).
- **The swiss number in the `fetch` error message** (`ocapn.js:519-522`),
  which crosses the wire as the break reason.
- **No nesting limit** on received values (`syrup/decode.js`).

## What the source does not settle

- When collection happens. `FinalizationRegistry` callbacks run when the
  JavaScript engine chooses, so the time and grouping of `op:gc-exports` and
  `op:gc-answers` cannot be read from the source.
- Whether the client runs after importing `ses` without calling `lockdown()`.
  It needs the globals of f; nothing in the source calls `lockdown()`, and
  its tests always run under it.
- Whether a handshake between the two verifies: the location signature and
  key encodings (`cryptography.js`, `codecs/components.js`) were not compared
  byte by byte here; decision `native-js-symbols` and hole `crypto-0006`
  record earlier comparisons.
- The websocket netlayer (`netlayers/websocket.js`) was not read.
- Nothing was run on either side, so every point of section 3 is read from
  code and is not observed traffic.
