---
id: endo-pass-style-runtime
kind: decision
status: decided
affects: [no-deps]
sources: []
---
# Use @endo/pass-style and @endo/eventual-send for runtime values and references

## Decision

The owner chose `@endo/pass-style` and `@endo/eventual-send` for the runtime's
representation of passable values and remote references. No existing
requirement depends on it yet: the four current nodes are below the
passable-value layer. It loosens the `no-deps` constraint (NODEPS-1 forbids npm
packages), which must gain an exception for these two packages before the first
node that uses them.

## Alternatives

- **Keep NODEPS-1 and hand-write a passable representation**: the future
  passable-value and session nodes would define their own value and promise
  types. Not chosen by the owner.
