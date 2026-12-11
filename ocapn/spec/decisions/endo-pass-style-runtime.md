---
id: endo-pass-style-runtime
kind: decision
status: decided
affects: [no-deps, boundaries]
sources: []
---
# The eventual-send layer represents passable values with @endo/pass-style and sends to remote references with @endo/eventual-send, under SES

## Decision

The unit above `peer` that gives a JavaScript program remote references,
`E()` sends and promises (the eventual-send layer, decision
`eventual-layering`) uses the npm packages `@endo/pass-style`, for passable
values, and `@endo/eventual-send`, for eventual sends and `HandledPromise`,
and runs under `ses` (`lockdown()`), which those two packages require: they
read the globals `assert`, `harden` and `HandledPromise`. These three
packages, at the exact versions in the project's `package.json`, are the
only npm packages generated code imports, and only the eventual-send
layer imports them; no unit below it does. The ts target does not yet let a
unit import any package (BOUND-1 and NODEPS-1 refuse every import that is
not a unit file, a dependency's `index.ts` or a `node:` built-in): a node
key naming the packages a unit may import is to be added to the target
before the layer is generated. The choice shapes no requirement of the
syrup, crypto, locators, messages, netlayer-tcp, session or peer units,
which handle Syrup values and the engine's own `Ref`s below the passable
layer (decision `session-value-layering`).

Reason: the layer's purpose is the programming model of Endo's OCapN client,
`E()`, `Far` and `HandledPromise`, so that programs written for one run on
the other; taking the packages, not reimplementing them, keeps that model
exact. Syrup symbols are already the registered symbols pass-style uses
(`native-js-symbols`), so decoded values reach the layer without
conversion. The cost: the layer's generated code depends on three packages
outside the repository, and its process must run `lockdown()` before
loading it.

## Alternatives

- **Keep NODEPS-1 without exception, and take the packages through the
  unit's contract** (the embedder passes `HandledPromise`, `passStyleOf`
  and `harden` in): the unit's own checks could not import them either, so
  they would test against stand-ins, and only a harness outside `gen/`
  would test against Endo.
- **Write the passable representation and eventual send here**: the layer
  defines its own promise and value types and its programs do not run on
  Endo's client unchanged.
