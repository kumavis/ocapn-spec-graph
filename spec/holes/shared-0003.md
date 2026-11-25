---
id: shared-0003
kind: hole
about: [SYRUP-STREAM-2, MSG-FRAME-5, MSG-WALK-5, CRYPTO-PRIV-3]
found-by: adversary-code
class: outside-contract
status: open
blocks: false
evidence: []
---
# Receivers and call shapes of methods and callbacks are unpinned

Pilot finding B3 (syrup): with `const { push } = createStreamDecoder();
push(chunk)`, generation 2 throws a `TypeError` about `this`. The Throws rule
covers "any arguments" but not the receiver. The same gap appears in three
other places:
- `FrameDecoder.push` in messages;
- MSG-WALK-5, which does not say whether `fn` is called with a `this`, or with
  extra arguments beyond `(dᵢ, i)`. For example, `mapDescriptors(v, function
  (...a) { return [this, a.length] })` gives `[undefined, 2]` under one
  reading and `[globalThis, 3]` under another;
- crypto, where the pending list asks that `toJSON` throw
  `PRIVATE_KEY_EXPORT` "for any `this`". For example,
  `PrivateKey.prototype.toJSON.call({})` might throw `TypeError` or
  `PRIVATE_KEY_EXPORT`.

crypto's CRYPTO-RAND-3 already pins its callback shape ("as a plain function
(`this` is `undefined`), with the single argument 32"), which is the model.

## Resolution

Adopt a shared convention:
- methods are called on the object that returned them; any other receiver is
  outside the contract (this declares B3);
- callbacks are called as plain functions with exactly the arguments
  listed: `fn(dᵢ, i)`, `this` undefined;
- `PrivateKey.prototype.toJSON` throws `CryptoError` `PRIVATE_KEY_EXPORT`
  whatever its receiver. This exception is security-relevant, since no
  receiver may extract key material.

Add vectors:
- an O vector, `mapDescriptors` with the callback above → `[undefined, 2]`;
- a K vector, `PrivateKey.prototype.toJSON.call({})` → `PRIVATE_KEY_EXPORT`.
