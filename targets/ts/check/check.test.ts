import assert from 'node:assert/strict';
import './host.ts';
import test from 'node:test';
import { checkUnits, loadSpec, type ReqResult } from '../../../workflow/tools/specgraph.ts';
import { type Fixture, GOOD_FILES, makeFixture } from '../../../workflow/tools/check/fixture.ts';

/** Run the constraint checks (without unit tests) and index the results by requirement ID. */
function results(f: Fixture, id: string): Map<string, ReqResult> {
  const [u] = checkUnits(loadSpec(f.root), [id], false);
  assert.ok(u);
  return new Map(u.results.map((r) => [r.id, r]));
}

function expectOnly(f: Fixture, id: string, failing: string[], match?: RegExp): ReqResult[] {
  const rs = results(f, id);
  const bad = [...rs.values()].filter((r) => r.status === 'fail');
  assert.deepEqual(
    bad.map((r) => r.id).sort(),
    [...failing].sort(),
    bad.map((r) => `${r.id}: ${r.findings.map((x) => `${x.file}:${x.line} ${x.message}`).join('; ')}`).join('\n'),
  );
  if (match) assert.match(bad.flatMap((r) => r.findings.map((x) => `${x.file}:${x.line} ${x.message}`)).join('\n'), match);
  return bad;
}

test('check: the good fixture passes every mechanised requirement and its tests', () => {
  const f = makeFixture();
  try {
    const r = f.run('check');
    assert.equal(r.code, 0, r.stdout);
    assert.match(r.stdout, /check gen\/alpha\/ {2}OK/);
    assert.match(r.stdout, /manual NQ-2/);
    assert.match(r.stdout, /pass {3}tests .*3\/3 passed/);
    assert.match(r.stdout, /check: 2 unit\(s\), 0 failed/);
    const statuses = [...results(f, 'alpha').values()].map((x) => `${x.id}=${x.status}`);
    for (const id of ['BOUND-1', 'BOUND-2', 'BOUND-3', 'NODEPS-1', 'TS-1', 'TS-2', 'TS-3', 'DET-1', 'DET-2', 'NQ-1', 'TRACE-1', 'TRACE-2', 'TRACE-3']) {
      assert.ok(statuses.includes(`${id}=pass`), `${id} should pass: ${statuses.join(' ')}`);
    }
  } finally {
    f.cleanup();
  }
});

const cases: { name: string; unit: string; failing: string[]; match?: RegExp; files?: Record<string, string>; mutate?: (f: Fixture) => void }[] = [
  {
    name: 'BOUND-1: import of a unit not in depends',
    unit: 'alpha',
    failing: ['BOUND-1'],
    match: /gen\/alpha\/add\.ts:1 imports gen\/beta, which is not in depends/,
    mutate: (f) => f.write('gen/alpha/add.ts', `import type {} from '../beta/index.ts';\n` + (GOOD_FILES['gen/alpha/add.ts'] ?? '')),
  },
  {
    name: 'BOUND-1: dependency used other than through its index.ts',
    unit: 'beta',
    failing: ['BOUND-1'],
    match: /dependency alpha may be used only through gen\/alpha\/index\.ts/,
    mutate: (f) => f.edit('gen/beta/index.ts', "'../alpha/index.ts'", "'../alpha/add.ts'"),
  },
  {
    name: 'BOUND-1: dynamic import outside the unit',
    unit: 'alpha',
    failing: ['BOUND-1', 'TS-1'],
    match: /imports '\.\.\/\.\.\/x\.ts', which is outside gen\//,
    files: { 'gen/alpha/dyn.ts': `export const load = (): Promise<unknown> => import('../../x.ts');\n` },
  },
  {
    name: 'BOUND-2: export not in the contract',
    unit: 'alpha',
    failing: ['BOUND-2'],
    match: /gen\/alpha\/add\.ts:\d+ index\.ts exports 'sub', which is not in the contract/,
    mutate: (f) => {
      f.write('gen/alpha/add.ts', (GOOD_FILES['gen/alpha/add.ts'] ?? '') + 'export const sub = (a: number, b: number): number => a - b;\n');
      f.write('gen/alpha/index.ts', `export * from './add.ts';\nexport type { Pair } from './types.ts';\n`);
    },
  },
  {
    name: 'BOUND-2: contract name not exported',
    unit: 'alpha',
    failing: ['BOUND-2'],
    match: /spec\/nodes\/alpha\.md:\d+ contract name 'Pair' is not exported/,
    mutate: (f) => f.edit('gen/alpha/index.ts', "export type { Pair } from './types.ts';\n", ''),
  },
  {
    name: 'BOUND-3: check reaches around index.ts',
    unit: 'alpha',
    failing: ['BOUND-3'],
    match: /add\.test\.ts:3 imports '\.\.\/add\.ts'/,
    mutate: (f) => f.edit('gen/alpha/check/add.test.ts', "from '../index.ts'", "from '../add.ts'"),
  },
  {
    name: 'NODEPS-1: npm package and un-prefixed built-in',
    unit: 'alpha',
    failing: ['NODEPS-1', 'BOUND-1', 'TS-1'],
    match: /imports npm package 'left-pad'[\s\S]*built-in 'fs' must be imported as 'node:fs'/,
    files: { 'gen/alpha/x.ts': `import 'left-pad';\nimport * as fs from 'fs';\nexport const y = fs.sep;\n` },
  },
  {
    name: 'TS-1: type error located in the unit',
    unit: 'alpha',
    failing: ['TS-1'],
    match: /gen\/alpha\/bad\.ts:1 TS2322/,
    files: { 'gen/alpha/bad.ts': `export const n: number = 'nope';\n` },
  },
  {
    name: 'TS-1: suppression directives are rejected',
    unit: 'alpha',
    failing: ['TS-1'],
    match: /bad\.ts:1 type-check suppression directive/,
    files: { 'gen/alpha/bad.ts': `// @ts-expect-error\nexport const n: number = 'nope';\n` },
  },
  {
    name: 'TS-2: non-erasable syntax',
    unit: 'alpha',
    failing: ['TS-2'],
    match: /bad\.ts:1 TS1294/,
    files: { 'gen/alpha/bad.ts': `export enum E { A }\n` },
  },
  {
    name: 'TS-2: relative import without .ts extension',
    unit: 'alpha',
    failing: ['TS-2'],
    match: /relative import '\.\/types\.js' must carry the \.ts extension/,
    mutate: (f) => f.edit('gen/alpha/index.ts', "'./types.ts'", "'./types.js'"),
  },
  {
    name: 'TS-3: any, as, and <T> casts (<T> is also non-erasable: TS-2)',
    unit: 'alpha',
    failing: ['TS-3', 'TS-2'],
    match: /bad\.ts:1 `any` type[\s\S]*bad\.ts:2 cast `as string`[\s\S]*bad\.ts:3 cast `<string>`/,
    files: { 'gen/alpha/bad.ts': `export const a: any = 1;\nexport const b = (1 as unknown) as string;\nexport const c = <string>(<unknown>1);\n` },
  },
  {
    name: 'TS-3: as const and // narrow: casts are allowed',
    unit: 'alpha',
    failing: [],
    files: {
      'gen/alpha/ok.ts': `export const k = [1, 2] as const;
export function f(x: unknown): string {
  if (typeof x !== 'string') throw new TypeError('x');
  // narrow: checked typeof above
  const s = x as string;
  return (x as string) + s; // narrow: checked typeof above
}
`,
    },
  },
  {
    name: 'DET-1: Date, Math.random, performance, process.hrtime',
    unit: 'alpha',
    failing: ['DET-1'],
    match: /bad\.ts:1 references Date[\s\S]*bad\.ts:2 references Math\.random[\s\S]*bad\.ts:3 references performance[\s\S]*bad\.ts:4 references process\.hrtime[\s\S]*bad\.ts:5 references Date/,
    files: {
      'gen/alpha/bad.ts': `export const a = Date.now();
export const b = Math.random();
export const c = performance.now();
export const d = process.hrtime.bigint();
export const e = new globalThis.Date(0);
`,
    },
  },
  {
    name: 'DET-1: type-only Date and timing inside check/ are allowed',
    unit: 'alpha',
    failing: [],
    files: {
      'gen/alpha/ok.ts': `export type Clock = () => Date;\nexport const obj = { Date: 1, performance: 2 };\nexport const v = obj.Date + obj.performance;\n`,
      'gen/alpha/check/timing.test.ts': `import test from 'node:test';\ntest('NQ-1: timing', () => { performance.now(); Date.now(); });\n`,
    },
  },
  {
    name: 'DET-2: node:crypto random functions without randomness: true',
    unit: 'alpha',
    failing: ['DET-2'],
    match: /bad\.ts:1 imports randomBytes[\s\S]*bad\.ts:3 calls crypto randomUUID[\s\S]*bad\.ts:4 calls crypto getRandomValues/,
    files: {
      'gen/alpha/bad.ts': `import { randomBytes, createHash } from 'node:crypto';
import * as c from 'node:crypto';
export const a = (): string => c.randomUUID() + String(randomBytes(1)[0]) + createHash('sha256').digest('hex');
export const b = (): Uint8Array => crypto.getRandomValues(new Uint8Array(1));
`,
    },
  },
  {
    name: 'DET-2: allowed when the node declares randomness: true',
    unit: 'alpha',
    failing: [],
    mutate: (f) => {
      f.edit('spec/nodes/alpha.md', 'depends: []', 'depends: []\nrandomness: true');
      f.write('gen/alpha/rnd.ts', `import { randomBytes } from 'node:crypto';\nexport const r = (): Buffer => randomBytes(4);\n`);
    },
  },
  {
    name: 'NQ-1: no scaling test',
    unit: 'alpha',
    failing: ['NQ-1'],
    match: /no test whose name starts with NQ-1/,
    mutate: (f) => f.edit('gen/alpha/check/add.test.ts', "test('NQ-1: constant time'", "test('ALPHA-ADD-1: constant time'"),
  },
  {
    name: 'TRACE-1: requirement without a test',
    unit: 'alpha',
    failing: ['TRACE-1'],
    match: /spec\/nodes\/alpha\.md:20 no test .* starts with ALPHA-ADD-2/,
    mutate: (f) => f.edit('gen/alpha/check/add.test.ts', "test('ALPHA-ADD-2: commutes'", "test.skip('ALPHA-ADD-2: commutes'"),
  },
  {
    name: 'TRACE-2: requirement without // req:',
    unit: 'alpha',
    failing: ['TRACE-2'],
    match: /alpha\.md:20 no \/\/ req: ALPHA-ADD-2/,
    mutate: (f) => f.edit('gen/alpha/add.ts', '// req: ALPHA-ADD-1, ALPHA-ADD-2', '// req: ALPHA-ADD-1'),
  },
  {
    name: 'TRACE-2: // req-none: in index.ts satisfies it; elsewhere or without reason it does not',
    unit: 'alpha',
    failing: ['TRACE-2'],
    match: /add\.ts:1 \/\/ req-none: must be in index\.ts[\s\S]*index\.ts:1 \/\/ req-none: ALPHA-ADD-1 has no reason/,
    mutate: (f) => {
      f.edit('gen/alpha/add.ts', '// req: ALPHA-ADD-1, ALPHA-ADD-2', '// req-none: ALPHA-ADD-1 — wrong file');
      f.write('gen/alpha/index.ts', `// req-none: ALPHA-ADD-1\n// req-none: ALPHA-ADD-2 — follows from + being commutative\n` + (GOOD_FILES['gen/alpha/index.ts'] ?? ''));
    },
  },
  {
    name: 'TRACE-2: // req-none: with a reason passes',
    unit: 'alpha',
    failing: [],
    mutate: (f) => {
      f.edit('gen/alpha/add.ts', '// req: ALPHA-ADD-1, ALPHA-ADD-2', '// req: ALPHA-ADD-1');
      f.write('gen/alpha/index.ts', `// req-none: ALPHA-ADD-2 — follows from + being commutative\n` + (GOOD_FILES['gen/alpha/index.ts'] ?? ''));
    },
  },
  {
    name: 'TRACE-3: cited IDs that do not exist',
    unit: 'alpha',
    failing: ['TRACE-3'],
    match: /add\.ts:1 \/\/ req: cites ALPHA-NOPE-9[\s\S]*add\.test\.ts:\d+ test name cites ALPHA-GONE-1/,
    mutate: (f) => {
      f.edit('gen/alpha/add.ts', '// req: ALPHA-ADD-1, ALPHA-ADD-2', '// req: ALPHA-ADD-1, ALPHA-ADD-2, ALPHA-NOPE-9');
      f.write('gen/alpha/check/add.test.ts', (GOOD_FILES['gen/alpha/check/add.test.ts'] ?? '') + `test('ALPHA-GONE-1, ALPHA-ADD-1: old', () => {});\n`);
    },
  },
];

for (const c of cases) {
  test(`check: ${c.name}`, () => {
    const f = makeFixture(c.files ?? {});
    try {
      c.mutate?.(f);
      expectOnly(f, c.unit, c.failing, c.match);
    } finally {
      f.cleanup();
    }
  });
}

test('check: failing unit tests fail the check (CLI), with output', () => {
  const f = makeFixture();
  try {
    f.edit('gen/alpha/check/add.test.ts', 'assert.equal(add(2, 3), 5);', 'assert.equal(add(2, 3), 6);');
    const r = f.run('check', 'alpha');
    assert.equal(r.code, 1, r.stdout);
    assert.match(r.stdout, /FAIL {3}tests .*2\/3 passed, 1 failed/);
    assert.match(r.stdout, /^ {11}not ok 1 - ALPHA-ADD-1: adds$/m);
    const j = JSON.parse(f.run('check', 'alpha', '--json').stdout);
    assert.equal(j.ok, false);
    assert.equal(j.units[0].tests.fail, 1);
  } finally {
    f.cleanup();
  }
});

test('check: unknown unit, and graph errors, fail', () => {
  const f = makeFixture();
  try {
    assert.match(f.run('check', 'gamma').stdout, /no behaviour node 'gamma'/);
    assert.equal(f.run('check', 'gamma').code, 1);
    f.edit('spec/nodes/beta.md', '## Decisions', '## Choices');
    const r = f.run('check', 'alpha');
    assert.equal(r.code, 1);
    assert.match(r.stdout, /missing required section '## Decisions'/);
  } finally {
    f.cleanup();
  }
});
