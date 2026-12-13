// The ts target: units written in TypeScript, checked with node --test. Its module's default
// export is the TargetFactory of tools/target-api.ts; the core knows nothing else of it.

import * as fs from 'node:fs';
import * as path from 'node:path';
import type { CheckResult, CitationForms, Target, TargetFactory, TreeCapability } from '../../workflow/tools/target-api.ts';
import { runSupervisedAsync, setHost } from './host.ts';
import { analyzeFile, analyzeTsUnit, tsContract, tsReadNodeKeys } from './analyze.ts';
import { SELF as COMPARE_RUNNER } from './compare-runner.ts';
import { OPERATORS, implSources, loadProblem, syntaxProblem, unitMutants } from './mutants.ts';
import { classifiedFailures, findNodeModules, testFilesOf, tsRunChecks } from './tap.ts';
import { tsFindings } from './typecheck.ts';
import { tsDoctor, tsInit } from './setup.ts';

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

/** A copy of the project for a unit's tests: package.json, tsconfig.json, a link to node_modules (never copied). */
const tree: TreeCapability = {
  prepare(root, dest) {
    for (const f of ['package.json', 'tsconfig.json']) if (fs.existsSync(path.join(root, f))) fs.copyFileSync(path.join(root, f), path.join(dest, f));
    const nm = findNodeModules(root);
    if (nm !== null && !fs.existsSync(path.join(dest, 'node_modules'))) fs.symlinkSync(nm, path.join(dest, 'node_modules'), 'dir');
  },
  checks(treeRoot, unit) {
    const files = testFilesOf(treeRoot, unit);
    return files.length > 0 ? { files } : { error: `gen/${unit}/check/ has no *.test.ts files` };
  },
  async run(treeRoot, files, timeoutMs) {
    const r = await runSupervisedAsync(treeRoot, ['--test', '--test-reporter=tap', ...files], timeoutMs);
    const status = r.status === 0 ? 'pass' : r.status === 124 ? 'timeout' : 'fail';
    const failing: CheckResult[] = status === 'pass' ? [] : classifiedFailures(treeRoot, r.output).map((f) => ({ name: f.name, file: f.file, ids: f.ids, outcome: f.assertion ? 'assertion' : 'errored', error: f.error }));
    // A test file that failed as a whole (no test of it ran) is named by its path.
    const suspect = status === 'fail' && (failing.length === 0 || failing.some((f) => f.ids.length === 0 && f.name.endsWith('.ts')));
    return { status, exit: r.status, ms: r.ms, failing, suspect };
  },
  runHint: (dir, unit) => `run the unit's tests against it: cd ${dir} && node --test "gen/${unit}/check/**/*.test.ts"`,
};

const runnerArgs = (treeRoot: string, unit: string, mode: string, seed: number, count: number, out: string): string[] => [
  COMPARE_RUNNER,
  '--runner',
  mode,
  path.join(treeRoot, 'gen', unit, 'check', 'compare.ts'),
  path.join(treeRoot, 'gen', unit, 'index.ts'),
  String(seed),
  String(count),
  out,
];

const factory: TargetFactory = (host, name): Target => {
  setHost(host);
  return {
  api: 1,
  name,
  description: 'TypeScript units, checked with node --test',
  runner: 'node --test',
  evidenceDirs: [],
  // The target's constraint library, relative to this module.
  constraintLibrary: 'constraints',
  mechanised: MECHANISED_TS,
  // `randomness:` is read on every node and refused on none (a key of no target's nodeKeys).
  readNodeKeys: (fm, report) => tsReadNodeKeys(fm, report),
  contract: (section) => tsContract(section),
  analyze: (unit, opts) => analyzeTsUnit(unit.spec, unit.id, opts.scan),
  citationForms: TS_FORMS,
  // Tests added after a red-first run that close mutation gaps (README, "Changing a requirement").
  addedChecks: {
    allows: (rel) => /^adv-[^/]*\.test\.ts$/.test(path.posix.basename(rel)),
    files: 'adv-*.test.ts files',
    added: 'adv- files added',
  },
  traceFile: (abs, rel, inCheck) => (abs.endsWith('.ts') ? analyzeFile(abs, rel, inCheck || abs.endsWith('.test.ts'), { detScan: false, randomness: false }) : null),
  findings: (units) => tsFindings(units),
  // An in-place unit's checks: the .test.ts files among those its node names, run from the spec root.
  runChecks: (unit, opts) => tsRunChecks(unit.root, unit.id, opts?.timeoutMs, unit.node?.inPlace?.checks),
  tree,
  // In-place units: a node's `code:` and `checks:` name existing TypeScript where it is (README, "In-place units").
  inPlace: true,
  mutation: {
    operators: OPERATORS,
    sourceFile: 'an implementation .ts file',
    sources: (root, unit) => implSources(root, unit),
    mutants: (sources) => unitMutants(sources),
    problem: (file, text) => syntaxProblem(file, text),
    loads: (treeRoot, unit, file) => loadProblem(treeRoot, unit, file),
  },
  comparison: {
    casesFile: 'check/compare.ts',
    cases: (treeRoot, unit, seed, count, out) => ({ args: runnerArgs(treeRoot, unit, 'cases', seed, count, out), out }),
    bench: (treeRoot, unit, seed, count, out) => ({ args: runnerArgs(treeRoot, unit, 'bench', seed, count, out), out }),
  },
  // init: the strict tsconfig.json at the spec root, ES modules for gen/; doctor: those and the packages.
  init: (ctx) => tsInit(ctx),
  doctor: (ctx) => tsDoctor(ctx),
  };
};

export default factory;
