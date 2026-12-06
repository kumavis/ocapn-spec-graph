# Evidence from the full mutation run of 2026-12-06 on `messages`

`mutation-2026-12-06/` holds the killing tests the check adversary wrote for
the 6 `gap` survivors of the full mechanical mutation run (1,020 mutants, 891
killed, 18 timed out, 110 survived, 1 invalid: 103 classified `equivalent`,
6 `gap`, 1 `unpromised`; the classes and notes are in
`gen/messages/mutation.json`). Each test loads the unit from the absolute
path in the environment variable `MESSAGES_UNIT` (an `index.ts`), and the
units it depends on from the directories next to that unit's, so the same
assertions run against a mutated tree written by `mutate messages
--materialize <mutant> <dir>` and against `gen/messages`. Each fails on its
mutants and passes on the locked unit. Holes `messages-0014` and
`messages-0015` describe the gaps; `messages-0016` is the spec gap the
`unpromised` survivor shows.
