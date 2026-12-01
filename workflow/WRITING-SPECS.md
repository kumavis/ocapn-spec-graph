# Writing spec text

How to write the text of a spec graph: behaviour nodes, decisions, upstream
records and holes. For a spec author, agent or person, who has read
`ADOPTING.md`. Keep it open while writing, and review with the checklist in
section 11. The README gives formats and commands (its section names are
quoted below); this guide says what to put in them.

## 1. What the text is for

The **spec graph** is a linked graph of **spec items**: requirements (grouped
in behaviour nodes), constraints, decisions, upstream records and holes. Each
item has an id; items link to each other through typed frontmatter fields the
tool checks and follows; every requirement links to the code and tests that
realise it. The spec is the product people edit. Code is downstream of it, and
kept: after a spec edit the code takes the smallest change the edit allows
("Changing a requirement"), and is rebuilt from scratch only when the spec has
diverged from it too far for that. Agents make those changes from the text
alone, so a passage is good spec text when:

1. **It is self-contained.** A reader with no access to the owner, to any
   conversation or to any other implementation can tell from the text alone
   what happens for every input the contract admits.
2. **It is exact.** Every value, unit, bound, order and error is stated.
3. **Two authors working blind would agree.** An implementer and a test
   writer, each seeing only the node, the contracts it uses and the
   constraints, and not each other's work, would agree on every input.
4. **Every statement is checkable or explicitly outside the contract**: a
   test, property check or vector would fail if it were false, or the text
   says the behaviour is not promised.

Two kinds of sentence fail whatever else they say: who chose ("the owner
said", "PM judgment", "agreed in review"), which says nothing about
behaviour, and a pointer elsewhere ("as implementation X does", "same as
before", "see the discussion"), which the reader cannot follow. Neither is
spec text, as content or as reason. Who may change a choice is a decision's
`status` (section 4); an outside source is a pinned upstream record (section
5); who said what, and when, is in git history.

## 2. The items and their links

- **Requirement**: a bullet with a bold ID (`**SLUG-LEN-1**`) in a node's
  `## Requirements`; one rule. The lock hashes each one's text separately.
- **Behaviour node** (`spec/nodes/<id>.md`): what one **unit**, the code in
  `gen/<id>/`, does: its **contract** (exported declarations, and prose for
  what types cannot say), requirements, **vectors** (worked examples) and the
  decisions it follows. Links: `depends`, `upstream`.
- **Constraint node** (`spec/constraints/<id>.md`): requirements on all code
  in its `scope`, checked by the tool.
- **Decision** (`spec/decisions/<id>.md`): one choice between legitimate
  behaviours. Links: `affects` (requirement IDs, or a node id for all its
  requirements), `sources` (`upstream:<id>` only: nothing checks other
  entries, so they rot).
- **Upstream record** (`spec/upstream/<id>.md`): one section of a pinned
  external document, by lines and hash. Links: `source` (a repository named in
  `spec/sources.json`, and a path), `affects`.
- **Hole** (`spec/holes/<id>.md`): a finding against the spec, code or
  checks. Links: `about` (requirement or node ids), `applied`, `evidence`.
- **Links to code**: `// req: <ID>` on the code that exists because of a
  requirement (`// req-none: <ID> — <why>` in `index.ts` if none does), and
  test names that start with the IDs they check (`test('SLUG-LEN-1: ...')`);
  `\* req:` and `\* check:` in a TLA+ unit. The `traceability` constraint
  requires them in both directions.

`trace <REQ-ID>` lists the code and tests citing a requirement;
`trace <file>[:<line>]` goes back to requirements. `impact <id>...` takes a
decision, upstream record, hole, requirement or node id and lists, per unit,
the requirements reached (with their share of the unit), the tests and code
citing them, and the dependent units. `holes --owner` lists open holes of
class `decision` and `upstream-gap` and decisions whose status is
`needs-owner` or `open`, by title. `status` validates every link and warns
about requirements no decision or upstream record affects. The tool follows
frontmatter only: an id mentioned in prose is not a link.

## 3. Writing a requirement

**One checkable statement per ID.** A bullet saying two things that could
change separately is two requirements. IDs are never renumbered or reused; a
void requirement becomes a one-line "Withdrawn: …" bullet.

**State everything a caller can observe**: *inputs*, with their domain, edge
values (empty, zero, the maximum) and whether bounds are inclusive;
*outputs*, exactly; *errors*, with class and `code`, and which is reported
when faults coincide; the *order of checks*, which decides that; *limits*,
when they are checked and what exceeding one does; the *unit* of every number
("64 UTF-16 code units", not "64"). Write invisible or ambiguous characters
as escapes (`"\u00a0"`).

**Quantifiers have domains.** "Every", "any", "no" and "always" claim
something of a set: name it ("for every `title` of type `string`").

**Absolute claims** ("never", "nothing else is thrown", "does not affect the
output") are the commonest defect review finds in node prose: each was false
for some input nobody listed. Write each one *backed by a property* (a
requirement quantifying over a named domain, so a property check can draw
inputs from it: SLUG-ERR-3 below) or *bounded by listed cases* ("throws only
as SLUG-ERR-1 and SLUG-ERR-2 state"). If you can do neither, delete it.

**Contract, requirements or vectors.** The place decides what a later change
costs. `## Contract` holds declarations, and prose only for what types cannot
say: any edit there, prose included, closes the selective path, forces a full
regeneration and marks every dependant `stale-dep`; keep numbers, defaults,
limits and codes out of it. `## Requirements` holds the rules; changing one
costs, at best, only the code and tests citing it. `## Vectors` holds
examples, each produced or checked by code the author ran and citing its IDs;
they pin edge cases and never replace a rule. What a node does not state is
not promised ("Closed world"); say "outside the contract" only where a reader
would otherwise assume a promise.

````
---
id: slug
kind: behaviour
depends: []
---
# Slug

Turns a title into a short lowercase ASCII string for use in a URL path.

## Contract

```ts
export function toSlug(title: string, maxLength?: number): string;
```

## Requirements

- **SLUG-MAP-1** The slug of `title` is made in three steps: every maximal
  run of UTF-16 code units other than `0`-`9`, `A`-`Z` and `a`-`z` becomes
  one `-`; `A`-`Z` become `a`-`z`; a leading and a trailing `-` are removed.
- **SLUG-LEN-1** `maxLength` counts UTF-16 code units; `undefined` means 64.
  A slug longer than `maxLength` is cut to its first `maxLength` code units,
  then a trailing `-` is removed.
- **SLUG-ERR-1** `maxLength` is checked before `title` is read: unless it is
  `undefined` or an integer from 1 to 256 inclusive, `toSlug` throws a
  `RangeError` with `code` `'SLUG_LIMIT'`.
- **SLUG-ERR-2** When the slug of SLUG-MAP-1 is empty, `toSlug` throws a
  `RangeError` with `code` `'SLUG_EMPTY'`.
- **SLUG-ERR-3** For every `title` of type `string` and every `maxLength` of
  type `number` or `undefined`, `toSlug` returns 1 to `maxLength` (or 64)
  characters from `0`-`9`, `a`-`z` and `-`, or throws as SLUG-ERR-1 or
  SLUG-ERR-2 states.

## Vectors

`toSlug(title, maxLength)`; `-` in the maxLength column: omitted.

| ID | title | maxLength | outcome | IDs |
|---|---|---|---|---|
| V1 | `"  --Tea & Cake--  "` | - | `"tea-cake"` | SLUG-MAP-1 |
| V2 | `"Caf\u00e9 au lait"` | - | `"caf-au-lait"` | SLUG-MAP-1 |
| V3 | `"alpha beta gamma"` | 12 | `"alpha-beta-g"` | SLUG-LEN-1 |
| V4 | `"alpha beta gamma"` | 11 | `"alpha-beta"` | SLUG-LEN-1 |
| V5 | `"!!!"` | 2.5 | throws `SLUG_LIMIT` | SLUG-ERR-1 |
| V6 | `"!!!"` | - | throws `SLUG_EMPTY` | SLUG-ERR-2 |

## Decisions

- No ASCII letter or digit is an error (SLUG-ERR-2; `slug-empty-is-error`).
- A long slug is cut at exactly `maxLength` (SLUG-LEN-1; `slug-hard-cut`).

## Open questions

- Whether letters outside ASCII are transliterated: hole `slug-0001`.
````

## 4. Writing a decision

A decision lets a reader who was not there understand a choice, its reason
and what reversing it would change.

- **Title**: the choice, as a sentence about behaviour. `holes --owner` shows
  titles alone; a title naming a topic, or an old choice, misleads.
- **`## Decision`**: the behaviour chosen, in full, so the requirements could
  be rewritten from it; then the reason, as consequences for callers, stored
  data, other parties or limits ("callers can size storage for it", never "the
  owner preferred it").
- **`## Alternatives`**: each legitimate alternative, with what would change
  (requirement IDs, vectors and their new outcomes, the contract) and the
  consequence that made it lose.
- **`affects`**: every requirement whose text would change if the choice were
  reversed, and no other, so `impact <id>` shows what reversing it touches.
- **`status`** says who may change the choice; the text never repeats it.
  `decided`: settled by the owner; only the owner changes it. `convention`:
  internal shape or style with no credible alternative; an agent may change
  it. `needs-owner`: a working default the requirements follow until the owner
  rules; required when the choice departs from or goes beyond an upstream
  source, affects compatibility with other implementations or stored data, is
  security-relevant, or sets a limit untrusted input can reach. `open`: no
  working choice; the behaviour is outside the contract until there is one.
  A choice the owner delegated ("decide it yourself") is an agent's choice,
  `convention` or `needs-owner` by these rules, until the owner settles it.

**Never in a decision**: who chose, proposed or confirmed it; where it was
said ("item 23", "the thread"); "same as X" or "X does the same" as the
reason; dates; the state of other items (section 7). Where another
implementation matters, it matters as a consequence: say what happens between
the two ("files from a writer that repeats keys are rejected"), and pin it as
an upstream record if a requirement rests on it. A survey of another
implementation's code (file and line citations, verdicts such as "same") is
not decision text: carry its findings into the reason and alternatives as
such consequences. Who ruled, and when, goes in the commit message that sets
the status.

**When the owner rules**, rewrite the record: `## Decision` states the ruled
choice in full, the losing choice moves to `## Alternatives`, the title
follows, the status changes. Never append a ruling under text it contradicts;
apply a ruling that settles several records to each of them.

**An unsettled choice** is a `needs-owner` or `open` record, which
`holes --owner` lists; a question kept only in a node's `## Open questions` is
listed and hashed by nothing, so that section names records and holes, no
more.
`status` warns about requirements no record affects: answer with a record
stating a real choice, or leave the warning; a record that says only who
chose adds nothing. A working default is written as firmly as a settled one:

```
---
id: slug-empty-is-error
kind: decision
status: needs-owner
affects: [SLUG-ERR-2]
---
# A title with no ASCII letter or digit is an error, not an empty slug

## Decision

When SLUG-MAP-1 leaves nothing (`"!!!"`, `""`), `toSlug` throws a
`RangeError` with `code` `'SLUG_EMPTY'`.

Reason: an empty slug gives a page its parent's path; an error makes the
caller choose a fallback.

## Alternatives

- **Return `""`**: SLUG-ERR-2 is withdrawn, SLUG-ERR-3 admits `""`, V6
  returns `""`; every caller building a path must check for it.
```

## 5. Upstream records

An upstream record is evidence that the requirements it `affects` were written
to agree with one section of a pinned document; once `fetch-upstream` has
cloned the source, `status` reports `upstream-changed` when those lines change.

- **The requirement restates; it never points.** "As the format's section on
  labels says" sends the reader to interpret a document. State the rule in
  full: the requirement must read the same with the record deleted.
- **One version.** `lines`, `sha256` and the summary describe the text at the
  commit `spec/sources.json` pins, and the requirements follow that text; a
  summary quoting another version contradicts the requirement it is linked to.
  A requirement departing from the pinned text has a decision with
  `sources: [upstream:<id>]` saying what it does instead.
- **When the pin moves**: change `commit`, run `fetch-upstream`; for each
  record `status` reports, re-cite the lines (`upstream-hash`), rewrite the
  summary, and bring the requirements into line or record a departure.
- **Another implementation** used as a source is pinned and recorded the same
  way: evidence for a requirement, never its definition.

```
---
id: codec-labels
kind: upstream
source: codecspec:format.md
section: Labels
lines: 3-6
sha256: <the hash upstream-hash prints for these lines>
affects: [CODEC-LBL-1]
---
A label is 1 to 255 bytes of UTF-8; labels starting with `$` are reserved.
```

## 6. Holes

A hole records a finding and what was done about it, so that someone who was
not there can apply the resolution and check that it was applied.

- **Title**: the finding, not the fix. **Body**: the readings, each as
  behaviour, and an input that tells them apart with its outcome under each;
  or the failing test or surviving mutant, its file in `evidence`.
- **`about`**: the requirement IDs (`impact <hole>` lists code and tests).
  **`class`** decides whether it blocks; `decision` and `upstream-gap` wait
  for the owner and appear in `holes --owner`.
- **`## Resolution`**, proposed while open: the requirement IDs to change, the
  new rule, and the vector that will tell the readings apart; once resolved,
  what was done, by requirement and vector ID, or the ruling and the node text
  it rests on. It is verified when that vector is in the node and a test
  citing it passes.
- A node that disagrees with a decision is a `contradiction` hole about the
  requirement, open (and blocking the lock) until the node is fixed.

```
---
id: slug-0001
kind: hole
about: [SLUG-MAP-1]
found-by: checker
class: decision
status: open
---
# Letters outside ASCII are replaced where a caller may expect transliteration

On `"Caf\u00e9 au lait"` SLUG-MAP-1 gives `"caf-au-lait"` (V2);
transliteration would give `"cafe-au-lait"`. Both are legitimate.

## Resolution

Proposed: keep SLUG-MAP-1 and record the choice in a decision affecting it,
V2 telling the readings apart; or add a requirement with a table of code units
and their ASCII letters, applied before SLUG-MAP-1, change V2 to
`"cafe-au-lait"`, and add a vector for a letter not in the table.
```

## 7. Keeping the graph true

Decisions, upstream records and holes are never hashed into a lock: correcting
one costs no regeneration, so correct it as soon as it is wrong.

- **Supersede in place**: rewrite the record (section 4). Two records on one
  question, both standing, leave the reader to guess which wins.
- **Delete what is void**: when the question no longer exists, delete the
  record and its line in the node's `## Decisions`; git keeps it. There is no
  "superseded" or "void" status, so a record that stays reads as live.
- **One choice per record**: when part of a choice is reversed, split the
  record or cut it to the part that stands.
- **Titles follow content**: reread the title whenever the text changes, and
  every number in it whenever a limit changes.
- **No statements about the current state of other items.** "The node still
  says 16 MiB", "awaiting the owner", "until upstream replaces X" are true the
  day they are written. Link instead (`affects`, `about`, an open hole); read
  the state from the item and from `status`, `holes` and `impact`.
- **Statuses in one place**, a decision's frontmatter: a node's `## Decisions`
  says what the node does and names the record, not its status.
- **Search before committing** for phrases of text that fails section 1:

```sh
grep -rniE "owner (said|wants|chose|asked)|judge?ment|same as|does the same|as before|see the (thread|discussion)|still says|awaiting|never confirmed|triaged" spec/
```

## 8. Granularity and size

A node is the unit of regeneration: an edit marks its unit stale, a contract
edit marks its dependants, and the selective path's thresholds count changed
requirements as a share of the node's.

- **Split a node** when its parts change independently, or when it runs past
  a few hundred lines. A node precise enough for two blind authors grows: one
  passed 1,300 lines, and every change to it touched all of it.
- **A split costs** a contract between the parts, precise enough to build
  against, and a `stale-dep` dependant whenever it changes. It saves the other
  parts from each change: compare `impact <id>` on a typical change.
- **Do not write a second implementation.** State what a caller observes:
  rules over inputs and outputs, invariants, limits, which error wins. Where
  exactness seems to need pseudocode, state the property it would guarantee
  and pin the hard cases with vectors. A node that must describe every state
  transition is a model in prose: make it a `tla` unit ("Targets"), or split.
- **At equal precision, shorter is better**: drop restatements, history, and
  reasons that belong in a decision.

## 9. Writing a change so that code survives it

The tier that follows an edit ("Changing a requirement") depends on where the
edit lands and how it is worded. From the cheapest: a **clarification** (no
code changes), a **selective patch** (only code and tests citing the changed
IDs), a **blind reimplementation** (all code; unchanged tests kept), a **full
regeneration**. To keep the cheapest tier open for a small change:

- **Leave `## Contract` alone** unless the exported surface changes.
- **Edit only the requirements whose behaviour changes.** Trailing spaces and
  blank lines do not count; rewrapping or rewording a bullet does. Tidy
  neighbouring bullets in a separate clarification.
- **Add rather than rewrite** when the change is a new case: a new ID at the
  end of its topic changes nothing else.
- **Declare** the edit a clarification (text changes, promised behaviour does
  not) or a behaviour change, with a vector that tells old from new.
- **Word a small change as the cases it changes.** A change to a property over
  all inputs or to a resource bound, or a removal of behaviour, takes a blind
  reimplementation whatever `plan` says.
- **Changes accumulate**: requirements changed by patches since the last full
  lock count together; by default `plan` advises rebuilding the code at 25% of
  the node and closes the selective path above 40%.
- Edits to the introduction or `## Decisions` alone are clarifications. Run
  `plan <id>` after an edit; if it reports more than you meant, find the
  stray edit.

## 10. Before and after

Defects review has found, each followed by its rewrite.

- **A ruling that is only attribution.** Before, the whole `## Decision`:
  "Checked against the other implementation at the owner's request: it does
  the same; the working choice stands." After, titled "A duplicate key in a
  table is a parse error": "`parseConfig` throws a `SyntaxError` with `code`
  `'CONFIG_DUP_KEY'` when a key occurs twice in one table, naming the line of
  the second occurrence. Reason: under 'first wins' or 'last wins', readers
  that choose differently disagree silently; an error shows the problem where
  the file is written."
- **A reason that is a role.** Before: "The limit is 1024. PM judgment."
  After: "A decoded string longer than 1024 UTF-16 code units is rejected with
  a `RangeError`, `code` `'CODEC_TOO_LONG'`, before it is allocated. Reason:
  senders are untrusted and the limit bounds the memory one value can claim;
  the longest string the format defines is 255 code units."
- **A title left behind by a reversal.** Before: title "Timestamps are
  written as seconds since the epoch", then "Ruling: reversed; use
  milliseconds." After: title and `## Decision` both say integer milliseconds
  since 1970-01-01T00:00:00Z; seconds are an alternative ("CODEC-TIME-1 and
  vectors T1-T4 change; two events in one second decode equal").
- **A stale statement about another item.** Before: "Default raised to 256
  MiB. The node still says 16 MiB; awaiting the owner on the cap." After: the
  decision states the default (268435456 bytes) and the cap, its title names
  both, and the node's disagreement is an open `contradiction` hole about
  QUEUE-OPT-1, titled "QUEUE-OPT-1 states a default of 16777216 bytes;
  queue-max-size chooses 268435456".
- **An absolute claim.** Before: "**CODEC-DEC-6** Decoding never throws
  anything but a CodecError." After: "**CODEC-DEC-6** For every `Uint8Array`
  input and every options value the contract admits, `decode` returns, or
  throws a `CodecError` whose `code` is listed in CODEC-ERR-1 to CODEC-ERR-5."
- **A loose statement.** Before: "Whitespace around keys is ignored." The
  implementer used `trim()`, which also removes U+00A0; the tests did not.
  After: "Leading and trailing U+0020 and U+0009 are removed from a key
  before it is compared or stored, and no other character is; a key then
  empty is a parse error (CONFIG-ERR-3)", with a vector: `"\u00a0port = 1"`
  has key `"\u00a0port"`.
- **A pointer instead of a rule.** Before: "Floats are encoded as the
  reference encoder does." After: "A `number` is encoded as `D` and its 8
  bytes in IEEE 754 binary64, big-endian; every NaN as
  `7f f8 00 00 00 00 00 00`."
- **An open question with no record; a status in two places.** Before,
  closing a node: "Should an empty document be an error? It returns `{}` for
  now", and "D3: duplicate keys are an error (`config-dup-keys`,
  needs-owner)" while that record is `decided`. After: a `needs-owner` record
  "An empty document parses to an empty table" that `## Open questions`
  names, and "D3: a duplicate key is a parse error (CONFIG-PARSE-4;
  `config-dup-keys`)."
- **An upstream record on another version; a void record standing.** Before:
  a summary saying "labels are at most 63 bytes", quoting a later draft,
  where the pinned lines and CODEC-LBL-1 say 255; and a `decided` record on a
  field the format no longer has, with "VOID" appended. After: the summary
  describes the pinned lines (a project that wants 63 moves the pin or
  records a departure); the void record is deleted, with its line in the node.

## 11. Checklist

- [ ] Nothing depends on the owner, a conversation, another implementation or
      "as before"; no attribution, dates or state of other items in the text.
- [ ] Every link is in frontmatter; `status` shows no errors.
- [ ] One checkable statement per requirement ID; no ID renumbered or reused.
- [ ] Inputs with domains, outputs, errors with class and code, order of
      checks, limits with units and when they are checked.
- [ ] Every quantifier names its domain; every absolute claim is a property
      over a named domain or a list of cases.
- [ ] Numbers and limits are in requirements, not contract prose.
- [ ] Each vector was produced or checked by code, cites its IDs and escapes
      invisible characters.
- [ ] Each decision's title states its current choice; `## Decision` states
      the behaviour in full and the reason as consequences; each alternative
      says what would change and why it lost.
- [ ] `affects` names exactly the requirements a reversal would change;
      `status` alone says who may change it; rulings were applied by
      rewriting, not appending.
- [ ] Every unsettled choice is a `needs-owner` or `open` record.
- [ ] Each requirement reads the same with its upstream records deleted;
      upstream summaries describe the pinned commit; departures are decisions.
- [ ] Each hole has readings and a distinguishing input, or evidence; each
      resolution names the requirement and vector IDs it adds or changes.
- [ ] No superseded or void record stands; no two records answer one question.
- [ ] The node is not a second implementation, and is split where its parts
      change independently.
- [ ] The edit touches only what changes; `## Contract` is untouched unless
      the surface changed; `plan <id>` reports what you meant.
