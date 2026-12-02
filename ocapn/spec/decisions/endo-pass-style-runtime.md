---
id: endo-pass-style-runtime
kind: decision
status: decided
affects: [no-deps]
sources: []
---
# The runtime represents passable values with @endo/pass-style and sends to remote references with @endo/eventual-send

## Decision

The units above the wire layer that represent OCapN passable values and
remote references use the npm packages `@endo/pass-style`, for passable
values, and `@endo/eventual-send`, for eventual sends to remote references.
These two packages are the only npm packages that generated code imports,
an exception to NODEPS-1. The choice shapes no requirement of the syrup,
crypto, locators or messages units, which handle Syrup values below the
passable layer.

Reason: the passable-value and session units take their value and promise
types from these packages instead of defining their own. Syrup symbols are
already the registered symbols pass-style uses (`native-js-symbols`), so
decoded values reach that layer without conversion. The cost is the
exception to NODEPS-1: generated code depends on two packages outside the
repository.

## Alternatives

- **Keep NODEPS-1 without exception and write the passable representation
  here**: the passable-value and session units define their own value and
  promise types and the operations on them.
