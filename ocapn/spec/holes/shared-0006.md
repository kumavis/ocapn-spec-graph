---
id: shared-0006
kind: hole
about: [LOC-TYPE-2, LOC-SYR-1, LOC-SYR-2, MSG-WALK-5, MSG-ENC-2, MSG-BYTES-2, SYRUP-HELP-3, SYRUP-HELP-4, SYRUP-OPT-3]
found-by: implementer
class: clarification
status: resolved
blocks: false
evidence: []
---
# Dependants rely on syrup behaviour stated in its requirements, not its contract

A node may use another only through its *contract*. Locators and messages
each rely on syrup behaviour that appears only in syrup's Requirements, not in
its Contract section.

- **LOC-TYPE-2 / LOC-SYR-2.** The freshness of byte arrays inside a returned
  Syrup value depends on `record(label, fields)` keeping the objects it is
  given rather than re-wrapping them. Only SYRUP-HELP-4 says this ("a new
  frozen array copy of `fields`"), and it is not in the contract.
- **MSG-WALK-5.** It rebuilds structs with `struct(entries)` "not sorted, not
  checked for duplicates". That is true only because SYRUP-HELP-3 says that
  `struct` "neither sorts nor checks for duplicates". The contract says
  neither. The distinguishing input is
  `mapDescriptors(struct([['a', 1n], ['a', 2n]]), f)`: it returns two entries,
  or `struct` throws `DUPLICATE_KEY`.
- **`decodeOp` with both arguments invalid.** Is `decodeOp(5, null)` a
  `TypeError` or a `RangeError`? Messages inherits the order (options first)
  from SYRUP-OPT-3, but syrup's contract Throws rule does not fix it, and
  messages does not restate it.

## Resolution

Move the relied-on facts into syrup's Contract prose: the helpers' copy, sort
and duplicate behaviour, and "options are validated before `bytes`". This is a
contract change, so it regenerates syrup's dependants. Each dependant then
cites the contract sentence. Add a tool check that a dependant node cites only
contract text. Add vectors:
- in messages, `decodeOp(5, null)` → `RangeError`;
- the O vector above, giving two entries.

## Applied in syrup

The syrup Contract prose now has a **Helpers** bullet stating that `symbol` is `Symbol.for`, that `struct` keeps order, keeps keys and values by identity and neither sorts nor rejects duplicates, and that `record` keeps `label` by identity and copies `fields` (same elements); and the Throws bullet states that options are validated before any other argument. Vectors H7, H9, H20–H22. Left open for the dependants to cite.

## Applied in locators

LOC-SYR-2 now cites the `syrup` contract's Helpers bullet (`record` keeps its fields by identity) for the freshness of the swiss byte array inside `sturdyRefToSyrup`'s result, and requires it to own its buffer (vector C45). Left open for messages.

## Applied in messages

MSG-WALK-5 cites the syrup contract's Helpers bullet for `struct` keeping order and duplicates (vector O47 now has a duplicate key); MSG-ENC-2 builds with `record`/`struct` as that bullet describes; `decodeOp` with invalid options and invalid bytes throws `RangeError`, since syrup's Throws bullet validates options first (O73; MSG-BYTES-2). Messages is the last dependant: resolved.
