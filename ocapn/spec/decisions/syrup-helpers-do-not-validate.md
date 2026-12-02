---
id: syrup-helpers-do-not-validate
kind: decision
status: convention
affects: [SYRUP-HELP-2, SYRUP-HELP-3, SYRUP-HELP-4]
sources: []
---
# The symbol, struct and record helpers build values without validating, sorting or removing duplicates; only encode validates

## Decision

- `symbol(name)` returns `Symbol.for(name)` for every string, a name with a
  lone surrogate included (SYRUP-HELP-2; vector H10).
- `struct(entries)` returns a new frozen struct whose `entries` is a new
  frozen array of new frozen pairs `[e[0], e[1]]`, in the given order. It
  neither sorts nor rejects duplicate keys, and keeps every key and value by
  identity (SYRUP-HELP-3; H7, H20, H22).
- `record(label, fields)` returns a new frozen record that keeps `label` by
  identity and holds a new frozen copy of `fields` (SYRUP-HELP-4; H8, H9,
  H21).

No helper throws for any argument of its declared type. Ill-formed strings or
names, unregistered symbols, duplicate keys and excessive depth are rejected
only by `encode` (SYRUP-ENC-7, SYRUP-ENC-12 to SYRUP-ENC-14; H23).

Reason: validity has one definition, `encode`'s, so a value is valid if and
only if `encode` accepts it, and the helpers cannot disagree with it. Building
a value never fails part-way: `mapDescriptors` rebuilds every struct with
`struct` and so neither sorts nor rejects duplicate keys (MSG-WALK-5,
messages vector O47). The choice is local to the JS API and changes no byte
on the wire.

## Alternatives

- **Helpers that validate**: SYRUP-HELP-2 to SYRUP-HELP-4 gain error cases;
  H10, H20 and H23 throw at construction. MSG-WALK-5 could then throw from
  `struct` after `fn` has been called, and the rules would be checked in two
  places that could drift apart.
