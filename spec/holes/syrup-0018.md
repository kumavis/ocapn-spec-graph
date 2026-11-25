---
id: syrup-0018
kind: hole
about: [SYRUP-ENC-13]
found-by: adversary-checks
class: check-gap
status: open
blocks: false
evidence: [spec/holes/evidence/syrup/SYRUP-ENC-13.inherited-record-and-views.test.ts, spec/holes/evidence/syrup/SYRUP-ENC-13.unrecognised-kind-with-record-shape.test.ts, spec/holes/evidence/syrup/mutation-survivors.tsv]
---
# ENC-13 checks miss inherited record fields, kinded views and kindless records

The checks test inheritance only for `kind` and `entries`. These mutants survive:
- S093: inherited record `fields` are ignored;
- S094: an inherited record `label` is ignored;
- S096: non-`Uint8Array` typed arrays and `DataView`s never reach the kind
  branches;
- m0691 (`encode.ts:212`): `kind === 'record'` is replaced by `true`.

There are two killing tests.

| Input | Expected |
|---|---|
| `Object.create({ kind: 'record', label: 1n, fields: [2n] })` | `<1+2+>` |
| `label` inherited, `fields` own | `<1+>` |
| `label` own, `fields` inherited | `<1+3+>` |
| `Int8Array` with `kind: 'symbol', name: 'a'` | `1'a` |
| `DataView` with `kind: 'struct', entries: []` | `{}` |
| `Uint8ClampedArray` with a record shape | `<1+>` |
| `{ kind: 'other', label, fields }` | `INVALID_VALUE`, `offset` undefined |
| `{ label, fields }` (no `kind`) | `INVALID_VALUE`, `offset` undefined |
| `{ kind: 'Record', … }` | `INVALID_VALUE`, `offset` undefined |
| a `Map` with `label` and `fields` | `INVALID_VALUE`, `offset` undefined |

## Resolution

Add both tests to `gen/syrup/check/`, and add these rows as E vectors. They
kill S093, S094, S096 and m0691.
