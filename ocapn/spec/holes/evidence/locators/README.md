
# Evidence from the full mutation run of 2026-12-06

`mutation-2026-12-06/` holds the killing test the check adversary wrote for
the 2 `gap` survivors of the full mechanical mutation run (867 mutants, 804
killed, 6 timed out, 57 survived: 55 classified `equivalent`, 2 `gap`; the
classes and notes are in `gen/locators/mutation.json`). The test loads the
unit from the absolute path in the environment variable `LOCATORS_UNIT` (an
`index.ts`), so the same assertions run against a mutated tree written by
`mutate locators --materialize <mutant> <dir>` and against `gen/locators`.
Each of its two tests fails on its mutant and passes on the locked unit.
Holes `locators-0017` and `locators-0018` describe the gaps.
