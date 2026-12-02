// Targets: what a unit is written in and how it is checked; the built-in targets, registered here.
//
// One spec graph drives units of more than one target. Everything else (the lock, status,
// staleness, plan, redfirst, the lock forms, recheck, holes, trace and impact) is the same for
// every target; what differs sits behind the interface of target-api.ts. A target is known by
// the name nodes and constraints use (`target:`, `targets:`), a plain string.
//
// Which constraints apply is the constraint's `targets:` (default: the default target), read
// by specgraph.ts's inScope. Which files are implementation is the same rule for every target:
// everything outside check/ (and outside the tool's records and evidence).
//
// Two targets are built in for now: `ts` (TypeScript, node --test; in specgraph.ts) and `tla`
// (TLA+ models checked with TLC; in tla.ts). Nothing here is evaluated at load time beyond
// literals, because specgraph.ts and tla.ts import this module and each other.

import { type ClassifiedFailure, type Spec, type TestRun, analyzeTsUnit, classifiedFailures, runTests, tsContract, tsFindings, tsReadNodeKeys } from './specgraph.ts';
import { MECHANISED_TLA, TLA_NODE_KEYS, analyzeTlaUnit, runTlaChecks, tlaDependencyError, tlaFindings, tlaReadNodeKeys, tlaStatusNotes, tlaValidateNode } from './tla.ts';
import type { BehaviourNode } from './specgraph.ts';
import { type CitationForms, TARGET_API, type Target as TargetApi, type TargetFindings } from './target-api.ts';

/** The target of a node that does not name one, and of a constraint without `targets:`. */
export const DEFAULT_TARGET = 'ts';

/** A run of a unit's checks alone (what redfirst reads): the run, and its failing checks classified. */
export interface ChecksRun {
  tests: TestRun;
  failures: ClassifiedFailure[];
}

/**
 * A built-in target: the descriptive members of target-api.ts's Target, and the operations it
 * has not taken over yet.
 */
export interface Target extends Pick<TargetApi, 'api' | 'name' | 'description' | 'runner' | 'runnerInRecords' | 'evidenceDirs' | 'constraintLibrary' | 'mechanised' | 'analyze' | 'citationForms' | 'findings' | 'nodeKeys' | 'readNodeKeys' | 'validateNode' | 'contract' | 'dependencyError'> {
  /** Notes under a node in status and trace: `target` extends the core's target note of the target's own nodes. */
  statusNotes?(node: BehaviourNode, spec: Spec): { target?: string; notes: string[] };
  /** Run the unit's checks: the run record `check` reports. */
  run(spec: Spec, id: string): TestRun;
  /** Run the unit's checks alone and classify the failing ones as assertion failures or errored. */
  runChecks(spec: Spec, id: string): ChecksRun;
  /** null when the command is supported for units of this target, else why not. */
  unsupported(command: 'mutate' | 'compare'): string | null;
}

/** Requirement IDs the ts target checks mechanically, and how. Others are reported as `manual`. */
export const MECHANISED_TS: Record<string, string> = {
  'BOUND-1': 'import specifiers',
  'BOUND-2': 'index.ts exports vs contract declarations',
  'BOUND-3': 'check/ imports of the unit',
  'NODEPS-1': 'import specifiers',
  'TS-1': 'tsc (compiler API) over the unit',
  'TS-2': 'tsconfig erasableSyntaxOnly + .ts relative import extensions',
  'TS-3': 'AST scan for any / as / <T> casts',
  'DET-1': 'AST scan for Math.random, Date, performance, process.hrtime (ordering leakage not mechanised)',
  'DET-2': 'AST scan for node:crypto random functions',
  'NQ-1': 'presence of an NQ-1 test',
  'TRACE-1': 'test names',
  'TRACE-2': '// req: and // req-none: comments',
  'TRACE-3': 'cited IDs exist',
};

/** The ts target's notation in the core's traceability messages. */
const TS_FORMS: CitationForms = {
  cites: { req: '// req:', 'req-none': '// req-none:', test: 'test name', 'skipped-test': 'test name', suite: 'test name' },
  missingCheck: 'no test in gen/{unit}/check/ whose name starts with {id}',
  missingImpl: 'no // req: {id} in gen/{unit}/ (outside check/) and no // req-none: in index.ts',
};

const TS: Target = {
  api: TARGET_API,
  name: 'ts',
  description: 'TypeScript units, checked with node --test',
  runner: 'node --test',
  evidenceDirs: [],
  constraintLibrary: '../constraints',
  mechanised: MECHANISED_TS,
  // `randomness:` is read on every node and refused on none (a key of no target's nodeKeys).
  readNodeKeys: (fm, report) => tsReadNodeKeys(fm, report),
  contract: (section) => tsContract(section),
  analyze: (unit, opts) => analyzeTsUnit(unit.spec, unit.id, opts.scan),
  citationForms: TS_FORMS,
  findings: (units) => tsFindings(units),
  run: (spec, id) => runTests(spec.root, id),
  runChecks: (spec, id) => {
    const tests = runTests(spec.root, id);
    return { tests, failures: classifiedFailures(spec.root, tests.output) };
  },
  unsupported: () => null,
};

const TLA: Target = {
  api: TARGET_API,
  name: 'tla',
  description: 'TLA+ models, checked with TLC',
  runner: 'tlc',
  runnerInRecords: true,
  evidenceDirs: ['traces'],
  constraintLibrary: '../constraints',
  // A getter: tla.ts may not have finished evaluating when this module does (they import each other).
  get mechanised() {
    return MECHANISED_TLA;
  },
  get nodeKeys() {
    return TLA_NODE_KEYS;
  },
  readNodeKeys: (fm, report) => tlaReadNodeKeys(fm, report),
  validateNode: (node, spec, report) => tlaValidateNode(node, spec, report),
  dependencyError: (dependant, dependency) => tlaDependencyError(dependant, dependency),
  statusNotes: (node, spec) => tlaStatusNotes(node, spec),
  analyze: (unit) => analyzeTlaUnit(unit.spec, unit.id),
  // TLA-7 is the tla target's traceability; it does not mechanise TRACE-1..3, so the core uses these words nowhere yet.
  citationForms: {
    cites: { req: '\\* req:', 'req-none': '\\* req-none:', test: 'check', 'skipped-test': 'check', suite: 'check' },
    missingCheck: 'no check of gen/{unit}/check/ cites {id}',
    missingImpl: 'no \\* req: {id} in the model (gen/{unit}/*.tla) and no \\* req-none:',
  },
  findings: (units) => {
    const out = new Map<string, TargetFindings>();
    for (const u of units) {
      const { findings, warnings } = tlaFindings(u.spec, u.id);
      out.set(u.id, { byRequirement: findings, warnings });
    }
    return out;
  },
  run: (spec, id) => runTlaChecks(spec, id).tests,
  runChecks: (spec, id) => runTlaChecks(spec, id),
  unsupported: (command) => `${command} is not yet supported for target tla`,
};

/** The targets this tool knows, in the order messages list them. */
export function targets(): readonly Target[] {
  return [TS, TLA];
}

/** The evidence directories of every known target. */
export const evidenceDirs = (): string[] => [...new Set(targets().flatMap((t) => t.evidenceDirs))];

/** The names of the known targets, in order. */
export const targetNames = (): string[] => targets().map((t) => t.name);

/** The target called `name`; the default target for a name no target has (the graph reports it). */
export function targetNamed(name: string): Target {
  return targets().find((t) => t.name === name) ?? TS;
}

/** The target of unit `id`: its node's, or the default target for a unit without a node. */
export function targetOf(spec: Spec, id: string): Target {
  return targetNamed(spec.nodes.get(id)?.target ?? DEFAULT_TARGET);
}
