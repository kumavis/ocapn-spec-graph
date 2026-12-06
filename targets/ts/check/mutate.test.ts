// Mutation testing (mutate): the operators, ids, extras and sampling as functions; then runs
// against small fixture projects: outcomes, the confirmation pass, mutation.json and its
// staleness, classifying, --show, --materialize, the report, and the lock warnings.
import './host.ts';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import test from 'node:test';
import { applyMutant, parseExtras, resolveExtra, sampleMutants, unifiedDiff, type Mutant } from '../../../workflow/tools/mutate.ts';
import { OPERATORS, generateMutants, implSources, unitMutants } from '../mutants.ts';
import { readLock } from '../../../workflow/tools/specgraph.ts';
import { type Fixture, makeFixture, otherWarnings, runIn, settled, workDir } from './fixture.ts';

const pick = (ms: Mutant[], op: string): string[] => ms.filter((m) => m.op === op).map((m) => `${m.line}: ${m.original} → ${m.replacement}`);

// ---------------------------------------------------------------------------
// Operators

test('mutate operators: cmp swaps each comparison for its neighbours and equality for inequality', () => {
  const ms = generateMutants('a.ts', 'export const f = (a: number, b: number): boolean => a < b || a >= b || a === b || a != b;\n');
  assert.deepEqual(pick(ms, 'cmp'), ['1: < → <=', '1: < → >', '1: >= → <=', '1: >= → >', '1: === → !==', '1: != → ==']);
});

test('mutate operators: num moves integer literals by one, never in type positions or property names', () => {
  const src = [
    'type Five = 5;',
    'const xs: Array<7> = [];',
    'const n = 7;',
    'const h = 0x10;',
    'const big = 3n;',
    'const o = { 2: 9 };',
    'f(0, 1.5);',
    '',
  ].join('\n');
  assert.deepEqual(pick(generateMutants('a.ts', src), 'num'), [
    '3: 7 → 6',
    '3: 7 → 8',
    '4: 0x10 → 0x11',
    '4: 0x10 → 0xf',
    '5: 3n → 2n',
    '5: 3n → 4n',
    '6: 9 → 10',
    '6: 9 → 8',
    '7: 0 → (-1)',
    '7: 0 → 1',
  ]);
});

test('mutate operators: arith swaps + 1 and - 1, and + and - between numeric-looking operands', () => {
  const src = ['const a = q + 1;', "const b = s + 'x';", 'const c = len - offset;', 'const d = p - q;', 'n += 1;', "t += 'x';", 'const e = r - 1;', ''].join('\n');
  assert.deepEqual(pick(generateMutants('a.ts', src), 'arith'), ['1: + → -', '3: - → +', '5: += → -=', '7: - → +']);
});

test('mutate operators: cond forces if, while and ternary conditions to true and to false', () => {
  const src = 'if (a) {}\nwhile (b) {}\nconst c = d ? e : g;\ndo {} while (h);\nif (true) {}\n';
  assert.deepEqual(pick(generateMutants('a.ts', src), 'cond'), [
    '1: a → false', '1: a → true', '2: b → false', '2: b → true', '3: d → false', '3: d → true', '4: h → false', '4: h → true', '5: true → false',
  ]);
});

const GUARDS = `function fail(code: string): never {
  throw new Error(code);
}
export function g(x: number): number {
  if (x < 0) throw new RangeError('NEG');
  if (x > 9) { return 9; }
  if (x === 5) { log(); }
  fail('BAD');
  const o = { code: 'C3' };
  if (x === 4) throw new TypeError('a message, not a code');
  return x;
}
`;

test('mutate operators: guard deletes throws, returns and single-exit ifs (calls to never-returning functions count as throws)', () => {
  assert.deepEqual(pick(generateMutants('a.ts', GUARDS, new Set(['fail'])), 'guard'), [
    '2: throw new Error(code); → ',
    "5: if (x < 0) throw new RangeError('NEG'); → ",
    '6: if (x > 9) { return 9; } → ',
    "8: fail('BAD'); → ",
    "10: if (x === 4) throw new TypeError('a message, not a code'); → ",
    '11: return x; → ',
  ]);
});

test('mutate operators: str swaps error codes (in throws, as code properties, as arguments of a never-returning call)', () => {
  assert.deepEqual(pick(generateMutants('a.ts', GUARDS, new Set(['fail'])), 'str'), ["5: 'NEG' → 'BAD'", "8: 'BAD' → 'C3'", "9: 'C3' → 'NEG'"]);
  // without knowing that fail() never returns, its argument is not a code
  assert.deepEqual(pick(generateMutants('a.ts', GUARDS), 'str'), ["5: 'NEG' → 'C3'", "9: 'C3' → 'NEG'"]);
});

test('mutate operators: call removes Object.freeze, swaps slice and subarray, drops Uint8Array copies', () => {
  const src = 'const a = Object.freeze({ x });\nconst b = c.slice(1);\nconst d = c.subarray(2);\nconst e = new Uint8Array(c);\nconst g = new Uint8Array(32);\nconst h = new Uint8Array(len);\n';
  assert.deepEqual(pick(generateMutants('a.ts', src), 'call'), ['1: Object.freeze({ x }) → ({ x })', '2: slice → subarray', '3: subarray → slice', '4: new Uint8Array(c) → (c)']);
});

test('mutate operators: swap exchanges the arguments of two-argument calls inside comparators and sort callbacks', () => {
  const src = 'xs.sort((p, q) => cmpBytes(p, q));\nexport function compareKeys(a: K, b: K): number {\n  return a.x - b.x;\n}\npair(u, w);\n';
  assert.deepEqual(pick(generateMutants('a.ts', src), 'swap'), ['1: p, q → q, p', '3: a.x - b.x → b.x - a.x']);
});

test('mutate operators: type-only syntax, imports and exports are never mutated; // req: comments survive every mutant', () => {
  const src = `import { a } from './a.ts';
import type { T } from './t.ts';
export { b as c } from './b.ts';
export type Limit = 5 | 6;
export interface Shape { size: 10; kind: 'NEG' }
declare const D: 3;
export function over(x: 1): 2;
export function over(x: number): number {
  if (x < 0) {
    // req: X-A-1
    throw new RangeError('NEG');
  }
  const y = x as unknown as 7;
  return a + y + (1 satisfies 1); // req: X-A-2
}
`;
  const ms = generateMutants('a.ts', src);
  assert.ok(ms.length > 0);
  const reqLines = src.split('\n').filter((l) => /\/\/ req:/.test(l)).map((l) => l.trim().replace(/^.*(\/\/ req:)/, '$1'));
  for (const m of ms) {
    assert.ok(m.line >= 8, `nothing before the implementation is mutated: ${m.op} at line ${m.line}`);
    if (m.op !== 'guard') assert.doesNotMatch(m.original, /\bas unknown\b|satisfies 1\)|: 1\)|: 2;|'\.\/|\btype\b/, `${m.id}: ${m.original}`);
    const mutated = applyMutant(src, m);
    for (const r of reqLines) assert.ok(mutated.includes(r), `${m.id} (${m.op}) keeps '${r}'`);
  }
  // the if holding the req comment is deleted, the comment kept
  const del = ms.find((m) => m.op === 'guard' && m.original.startsWith('if (x < 0)'));
  assert.ok(del);
  assert.equal(del.replacement, '\n// req: X-A-1\n');
  // literals inside `as` / `satisfies` types are left alone; the value 1 in `(1 satisfies 1)` is mutated
  assert.deepEqual(pick(ms, 'num').filter((x) => x.startsWith('14:')), ['14: 1 → 0', '14: 1 → 2']);
});

test('mutate ids: derived from file, position, operator and replacement; stable across runs and edits elsewhere', () => {
  const src = 'export function f(a: number): number {\n  return a < 3 ? a + 1 : 0;\n}\n';
  const ms = generateMutants('f.ts', src);
  assert.deepEqual(ms.map((m) => m.id), generateMutants('f.ts', src).map((m) => m.id));
  for (const m of ms) assert.match(m.id, new RegExp(`^(${OPERATORS.join('|')})-[0-9a-f]{8}$`));
  assert.equal(new Set(ms.map((m) => m.id)).size, ms.length);
  // code appended after the mutants does not change their ids; another file name does
  const more = generateMutants('f.ts', src + 'export const g = 1;\n');
  for (const m of ms) assert.ok(more.some((x) => x.id === m.id), m.id);
  assert.ok(generateMutants('g.ts', src).every((m) => !ms.some((x) => x.id === m.id)));
  // across a unit: an edit of one file leaves the other file's ids alone
  const a = unitMutants(new Map([['f.ts', src], ['g.ts', 'export const h = (x: number) => x > 1;\n']]));
  const b = unitMutants(new Map([['f.ts', src.replace('a < 3', 'a < 4')], ['g.ts', 'export const h = (x: number) => x > 1;\n']]));
  assert.deepEqual(a.filter((m) => m.file === 'g.ts').map((m) => m.id), b.filter((m) => m.file === 'g.ts').map((m) => m.id));
});

test('mutate generation: a 500-line file takes well under a second', () => {
  const block = (i: number): string => `export function f${i}(a: number, b: Uint8Array): number {
  if (a < ${i}) throw new RangeError('E${i % 7}');
  const c = Object.freeze([a + 1, b.slice(${i % 5})]);
  while (a > 0) a = a - 1;
  return a === ${i} ? c.length : -1;
}
`;
  const src = Array.from({ length: 84 }, (_, i) => block(i)).join('');
  assert.ok(src.split('\n').length >= 500);
  const t0 = performance.now();
  const ms = unitMutants(new Map([['big.ts', src]]));
  const ms2 = performance.now() - t0;
  assert.ok(ms.length > 1000, `${ms.length} mutants`);
  assert.ok(ms2 < 500, `generation took ${ms2.toFixed(0)} ms`);
});

// ---------------------------------------------------------------------------
// Extras and sampling

test('mutate --extra: entries are validated; a find that does not occur exactly once is invalid, not run', () => {
  assert.match(String(Object.values(parseExtras('{')).at(0)), /^not valid JSON/);
  assert.deepEqual(parseExtras('{}'), { error: 'must be an array of { "id", "file", "find", "replace", "note" }' });
  assert.deepEqual(parseExtras('[{"id":"S1","file":"a.ts","find":"x","replace":"y","notes":""}]'), { error: "entry 1: unknown key 'notes'" });
  assert.deepEqual(parseExtras('[{"id":"S1","file":"a.ts","find":"x","replace":"y"},{"id":"S1","file":"a.ts","find":"x","replace":"y"}]'), { error: "entry 2: id 'S1' appears twice" });
  assert.deepEqual(parseExtras('[{"id":"S 1","file":"a.ts","find":"x","replace":"y"}]'), { error: "entry 1: 'id' must be a string of letters, digits, '.', '_' or '-'" });
  assert.deepEqual(parseExtras('[{"id":"S1","file":"a.ts","find":"","replace":"y"}]'), { error: "entry 1 (S1): 'find' must be a non-empty string" });
  const r = parseExtras('[{"id":"S1","file":"a.ts","find":"a + b","replace":"a - b","note":"sign slip"}]');
  assert.ok('extras' in r);
  const src = new Map([['a.ts', 'export const f = (a: number, b: number) =>\n  a + b;\n'], ['b.ts', 'x x\n']]);
  const ok = resolveExtra(src, 'alpha', { id: 'S1', file: 'a.ts', find: 'a + b', replace: 'a - b', note: 'sign slip' });
  assert.deepEqual({ ...ok, start: 0, end: 0 }, { id: 'S1', file: 'a.ts', line: 2, op: 'extra', start: 0, end: 0, original: 'a + b', replacement: 'a - b', note: 'sign slip', problem: '' });
  assert.equal(applyMutant(src.get('a.ts') ?? '', ok), 'export const f = (a: number, b: number) =>\n  a - b;\n');
  assert.equal(resolveExtra(src, 'alpha', { id: 'S2', file: 'b.ts', find: 'x', replace: 'y', note: '' }).problem, "'find' occurs 2 times in b.ts (it must occur exactly once)");
  assert.equal(resolveExtra(src, 'alpha', { id: 'S3', file: 'b.ts', find: 'zz', replace: 'y', note: '' }).problem, "'find' occurs 0 times in b.ts (it must occur exactly once)");
  assert.equal(resolveExtra(src, 'alpha', { id: 'S4', file: 'check/t.test.ts', find: 'x', replace: 'y', note: '' }, 'an implementation .ts file').problem, "'check/t.test.ts' is not an implementation .ts file of gen/alpha/");
});

test('mutate --sample: seeded, deterministic, stratified over file × operator, and a prefix of larger samples', () => {
  const files = new Map<string, string>();
  for (const f of ['a.ts', 'b.ts', 'c.ts']) files.set(f, Array.from({ length: 20 }, (_, i) => `export const v${i} = (x: number) => x < ${i} ? Object.freeze([x + 1]) : x - 1;\n`).join(''));
  const all = unitMutants(files);
  const strata = new Set(all.map((m) => `${m.file}/${m.op}`));
  assert.equal(strata.size, 3 * 5, [...strata].join(' ')); // cmp, num, arith, cond, call in each file
  const s = sampleMutants(all, 15, 1);
  assert.deepEqual(s.map((m) => m.id), sampleMutants(all, 15, 1).map((m) => m.id), 'the same seed gives the same sample');
  assert.equal(new Set(s.map((m) => `${m.file}/${m.op}`)).size, 15, 'n = number of strata: one from each');
  assert.notDeepEqual(s.map((m) => m.id), sampleMutants(all, 15, 2).map((m) => m.id), 'another seed, another sample');
  const big = sampleMutants(all, 40, 1).map((m) => m.id);
  for (const m of s) assert.ok(big.includes(m.id), 'a smaller sample is part of a larger one');
  const per = new Map<string, number>();
  for (const id of big) {
    const m = all.find((x) => x.id === id);
    const k = `${m?.file}/${m?.op}`;
    per.set(k, (per.get(k) ?? 0) + 1);
  }
  assert.ok(Math.max(...per.values()) - Math.min(...per.values()) <= 1, 'round-robin over the strata');
  assert.equal(sampleMutants(all, 10_000, 1).length, all.length);
  const order = all.map((m) => m.id);
  assert.deepEqual(s.map((m) => m.id), [...s.map((m) => m.id)].sort((x, y) => order.indexOf(x) - order.indexOf(y)), 'returned in source order');
});

test('mutate --show: a unified diff of the mutant', () => {
  assert.equal(unifiedDiff('gen/alpha/a.ts', 'l1\nl2\nl3\nl4\nx < y\nl6\nl7\nl8\nl9\n', 'l1\nl2\nl3\nl4\nx <= y\nl6\nl7\nl8\nl9\n'), [
    '--- a/gen/alpha/a.ts',
    '+++ b/gen/alpha/a.ts',
    '@@ -2,7 +2,7 @@',
    ' l2',
    ' l3',
    ' l4',
    '-x < y',
    '+x <= y',
    ' l6',
    ' l7',
    ' l8',
  ].join('\n'));
});

// ---------------------------------------------------------------------------
// Runs against a fixture project

const MORE_TS = `// req: ALPHA-ADD-1
export function clamp(x: number, lo: number, hi: number): number {
  if (x < lo) return lo;
  if (x > hi) return hi;
  return x;
}

// req: ALPHA-ADD-2
export function countDown(n: number): number {
  let i = n;
  while (i > 0) {
    i = i - 1;
  }
  return i;
}

// req: ALPHA-ADD-2
export function scale(x: number): number {
  return x * 2;
}
`;

/** The NQ-1 test fails once for scale(2) === 2 (a "timing" failure that goes away when run alone), always for other wrong values. */
const moreTest = (marker: string): string => `import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, writeFileSync } from 'node:fs';
import { clamp, countDown, scale } from '../index.ts';

test('ALPHA-ADD-1: clamps', () => {
  assert.equal(clamp(5, 0, 3), 3);
  assert.equal(clamp(-1, 0, 3), 0);
});

test('ALPHA-ADD-2: counts down', () => {
  assert.equal(countDown(3), 0);
});

test('NQ-1: scale stays fast', () => {
  const v = scale(2);
  if (v === 2) {
    if (!existsSync(${JSON.stringify(marker)})) {
      writeFileSync(${JSON.stringify(marker)}, '');
      assert.fail('too slow');
    }
  } else assert.equal(v, 4);
});
`;

function mutFixture(): Fixture {
  const f = makeFixture({
    'gen/alpha/index.ts': "export { add } from './add.ts';\nexport { clamp, countDown, scale } from './more.ts';\nexport type { Pair } from './types.ts';\n",
    'gen/alpha/more.ts': MORE_TS,
  });
  f.write('gen/alpha/check/more.test.ts', moreTest(path.join(f.root, 'flaky-marker')));
  return f;
}

/** The id of the mechanical mutant of gen/alpha/<file> at `line` with this operator and replacement. */
function idOf(f: Fixture, file: string, line: number, op: string, replacement: string): string {
  const m = unitMutants(implSources(f.root, 'alpha')).find((x) => x.file === file && x.line === line && x.op === op && x.replacement === replacement);
  assert.ok(m, `no ${op} mutant at ${file}:${line} → ${replacement}`);
  return m.id;
}

const record = (f: Fixture) => JSON.parse(f.read('gen/alpha/mutation.json'));
const byId = (f: Fixture, id: string) => record(f).mutants.find((m: { id: string }) => m.id === id);
const FAST = { minTimeoutMs: 4000 };

async function withMut(fn: (f: Fixture, work: string) => Promise<void>): Promise<void> {
  const f = mutFixture();
  const work = workDir();
  try {
    await fn(f, work);
  } finally {
    f.cleanup();
    fs.rmSync(work, { recursive: true, force: true });
  }
}

test('mutate: killed, survived, timeout and invalid outcomes; the confirmation pass; nothing left running', async () => {
  await withMut(async (f, work) => {
    const killed = idOf(f, 'more.ts', 3, 'cmp', '>');
    const survived = idOf(f, 'more.ts', 4, 'cmp', '>=');
    const timeout = idOf(f, 'more.ts', 11, 'cond', 'true');
    const flaky = idOf(f, 'more.ts', 19, 'num', '1');
    const nq = idOf(f, 'more.ts', 19, 'num', '3');
    const extras = path.join(work, 'extras.json');
    fs.writeFileSync(extras, JSON.stringify([
      { id: 'S01', file: 'add.ts', find: 'return a + b;', replace: 'return a + ;', note: 'does not parse' },
      { id: 'S02', file: 'add.ts', find: 'export function add', replace: "throw new Error('at load');\nexport function add", note: 'throws when loaded' },
      { id: 'S03', file: 'add.ts', find: 'a', replace: 'b', note: 'ambiguous' },
      { id: 'S04', file: 'add.ts', find: 'return a + b;', replace: 'return b + a;', note: 'commuted' },
    ]));
    const r = await runIn(f, ['mutate', 'alpha', '--only', [killed, survived, timeout, flaky, nq, 'S01', 'S02', 'S03', 'S04'].join(','), '--extra', extras, '--jobs', '2'], { ...FAST, workDir: work });
    assert.equal(r.code, 1, r.stdout + r.stderr);
    const m = (id: string) => byId(f, id);
    assert.equal(m(killed).outcome, 'killed');
    assert.deepEqual(m(killed).killedBy, ['ALPHA-ADD-1: clamps']);
    assert.equal(m(survived).outcome, 'survived');
    assert.equal(m(timeout).outcome, 'timeout');
    assert.equal(m(flaky).outcome, 'survived', 'killed only by an NQ-1 test, then passing alone: a survivor');
    assert.equal(m(nq).outcome, 'killed', 'killed by an NQ-1 test again when run alone');
    assert.deepEqual(m(nq).killedBy, ['NQ-1: scale stays fast']);
    assert.equal(m('S01').outcome, 'invalid');
    assert.match(m('S01').killedBy[0], /^does not parse: add\.ts:3: Expression expected/);
    assert.equal(m('S02').outcome, 'invalid');
    assert.match(m('S02').killedBy[0], /^does not load: Error: at load/);
    assert.equal(m('S03').outcome, 'invalid');
    assert.deepEqual(m('S03').killedBy, ["'find' occurs 3 times in add.ts (it must occur exactly once)"]);
    assert.equal(m('S04').outcome, 'survived');
    assert.equal(m('S04').note, 'commuted');
    assert.match(r.stdout, /ran 8 mutants with 2 jobs \(baseline \d+\.\d s; timeout 4 s\); 2 killed only by timing or memory checks re-run alone; 1 invalid without running/);
    assert.match(r.stdout, /run: 9 \(invalid 3, killed 2, timeout 1, survived 3\)/);
    assert.match(r.stdout, /mutation score: 3 of 6 = 50\.0%/);
    assert.match(r.stdout, /invalid extra S03: 'find' occurs 3 times/);
    assert.deepEqual(await settled(work), [], 'no process outlives the run, the timed-out mutant included');
    assert.deepEqual(fs.readdirSync(work).filter((e) => e.startsWith('specgraph-mutate-')), [], 'the temporary copies are removed');
  });
});

test('mutate: mutation.json — contents, accumulation, staleness, classes kept for survivors that still survive', async () => {
  await withMut(async (f, work) => {
    const killed = idOf(f, 'more.ts', 3, 'cmp', '>');
    const survived = idOf(f, 'more.ts', 4, 'cmp', '>=');
    const survived2 = idOf(f, 'more.ts', 5, 'guard', '');
    const only = (...ids: string[]) => runIn(f, ['mutate', 'alpha', '--only', ids.join(','), '--jobs', '1'], { ...FAST, workDir: work });
    let r = await only(killed, survived, survived2);
    assert.equal(r.code, 1);
    const rec = record(f);
    assert.deepEqual(Object.keys(rec), ['implHash', 'checkHash', 'baselineMs', 'operators', 'generated', 'mutants', 'retained', 'changed']);
    assert.equal(rec.changed, null, 'no --changed run');
    assert.match(rec.implHash, /^[0-9a-f]{64}$/);
    assert.match(rec.checkHash, /^[0-9a-f]{64}$/);
    assert.ok(rec.baselineMs > 0);
    assert.deepEqual(Object.keys(rec.operators), [...OPERATORS]);
    assert.equal(rec.generated, Object.values(rec.operators).reduce((x: number, y) => x + Number(y), 0));
    assert.equal(rec.generated, unitMutants(implSources(f.root, 'alpha')).length);
    assert.deepEqual(rec.retained, []);
    assert.deepEqual(byId(f, survived), { id: survived, file: 'more.ts', line: 4, op: 'cmp', original: '>', replacement: '>=', outcome: 'survived', killedBy: [], class: null, note: '' });
    assert.deepEqual(Object.keys(byId(f, killed)), ['id', 'file', 'line', 'op', 'original', 'replacement', 'outcome', 'killedBy', 'class', 'note']);
    // results accumulate: the same mutants are not run again
    r = await only(killed, survived);
    assert.match(r.stdout, /nothing to run: every selected mutant has an outcome/);
    assert.equal(record(f).mutants.length, 3);
    // classify both survivors
    r = await runIn(f, ['mutate', 'alpha', '--classify', `${survived}=equivalent`, '--note', 'clamp returns hi either way', '--classify', `${survived2}=unpromised`]);
    assert.equal(r.code, 0, r.stdout + r.stderr);
    assert.equal(byId(f, survived).class, 'equivalent');
    assert.equal(byId(f, survived).note, 'clamp returns hi either way');
    // a check change makes the outcomes stale: discarded on the next run; the class of a survivor that still survives is kept
    f.edit('gen/alpha/check/more.test.ts', 'assert.equal(clamp(-1, 0, 3), 0);', 'assert.equal(clamp(-1, 0, 3), 0);\n  assert.equal(clamp(2, 0, 3), 2);');
    r = await only(survived);
    assert.match(r.stdout, /discarded 3 stale outcomes/);
    let now = record(f);
    assert.deepEqual(now.mutants.map((m: { id: string }) => m.id), [survived]);
    assert.equal(byId(f, survived).class, 'equivalent');
    assert.equal(byId(f, survived).note, 'clamp returns hi either way');
    assert.deepEqual(now.retained, [{ id: survived2, class: 'unpromised', note: '' }], 'kept until that mutant runs again');
    // now killed by the new test: its class is dropped with the retained entry
    r = await only(survived2);
    assert.equal(byId(f, survived2).outcome, 'killed');
    assert.equal(byId(f, survived2).class, null);
    assert.deepEqual(record(f).retained, []);
    // an implementation change makes them stale too
    f.edit('gen/alpha/more.ts', 'return x * 2;', 'return 2 * x;');
    r = await runIn(f, ['mutate', 'alpha', '--only', survived, '--jobs', '1'], { ...FAST, workDir: work });
    now = record(f);
    assert.match(r.stdout, /discarded 2 stale outcomes/);
    assert.deepEqual(now.mutants.map((m: { id: string }) => m.id), [survived]);
    assert.equal(byId(f, survived).class, 'equivalent');
  });
});

test('mutate: report, score and exit codes; --classify refusals; --rerun', async () => {
  await withMut(async (f, work) => {
    const killed = idOf(f, 'more.ts', 3, 'cmp', '>');
    const survived = idOf(f, 'more.ts', 4, 'cmp', '>=');
    const run1 = (...extra: string[]) => runIn(f, ['mutate', 'alpha', '--only', `${killed},${survived}`, '--jobs', '1', ...extra], { ...FAST, workDir: work });
    let r = await run1();
    assert.equal(r.code, 1);
    const total = unitMutants(implSources(f.root, 'alpha')).length;
    const ops = JSON.parse(f.read('gen/alpha/mutation.json')).operators;
    const lines = r.stdout.split('\n');
    assert.match(lines[0] ?? '', /^mutate alpha: ran 2 mutants with 1 job \(baseline \d+\.\d s; timeout 4 s\)$/);
    assert.deepEqual(lines.slice(1), [
      `  generated: ${total} (${OPERATORS.map((o) => `${o} ${ops[o]}`).join(', ')})`,
      `  run: 2 (invalid 0, killed 1, timeout 0, survived 1); not run: ${total - 2}`,
      '  mutation score: 1 of 2 = 50.0% (killed and timed out, of run minus invalid, equivalent and unpromised)',
      'survivors (1):',
      '  unclassified (1):',
      `    ${survived}  more.ts:4  cmp  > → >=`,
      'wrote gen/alpha/mutation.json',
      `verdict: 1 unclassified — classify every survivor (mutate alpha --classify <mutant>=equivalent|unpromised|gap [--note "..."]); for each gap write a killing test (mutate alpha --materialize <mutant> <dir>) and record a check-gap hole`,
      '',
    ]);
    // a gap still fails
    r = await runIn(f, ['mutate', 'alpha', '--classify', `${survived}=gap`, '--note', 'clamp(3, 0, 3) is untested']);
    assert.equal(r.code, 1);
    assert.match(r.stdout, /^ {2}gap \(1\):\n {4}\S+ {2}more\.ts:4 {2}cmp {2}> → >= {2}— clamp\(3, 0, 3\) is untested$/m);
    assert.match(r.stdout, /verdict: 1 gap — /);
    // equivalent: removed from the score; exit 0
    r = await runIn(f, ['mutate', 'alpha', '--classify', `${survived}=equivalent`]);
    assert.equal(r.code, 0, r.stdout);
    assert.match(r.stdout, /mutation score: 1 of 1 = 100\.0%/);
    assert.match(r.stdout, /^verdict: no unclassified survivor and no gap \(\d+ generated mutants not run\)$/m);
    const j = JSON.parse((await runIn(f, ['--json', 'mutate', 'alpha', '--only', killed])).stdout);
    assert.equal(j.ran, 0);
    assert.deepEqual({ ...j.summary, unclassified: undefined, byClass: undefined }, { generated: total, extra: 0, run: 2, invalid: 0, killed: 1, timeout: 0, survived: 1, notRun: total - 2, score: 1, scoreOf: { killed: 1, of: 1 }, unclassified: undefined, byClass: undefined });
    // --classify refusals
    assert.match((await runIn(f, ['mutate', 'alpha', '--classify', `${killed}=gap`])).stderr, /was killed; only survivors are classified/);
    assert.match((await runIn(f, ['mutate', 'alpha', '--classify', 'nope=gap'])).stderr, /mutant 'nope' has no outcome/);
    assert.equal((await runIn(f, ['mutate', 'alpha', '--classify', `${killed}=maybe`])).code, 2);
    // --rerun runs them again and keeps the class of the survivor
    r = await run1('--rerun');
    assert.match(r.stdout, /ran 2 mutants/);
    assert.equal(byId(f, survived).class, 'equivalent');
    assert.equal(r.code, 0);
    // usage errors
    for (const bad of [['mutate'], ['mutate', 'alpha', '--sample', '0'], ['mutate', 'alpha', '--jobs', 'x'], ['mutate', 'alpha', '--bogus'], ['mutate', 'alpha', '--sample', '3', '--only', killed], ['mutate', 'alpha', '--only', 'nope']]) {
      assert.equal((await runIn(f, bad)).code, 2, bad.join(' '));
    }
    assert.match((await runIn(f, ['mutate', 'gamma'])).stderr, /no behaviour node 'gamma'/);
    f.rm('gen/alpha/check/more.test.ts');
    f.rm('gen/alpha/mutation.json');
    assert.match((await runIn(f, ['mutate', 'alpha', '--classify', `${survived}=gap`])).stderr, /no gen\/alpha\/mutation\.json: run mutate alpha first/);
  });
});

test('mutate: --sample runs a stratified sample, extras always; results accumulate', async () => {
  await withMut(async (f, work) => {
    const extras = path.join(work, 'x.json');
    fs.writeFileSync(extras, JSON.stringify([{ id: 'S01', file: 'more.ts', find: 'return x * 2;', replace: 'return x + x;', note: 'same for numbers' }]));
    const r = await runIn(f, ['mutate', 'alpha', '--sample', '3', '--seed', '7', '--extra', extras, '--jobs', '3'], { ...FAST, workDir: work });
    const want = sampleMutants(unitMutants(implSources(f.root, 'alpha')), 3, 7).map((m) => m.id);
    assert.match(r.stdout, /ran 4 mutants with 3 jobs/);
    assert.deepEqual(record(f).mutants.map((m: { id: string }) => m.id).sort(), [...want, 'S01'].sort());
    assert.match(r.stdout, /, 1 extra\n/);
    const r2 = await runIn(f, ['mutate', 'alpha', '--sample', '5', '--seed', '7', '--jobs', '2'], { ...FAST, workDir: work });
    assert.match(r2.stdout, /ran 2 mutants with 2 jobs/, 'the first 3 of the sample of 5 were already run');
    assert.equal(record(f).mutants.length, 6, 'the recorded extra stays');
    // --show of the recorded extra needs no --extra
    const show = await runIn(f, ['mutate', 'alpha', '--show', 'S01']);
    assert.equal(show.code, 0, show.stderr);
    assert.match(show.stdout, /^-  return x \* 2;\n\+  return x \+ x;$/m);
  });
});

test('mutate: --jobs is refused when the suite fails at that concurrency', async () => {
  const f = mutFixture();
  const work = workDir();
  try {
    const lockFile = path.join(f.root, 'busy');
    f.write('gen/alpha/check/excl.test.ts', `import test from 'node:test';
import { closeSync, openSync, unlinkSync } from 'node:fs';

test('ALPHA-ADD-1: needs the machine to itself', async () => {
  const fd = openSync(${JSON.stringify(lockFile)}, 'wx');
  await new Promise((r) => setTimeout(r, 1500));
  closeSync(fd);
  unlinkSync(${JSON.stringify(lockFile)});
});
`);
    const r = await runIn(f, ['mutate', 'alpha', '--jobs', '2'], { ...FAST, workDir: work });
    assert.equal(r.code, 1);
    assert.match(r.stderr, /^mutate alpha: the unmodified suite fails when 2 copies run at once \(ALPHA-ADD-1: needs the machine to itself\): lower --jobs$/m);
    assert.equal(f.exists('gen/alpha/mutation.json'), false);
    // a red baseline is refused too
    f.edit('gen/alpha/check/add.test.ts', 'assert.equal(add(2, 3), 5);', 'assert.equal(add(2, 3), 6);');
    const r2 = await runIn(f, ['mutate', 'alpha', '--jobs', '1'], { ...FAST, workDir: work });
    assert.match(r2.stderr, /the unmodified suite fails \(ALPHA-ADD-1: adds\): mutation testing needs a green suite/);
    assert.deepEqual(await settled(work), []);
  } finally {
    f.cleanup();
    fs.rmSync(work, { recursive: true, force: true });
  }
});

test('mutate --show and --materialize: the diff, and a mutated tree whose tests fail', async () => {
  await withMut(async (f, work) => {
    const killed = idOf(f, 'more.ts', 3, 'cmp', '>');
    const r = await runIn(f, ['mutate', 'alpha', '--show', killed]);
    assert.equal(r.code, 0, r.stderr);
    assert.equal(r.stdout, [
      `mutant ${killed}: cmp at gen/alpha/more.ts:3; not run for this implementation and these checks`,
      '--- a/gen/alpha/more.ts',
      '+++ b/gen/alpha/more.ts',
      '@@ -1,6 +1,6 @@',
      ' // req: ALPHA-ADD-1',
      ' export function clamp(x: number, lo: number, hi: number): number {',
      '-  if (x < lo) return lo;',
      '+  if (x > lo) return lo;',
      '   if (x > hi) return hi;',
      '   return x;',
      ' }',
      '',
    ].join('\n'));
    assert.match((await runIn(f, ['mutate', 'alpha', '--show', 'cmp-00000000'])).stderr, /no mutant 'cmp-00000000'/);
    const dir = path.join(work, 'm');
    const m = await runIn(f, ['mutate', 'alpha', '--materialize', killed, dir]);
    assert.equal(m.code, 0, m.stderr);
    assert.match(m.stdout, new RegExp(`^wrote mutant ${killed} \\(cmp at gen/alpha/more\\.ts:3\\) into `));
    assert.match(fs.readFileSync(path.join(dir, 'gen/alpha/more.ts'), 'utf8'), /if \(x > lo\) return lo;/);
    assert.ok(fs.existsSync(path.join(dir, 'gen/alpha/check/more.test.ts')));
    assert.ok(fs.lstatSync(path.join(dir, 'node_modules')).isSymbolicLink(), 'node_modules is linked, not copied');
    assert.equal(fs.existsSync(path.join(dir, 'gen/beta')), false, 'units the unit does not depend on are not copied');
    assert.equal(fs.existsSync(path.join(dir, 'spec')), false);
    const env = { ...process.env };
    delete env['NODE_TEST_CONTEXT'];
    const t = spawnSync(process.execPath, ['--test', 'gen/alpha/check/more.test.ts'], { cwd: dir, encoding: 'utf8', env });
    assert.equal(t.status, 1, 'the mutant fails its tests there');
    assert.match((await runIn(f, ['mutate', 'alpha', '--materialize', killed, dir])).stderr, /exists and is not empty/);
    assert.match((await runIn(f, ['mutate', 'alpha', '--materialize', killed, path.join(f.root, 'x')])).stderr, /overlaps the project/);
  });
});

test('mutate --list: every generated mutant, with its outcome once it has one', async () => {
  await withMut(async (f, work) => {
    const all = unitMutants(implSources(f.root, 'alpha'));
    const killed = idOf(f, 'more.ts', 3, 'cmp', '>');
    let r = await runIn(f, ['mutate', 'alpha', '--list']);
    assert.equal(r.code, 0);
    const lines = r.stdout.trimEnd().split('\n');
    assert.equal(lines[0], `mutate alpha: ${all.length} mutants for the implementation as it stands`);
    assert.equal(lines.length, all.length + 1);
    assert.ok(lines.includes(`  ${killed}  more.ts:3  cmp  < → >`));
    await runIn(f, ['mutate', 'alpha', '--only', killed, '--jobs', '1'], { ...FAST, workDir: work });
    r = await runIn(f, ['--json', 'mutate', 'alpha', '--list']);
    const row = JSON.parse(r.stdout).mutants.find((m: { id: string }) => m.id === killed);
    assert.deepEqual(row, { id: killed, file: 'more.ts', line: 3, op: 'cmp', original: '<', replacement: '>', outcome: 'killed', class: null });
    assert.equal((await runIn(f, ['mutate', 'alpha', '--list', '--rerun'])).code, 2);
  });
});

test('mutate: the copies hold the unit and the units it depends on, never node_modules', async () => {
  const f = makeFixture();
  const work = workDir();
  try {
    const id = unitMutants(implSources(f.root, 'beta'))[0]?.id ?? '';
    const dir = path.join(work, 'b');
    assert.equal((await runIn(f, ['mutate', 'beta', '--materialize', id, dir])).code, 0);
    assert.deepEqual(fs.readdirSync(path.join(dir, 'gen')).sort(), ['alpha', 'beta']);
    assert.deepEqual(fs.readdirSync(dir).sort(), ['gen', 'node_modules', 'package.json', 'tsconfig.json']);
  } finally {
    f.cleanup();
    fs.rmSync(work, { recursive: true, force: true });
  }
});

// ---------------------------------------------------------------------------
// Evidence files and lock

test('mutate: mutation.json and compare.json are records — outside the lock hashes and hand-edit detection', () => {
  const f = makeFixture();
  try {
    f.write('gen/alpha/mutation.json', '{}\n');
    f.write('gen/alpha/compare.json', '{}\n');
    assert.equal(f.run('lock', 'alpha').code, 0);
    const lock = readLock(f.root, 'alpha');
    assert.ok(lock !== null && lock !== 'invalid');
    assert.deepEqual(Object.keys(lock.files).filter((x) => x.endsWith('.json')), []);
    f.write('gen/alpha/mutation.json', '{"changed": true}\n');
    f.rm('gen/alpha/compare.json');
    const c = f.run('check', 'alpha');
    assert.equal(c.code, 0, c.stdout);
    assert.doesNotMatch(c.stdout, /HAND-EDIT/);
    const st = JSON.parse(f.run('status', '--json').stdout).nodes.find((n: { id: string }) => n.id === 'alpha');
    assert.equal(st.status, 'fresh');
    assert.deepEqual(st.notes, []);
  } finally {
    f.cleanup();
  }
});

test('lock warns, never refuses, when mutation.json is missing, stale, or has unclassified or gap survivors', async () => {
  const f = makeFixture();
  const work = workDir();
  try {
    let r = f.run('lock', 'alpha');
    assert.equal(r.code, 0, r.stdout + r.stderr);
    assert.equal(otherWarnings(r.stderr), 'warning: no gen/alpha/mutation.json: the checks have not been mutation-tested (mutate alpha)\n');
    const extras = path.join(work, 'x.json');
    fs.writeFileSync(extras, JSON.stringify([{ id: 'S01', file: 'add.ts', find: 'return a + b;', replace: 'return b + a;', note: 'commuted' }]));
    await runIn(f, ['mutate', 'alpha', '--extra', extras, '--jobs', '1'], { ...FAST, workDir: work });
    assert.equal(byId(f, 'S01').outcome, 'survived');
    r = f.run('lock', 'alpha');
    assert.equal(r.code, 0);
    assert.equal(otherWarnings(r.stderr), 'warning: gen/alpha/mutation.json has 1 unclassified survivor (mutate alpha --classify <mutant>=equivalent|unpromised|gap)\n');
    await runIn(f, ['mutate', 'alpha', '--classify', 'S01=gap']);
    assert.equal(otherWarnings(f.run('lock', 'alpha').stderr), 'warning: gen/alpha/mutation.json has 1 survivor classed gap: each needs a killing test and a check-gap hole\n');
    await runIn(f, ['mutate', 'alpha', '--classify', 'S01=equivalent', '--note', 'add is commutative']);
    assert.equal(otherWarnings(f.run('lock', 'alpha').stderr), '');
    f.edit('gen/alpha/check/add.test.ts', 'assert.equal(add(2, 3), 5);', 'assert.equal(add(2, 3), 5);\n  assert.equal(add(0, 0), 0);');
    r = f.run('lock', '--regenerated', 'a test added', 'alpha');
    assert.equal(r.code, 0);
    assert.equal(otherWarnings(r.stderr), 'warning: gen/alpha/mutation.json is stale: the checks changed since it was recorded (mutate alpha)\n');
    f.edit('gen/alpha/add.ts', 'return a + b;', 'return b + a;');
    assert.equal(otherWarnings(f.run('lock', '--regenerated', 'add regenerated', 'alpha').stderr), 'warning: gen/alpha/mutation.json is stale: the implementation and checks changed since it was recorded (mutate alpha)\n');
    assert.equal(f.run('lock', '--clarification', 'alpha').code, 1, 'other refusals are unchanged');
  } finally {
    f.cleanup();
    fs.rmSync(work, { recursive: true, force: true });
  }
});

test('mutate: an unknown unit directory and a graph error are refused', async () => {
  const f = makeFixture();
  try {
    f.rm('gen/beta');
    assert.match((await runIn(f, ['mutate', 'beta'])).stderr, /gen\/beta\/ does not exist/);
    assert.equal(os.platform() === 'win32' || (await runIn(f, ['mutate', 'alpha', '--show', 'x'])).code === 1, true);
  } finally {
    f.cleanup();
  }
});
