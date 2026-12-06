# Evidence from the full mutation run of 2026-12-06 on `crypto`

`mutation-2026-12-06/` holds the killing tests the check adversary wrote for
the 7 `gap` survivors of the full mechanical mutation run (554 mutants, 464
killed, 4 timed out, 83 survived: 74 classified `equivalent`, 7 `gap`, 2
`unpromised`; the classes and notes are in `gen/crypto/mutation.json`). Each
test loads the unit from the path in the environment variable `CRYPTO_UNIT`
(an `index.ts`), by default `gen/crypto/index.ts`, so the same assertions run
against a mutated tree written by `mutate crypto --materialize <mutant>
<dir>` and against the locked unit. Each fails on its mutants and passes on
the locked unit. Holes `crypto-0009` and `crypto-0010` describe the gaps;
`crypto-0011` is the spec gap the two `unpromised` survivors show.
