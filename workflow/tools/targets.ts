// Targets: what a unit is written in and how it is checked.
//
// One spec graph drives units of more than one target. Everything else (the lock, status,
// staleness, plan, redfirst, the lock forms, recheck, holes, trace and impact) is the same for
// every target; what differs sits behind the small interface below:
//
//   - which files of gen/<id>/ are read for traceability, and how (`analyze`);
//   - which constraint checks run and how the unit's checks are run (`check`, `runChecks`);
//   - which commands are not supported yet (`unsupported`).
//
// Which constraints apply is the constraint's `targets:` (default [ts]), read by
// specgraph.ts's inScope. Which files are implementation is the same rule for every target:
// everything outside check/ (and outside the tool's records and evidence).
//
// Two implementations: `ts` (TypeScript, node --test; in specgraph.ts) and `tla` (TLA+ models
// checked with TLC; in tla.ts). Nothing here is evaluated at load time beyond literals, because
// specgraph.ts and tla.ts import this module and each other.

import {
  type ClassifiedFailure,
  type FileAnalysis,
  type Spec,
  type TestRun,
  type UnitCheck,
  analyzeTsUnit,
  checkTsUnits,
  classifiedFailures,
  runTests,
} from './specgraph.ts';
import { analyzeTlaUnit, checkTlaUnits, runTlaChecks } from './tla.ts';

export const TARGET_NAMES = ['ts', 'tla'] as const;
export type TargetName = (typeof TARGET_NAMES)[number];
/** The target of a node that does not name one. */
export const DEFAULT_TARGET: TargetName = 'ts';

/** A run of a unit's checks alone (what redfirst reads): the run, and its failing checks classified. */
export interface ChecksRun {
  tests: TestRun;
  failures: ClassifiedFailure[];
}

export interface Target {
  readonly name: TargetName;
  /** The citations of the unit's files: requirements cited by the implementation and by checks (and, with detScan, a ts unit's source findings). */
  analyze(spec: Spec, id: string, detScan: boolean): FileAnalysis[];
  /** The constraint checks of units of this target and, unless runChecks is false, their checks. */
  check(spec: Spec, ids: string[], runChecks: boolean, opts: { handEdits?: boolean }): UnitCheck[];
  /** Run the unit's checks alone and classify the failing ones as assertion failures or errored. */
  runChecks(spec: Spec, id: string): ChecksRun;
  /** null when the command is supported for units of this target, else why not. */
  unsupported(command: 'mutate' | 'compare'): string | null;
}

const TS: Target = {
  name: 'ts',
  analyze: (spec, id, detScan) => analyzeTsUnit(spec, id, detScan),
  check: (spec, ids, runChecks, opts) => checkTsUnits(spec, ids, runChecks, opts),
  runChecks: (spec, id) => {
    const tests = runTests(spec.root, id);
    return { tests, failures: classifiedFailures(spec.root, tests.output) };
  },
  unsupported: () => null,
};

const TLA: Target = {
  name: 'tla',
  analyze: (spec, id) => analyzeTlaUnit(spec, id),
  check: (spec, ids, runChecks, opts) => checkTlaUnits(spec, ids, runChecks, opts),
  runChecks: (spec, id) => runTlaChecks(spec, id),
  unsupported: (command) => `${command} is not yet supported for target tla`,
};

export function targetNamed(name: TargetName): Target {
  return name === 'tla' ? TLA : TS;
}

/** The target of unit `id`: its node's, or ts for a unit without a node. */
export function targetOf(spec: Spec, id: string): Target {
  return targetNamed(spec.nodes.get(id)?.target ?? DEFAULT_TARGET);
}
