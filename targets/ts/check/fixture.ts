// Fixture projects of the reference targets (ts, with tla configured too): the core's fixture
// helpers, and TypeScript units for the graph of ../../../workflow/tools/check/fixture.ts.
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { ALPHA5_MD, ALPHA_MD, BETA_MD, type Fixture, PROTOCOL_CONSTRAINTS, REPO, constraintLibraryOf, handle } from '../../../workflow/tools/check/fixture.ts';

export * from '../../../workflow/tools/check/fixture.ts';

/** The reference targets, a sibling of the workflow directory (absent in a published copy of the workflow alone). */
export const REFERENCE_TARGETS = path.resolve(import.meta.dirname, '..', '..');

/**
 * The modules of the reference targets a fixture project of this file names in its
 * spec/config.json: ts, and tla when it is present beside it (a published copy of the ts
 * target alone has no tla directory; no test of this target needs it).
 */
const TLA_TARGET = path.join(REFERENCE_TARGETS, 'tla', 'target.ts');
export const FIXTURE_TARGETS: Record<string, string> = {
  ts: path.join(REFERENCE_TARGETS, 'ts', 'target.ts'),
  ...(fs.existsSync(TLA_TARGET) ? { tla: TLA_TARGET } : {}),
};

/** The spec/config.json of a fixture project of this file: the reference targets, ts the default, and `extra`. */
export function projectConfig(extra: Record<string, unknown> = {}): string {
  return JSON.stringify({ targets: FIXTURE_TARGETS, defaultTarget: 'ts', ...extra }, null, 2) + '\n';
}

/**
 * The constraint library a fixture project receives: the protocol's (`<workflow>/constraints/`)
 * and the reference targets' (each target's `constraintLibrary`), all copied into the fixture's
 * `spec/constraints/`.
 */
export const CONSTRAINT_LIBRARIES = [PROTOCOL_CONSTRAINTS, ...Object.entries(FIXTURE_TARGETS).map(([name, m]) => constraintLibraryOf(m, name))];

export const GOOD_FILES: Record<string, string> = {
  'spec/nodes/alpha.md': ALPHA_MD,
  'spec/nodes/beta.md': BETA_MD,
  'gen/alpha/index.ts': `export { add } from './add.ts';
export type { Pair } from './types.ts';
`,
  'gen/alpha/types.ts': `export type Pair = readonly [number, number];
`,
  'gen/alpha/add.ts': `// req: ALPHA-ADD-1, ALPHA-ADD-2
export function add(a: number, b: number): number {
  return a + b;
}
`,
  'gen/alpha/check/add.test.ts': `import test from 'node:test';
import assert from 'node:assert/strict';
import { add } from '../index.ts';

test('ALPHA-ADD-1: adds', () => {
  assert.equal(add(2, 3), 5);
});

test('ALPHA-ADD-2: commutes', () => {
  assert.equal(add(2, 3), add(3, 2));
});

test('NQ-1: constant time', () => {
  const t0 = performance.now();
  add(1, 2);
  assert.ok(performance.now() - t0 >= 0);
});
`,
  'gen/beta/index.ts': `import { add } from '../alpha/index.ts';

// req: BETA-DBL-1
export function double(x: number): number {
  return add(x, x);
}
`,
  'gen/beta/check/double.test.ts': `import test from 'node:test';
import assert from 'node:assert/strict';
import { double } from '../index.ts';

test('BETA-DBL-1, NQ-1: doubles', () => {
  assert.equal(double(4), 8);
});
`,
};

/**
 * Create a fixture project of the reference targets: spec/config.json naming them (projectConfig),
 * their constraint libraries and the protocol's, the ts target's tsconfig and package.json, a link
 * to the installed packages; `files` overrides/extends GOOD_FILES unless `bare` is set.
 */
export function makeFixture(files: Record<string, string> = {}, opts: { bare?: boolean } = {}): Fixture {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'specgraph-'));
  for (const lib of CONSTRAINT_LIBRARIES) if (fs.existsSync(lib)) fs.cpSync(lib, path.join(root, 'spec', 'constraints'), { recursive: true });
  fs.mkdirSync(path.join(root, 'spec', 'nodes'), { recursive: true });
  fs.writeFileSync(path.join(root, 'spec', 'config.json'), projectConfig());
  fs.copyFileSync(path.join(REFERENCE_TARGETS, 'ts', 'tsconfig.template.json'), path.join(root, 'tsconfig.json'));
  fs.writeFileSync(path.join(root, 'package.json'), '{ "private": true, "type": "module" }\n');
  // With npm workspaces the dependencies are hoisted to the workspace root.
  const nm = [path.join(REPO, 'node_modules'), path.join(REPO, '..', 'node_modules')].find((d) => fs.existsSync(path.join(d, 'typescript')));
  if (nm === undefined) throw new Error('typescript is not installed');
  fs.symlinkSync(nm, path.join(root, 'node_modules'), 'dir');
  const f = handle(root);
  for (const [rel, content] of Object.entries(opts.bare === true ? files : { ...GOOD_FILES, ...files })) f.write(rel, content);
  return f;
}

/**
 * A lock's stderr without its blind-split warnings (workflow/tools/workspace.ts): a fixture unit
 * is written straight into gen/, not through workspace and collect, so every lock warns that it
 * has no provenance; tests of the other warnings compare the rest.
 */
export const otherWarnings = (stderr: string): string => stderr.replace(/^warning: blind split[^\n]*\n/gm, '');

export const ALPHA5_FILES: Record<string, string> = {
  'spec/nodes/alpha.md': ALPHA5_MD,
  'gen/alpha/index.ts': `export { add } from './add.ts';
export { neg } from './neg.ts';
export { mul } from './mul.ts';
`,
  'gen/alpha/neg.ts': `// req: ALPHA-NEG-1
export function neg(x: number): number {
  return -x;
}
`,
  'gen/alpha/mul.ts': `// req: ALPHA-MUL-1, ALPHA-MUL-2
export function mul(a: number, b: number): number {
  return a * b;
}
`,
  'gen/alpha/check/more.test.ts': `import test from 'node:test';
import assert from 'node:assert/strict';
import { mul, neg } from '../index.ts';

test('ALPHA-NEG-1: negates', () => {
  assert.equal(neg(2), -2);
});

test('ALPHA-MUL-1: multiplies', () => {
  assert.equal(mul(2, 3), 6);
});

test('ALPHA-MUL-2: times zero', () => {
  assert.equal(mul(5, 0), 0);
});
`,
};
