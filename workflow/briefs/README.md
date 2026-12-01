# Briefs

Task briefs for the roles of the workflow (`../README.md`, "Roles"). Each is a
template: the coordinator fills in the placeholders (`<workflow>`,
`<project-root>`, `<unit>`, `<node-file>`, `<dependencies>`, `<scratch-dir>`
and any brief-specific ones listed in its header) and hands the result to a
fresh agent. Each header says who spawns the brief, what to fill in, and what
the role may and may not read.

| Brief | Role | Used when |
|---|---|---|
| `../ADOPTING.md` | coordinator | first: getting the tool and setting up a project, new or existing, before `coordinator.md` applies |
| `coordinator.md` | coordinator | always: the playbook of the session that runs the workflow |
| `../WRITING-SPECS.md` | spec author, spec reviser, coordinator, adjudication reviewer | whenever a node, decision, upstream record or hole is written, edited or reviewed: how to word spec text, with a checklist |
| `spec-author.md` | spec author | a new behaviour node is written (full generation, step 1) |
| `spec-reviser.md` | spec reviser | an existing node absorbs rulings, decisions, holes, `adv-` tests to promote or a dependency's changed contract (full generation, step 1; the node edit before "Changing a requirement", when delegated) |
| `implementer.md` | implementer | full generation, step 2, in parallel with the check writer; the code of a blind reimplementation |
| `check-writer.md` | check writer | full generation, step 2, in parallel with the implementer: the tests and `check/compare.ts` |
| `model-author.md` | model author | a unit with `target: tla`: full generation, step 2, in parallel with the property writer; the model of a blind reimplementation or, narrowed, of a selective patch |
| `property-writer.md` | property writer | a unit with `target: tla`: full generation, step 2, in parallel with the model author: the property modules and TLC configurations, with a bound for each and a reachability witness for each scenario the node says is reachable; narrowed to the changed IDs in "Changing a requirement", step 2 |
| `adversary-model.md` | adversarial model reviewer | a unit with `target: tla`: full generation, step 3, each round, in place of the code and check adversaries; narrowed in "Changing a requirement": vacuity, witnesses, bounds, guards stronger than the rules |
| `adversary-code.md` | adversarial code reviewer | full generation, step 3, each round; narrowed in "Changing a requirement", step 7; may use `compare` against an earlier generation |
| `adversary-checks.md` | adversarial check reviewer | as `adversary-code.md`, alongside it: runs `mutate`, writes semantic mutants, classifies every survivor, writes a killing test for each gap; in "Changing a requirement", steps 6–7, works from `mutate --changed` and classifies the changed set's survivors the coordinator has not |
| `port-tests.md` | check writer | full generation, step 4: accepted adversary tests join the unit's checks as `adv-` files |
| `adjudication-review.md` | adjudication reviewer | full generation, step 5, and "Changing a requirement", step 7: the coordinator's rulings, read against the node, before the lock |
| `selective-checks.md` | check writer | "Changing a requirement", step 2: new checks (and `check/compare.ts` cases) for the changed IDs `plan` lists, written but not run; the coordinator then runs `redfirst` (selective patch) or, after the code is rewritten, `compare` (blind reimplementation) |
| `selective-code.md` | implementer | "Changing a requirement", steps 4–5: rewrite the files citing the requirements `redfirst` captured; also the files a failing `recheck` names, after a constraint change or a dependency's change behind its contract |

Blindness rules, common to all briefs:

- the implementer never reads checks;
- the check writer never reads the implementation (it imports and runs it);
- the model author never reads the property modules or cfgs; the property
  writer reads the model only as far as the node's `## Contract` fixes it (it
  names the model's constants, variables and operators and runs it through
  the tool);
- adversaries read everything but write nothing in the project, except the
  evidence the tool writes for them (`mutation.json`, through `mutate`);
- a selective implementer may see failing test names and expected-versus-actual
  output, never test source;
- the adjudication reviewer took no part in the unit and sees the node and the
  hole records, not the coordinator's messages;
- nobody reads another agent's scratch directory; files are handed over by the
  coordinator.
