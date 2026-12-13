// An in-place ts unit, end to end: existing TypeScript in src/legacy/ and its test in test/,
// outside gen/, named by the node's `code:` and `checks:`. Its code cites requirements as
// generated code does; it is checked (citations, its own tests) without the generation rules a
// `scope: all` constraint states (TS-3 here), locked into spec/locks/legacy.json, flagged when its
// node or its code changes, planned for review, and cleared by a lock; a constraint whose scope
// names it applies to it; mutate refuses it.
import assert from 'node:assert/strict';
import './host.ts';
import { after, describe, test } from 'node:test';
import { gitCommitAll, makeFixture, runIn } from './fixture.ts';

const LEGACY_MD = `---
id: legacy
kind: behaviour
depends: []
upstream: []
code: [src/legacy/]
checks: [test/legacy.test.ts]
---
# Legacy

Existing code: scales a number.

## Contract
\`\`\`ts
export function scale(x: number, by: number): number;
\`\`\`

## Requirements
- **LEGACY-SCALE-1** \`scale(x, by)\` returns x times by.
- **LEGACY-SCALE-2** \`scale\` of 0 is 0.

## Vectors
- scale(2, 3) = 6

## Decisions
None.

## Open questions
None.
`;

const FILES: Record<string, string> = {
  'spec/nodes/legacy.md': LEGACY_MD,
  // Written before the method: an \`any\` that TS-3 would refuse in generated code.
  'src/legacy/scale.ts': `// req: LEGACY-SCALE-1
export function scale(x: number, by: number): number {
  const k: any = by;
  return x * k;
}
`,
  'src/legacy/index.ts': `export { scale } from './scale.ts';
`,
  'src/legacy/notes.ts': `// req-none: LEGACY-SCALE-2 — x times 0 is already 0
export {};
`,
  'test/legacy.test.ts': `import test from 'node:test';
import assert from 'node:assert/strict';
import { scale } from '../src/legacy/index.ts';

test('LEGACY-SCALE-1: scales', () => {
  assert.equal(scale(2, 3), 6);
});

test('LEGACY-SCALE-2: zero', () => {
  assert.equal(scale(0, 7), 0);
});
`,
};

interface Status {
  nodes: { id: string; status: string; reasons: string[]; placement: string; code?: string[]; checks?: string[] }[];
  errors: { message: string }[];
}

describe('ts: an in-place unit, end to end', () => {
  const f = makeFixture(FILES);
  after(() => f.cleanup());
  gitCommitAll(f, 'existing code');
  const node = (id: string): Status['nodes'][number] | undefined => (JSON.parse(f.run('--json', 'status').stdout) as Status).nodes.find((n) => n.id === id);

  test('status: in place, missing until it is reviewed and locked; generated units keep their placement', () => {
    const s = JSON.parse(f.run('--json', 'status').stdout) as Status;
    assert.deepEqual(s.errors, []);
    const l = s.nodes.find((n) => n.id === 'legacy');
    assert.deepEqual([l?.status, l?.placement, l?.code, l?.checks], ['missing', 'in-place', ['src/legacy/'], ['test/legacy.test.ts']]);
    assert.deepEqual(l?.reasons, ['no spec/locks/legacy.json: not reviewed and locked yet']);
    assert.equal(s.nodes.find((n) => n.id === 'alpha')?.placement, 'generated');
  });

  test('check: the citations and its tests pass; TS-3 and BOUND-2 (scope: all) do not apply to it', () => {
    const r = f.run('check', 'legacy');
    assert.equal(r.code, 0, r.stdout);
    assert.match(r.stdout, /check legacy \(in place\) {2}OK/);
    for (const id of ['TRACE-1', 'TRACE-2', 'TRACE-3']) assert.match(r.stdout, new RegExp(`pass {3}${id} `));
    assert.doesNotMatch(r.stdout, /TS-3|BOUND-2|NQ-1/);
    assert.match(r.stdout, /pass {3}tests {5}node --test {4}2\/2 passed, 0 failed/);
  });

  test('lock: spec/locks/legacy.json, keyed by spec-root-relative path; the unit is fresh', () => {
    const r = f.run('lock', 'legacy');
    assert.equal(r.code, 0, r.stderr);
    assert.match(r.stdout, /reviewed: first lock: every requirement \(2\): LEGACY-SCALE-1, LEGACY-SCALE-2/);
    assert.match(r.stdout, /locked legacy in place: spec\/locks\/legacy\.json \(4 files, 2 tests passed\)/);
    const lock = JSON.parse(f.read('spec/locks/legacy.json')) as { inPlace: boolean; files: Record<string, string> };
    assert.equal(lock.inPlace, true);
    assert.deepEqual(Object.keys(lock.files), ['src/legacy/index.ts', 'src/legacy/notes.ts', 'src/legacy/scale.ts', 'test/legacy.test.ts']);
    assert.equal(f.exists('gen/legacy'), false);
    assert.equal(node('legacy')?.status, 'fresh');
    gitCommitAll(f, 'locked');
  });

  test('a code edit: changed, check reports it without failing', () => {
    f.edit('src/legacy/scale.ts', 'return x * k;', 'return k * x;');
    assert.equal(node('legacy')?.status, 'changed');
    const r = f.run('check', 'legacy');
    assert.equal(r.code, 0, r.stdout);
    assert.match(r.stdout, /note: code changed since review \(spec\/locks\/legacy\.json\): src\/legacy\/scale\.ts \(modified\); review it, then lock legacy/);
  });

  test('a node edit: stale-body; plan lists the code and the test citing it; the lock clears both', () => {
    f.edit('spec/nodes/legacy.md', 'returns x times by.', 'returns x times by, exactly.');
    const n = node('legacy');
    assert.equal(n?.status, 'stale-body');
    assert.ok(n?.reasons.includes('needs review or regeneration'));
    const p = f.run('plan', 'legacy');
    assert.equal(p.code, 0);
    assert.match(p.stdout, /checks citing them \(1\):\n {4}test\/legacy\.test\.ts:5 {2}LEGACY-SCALE-1: scales/);
    assert.match(p.stdout, /code citing them \(1\):\n {4}src\/legacy\/scale\.ts:1 {2}req: LEGACY-SCALE-1/);
    assert.match(p.stdout, /verdict: review the code citing these requirements, then lock/);
    const l = f.run('lock', 'legacy');
    assert.equal(l.code, 0, l.stderr);
    assert.match(l.stdout, /reviewed: requirements changed LEGACY-SCALE-1\nreviewed: code changed since the previous lock: src\/legacy\/scale\.ts \(modified\)/);
    assert.equal(node('legacy')?.status, 'fresh');
  });

  test('a constraint whose scope names the unit applies to it: recheck reports TS-3 in its code', () => {
    f.edit('spec/constraints/typescript.md', 'scope: all', 'scope: [legacy]');
    assert.equal(node('legacy')?.status, 'recheck');
    const r = f.run('recheck', 'legacy');
    assert.equal(r.code, 1);
    assert.match(r.stdout, /recheck legacy \(in place\) {2}FAILED — review the code below/);
    assert.match(r.stdout, /TS-3 {6}src\/legacy\/scale\.ts:3 {2}`any` type/);
    assert.equal(f.exists('gen/legacy/recheck.json'), false);
    f.edit('spec/constraints/typescript.md', 'scope: [legacy]', 'scope: all');
    assert.equal(node('legacy')?.status, 'fresh');
  });

  test('mutate refuses an in-place unit', async () => {
    const r = await runIn(f, ['mutate', 'legacy']);
    assert.equal(r.code, 2);
    assert.match(r.stderr, /refusing to run mutate for legacy: it is an in-place unit \(code: src\/legacy\/\), and mutate is about generated code in gen\/legacy\/\. An in-place unit is reviewed and locked/);
  });
});

// Existing code is often JavaScript: an in-place unit's .js files are read for citations, and its
// .test.js files run under node --test, as its TypeScript ones do. Nothing type checks the JavaScript.
const OLDJS_MD = LEGACY_MD.replace('id: legacy', 'id: oldjs')
  .replace('code: [src/legacy/]', 'code: [lib/oldjs.mjs]')
  .replace('checks: [test/legacy.test.ts]', 'checks: [test/oldjs.test.mjs]')
  .replaceAll('LEGACY-', 'OLDJS-');

describe('ts: an in-place unit written in JavaScript', () => {
  const f = makeFixture({
    'spec/nodes/oldjs.md': OLDJS_MD,
    'lib/oldjs.mjs': `// req: OLDJS-SCALE-1
// req: OLDJS-SCALE-2
export function scale(x, by) {
  return x * by;
}
`,
    'test/oldjs.test.mjs': `import test from 'node:test';
import assert from 'node:assert/strict';
import { scale } from '../lib/oldjs.mjs';

test('OLDJS-SCALE-1: scales', () => {
  assert.equal(scale(2, 3), 6);
});

test('OLDJS-SCALE-2: zero', () => {
  assert.equal(scale(0, 7), 0);
});
`,
  });
  after(() => f.cleanup());
  gitCommitAll(f, 'existing JavaScript');

  test('check: its citations are read and its .test.mjs file runs; lock; a node edit flags it for review', () => {
    const r = f.run('check', 'oldjs');
    assert.equal(r.code, 0, r.stdout);
    for (const id of ['TRACE-1', 'TRACE-2', 'TRACE-3']) assert.match(r.stdout, new RegExp(`pass {3}${id} `));
    assert.match(r.stdout, /pass {3}tests {5}node --test {4}2\/2 passed, 0 failed/);
    const l = f.run('lock', 'oldjs');
    assert.equal(l.code, 0, l.stderr);
    assert.match(l.stdout, /locked oldjs in place: spec\/locks\/oldjs\.json \(2 files, 2 tests passed\)/);
    f.edit('spec/nodes/oldjs.md', 'returns x times by.', 'returns x times by, a number.');
    const p = f.run('plan', 'oldjs');
    assert.match(p.stdout, /code citing them \(1\):\n {4}lib\/oldjs\.mjs:1 {2}req: OLDJS-SCALE-1/);
    assert.match(p.stdout, /verdict: review the code citing these requirements, then lock/);
  });

  test('an uncited requirement in JavaScript fails TRACE-2', () => {
    f.edit('lib/oldjs.mjs', '// req: OLDJS-SCALE-2\n', '');
    const r = f.run('check', 'oldjs');
    assert.equal(r.code, 1);
    assert.match(r.stdout, /FAIL {3}TRACE-2 [^\n]*\n[^\n]*no \/\/ req: OLDJS-SCALE-2 and no \/\/ req-none: OLDJS-SCALE-2 in the in-place unit's code \(lib\/oldjs\.mjs\)/);
  });
});
