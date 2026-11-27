# Briefs

Task briefs for the roles of the workflow (`../README.md`, "Roles"). Each is a
template: the coordinator fills in the placeholders (`<workflow>`,
`<project-root>`, `<unit>`, `<node-file>`, `<dependencies>`, `<scratch-dir>`
and any brief-specific ones listed in its header) and hands the result to a
fresh agent. Each header says who spawns the brief, what to fill in, and what
the role may and may not read.

| Brief | Role | Used when |
|---|---|---|
| `coordinator.md` | coordinator | always: the playbook of the session that runs the workflow |
| `spec-author.md` | spec author | a new behaviour node is written (full generation, step 1) |
| `spec-reviser.md` | spec reviser | an existing node absorbs rulings, decisions, holes or a dependency's changed contract (full generation, step 1) |
| `implementer.md` | implementer | full generation, step 2, in parallel with the check writer |
| `check-writer.md` | check writer | full generation, step 2, in parallel with the implementer |
| `adversary-code.md` | adversarial code reviewer | full generation, step 3, each round; narrowed in "Changing a requirement", step 5 |
| `adversary-checks.md` | adversarial check reviewer (mutation testing) | as `adversary-code.md`, alongside it |
| `port-tests.md` | check writer | full generation, step 4: accepted adversary tests join the unit's checks |
| `selective-checks.md` | check writer | "Changing a requirement", steps 1–2: new checks for the changed IDs, run red first |
| `selective-code.md` | implementer | "Changing a requirement", steps 3–4: rewrite the files citing failing requirements |

Blindness rules, common to all briefs:

- the implementer never reads checks;
- the check writer never reads the implementation (it imports and runs it);
- adversaries read everything but write nothing in the project;
- nobody reads another agent's scratch directory; files are handed over by the
  coordinator.
