// Temp-dir fixture projects for the specgraph tests: a tiny spec + gen tree.
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { spawnSync } from 'node:child_process';
import { run, runAsync, type RunResult } from '../specgraph.ts';

export const REPO = path.resolve(import.meta.dirname, '..', '..');

/** The reference targets, a sibling of the workflow directory (absent in a published copy of the workflow alone). */
export const REFERENCE_TARGETS = path.join(REPO, '..', 'targets');

/** The modules of the reference targets a fixture project of this file names in its spec/config.json. */
export const FIXTURE_TARGETS: Record<string, string> = { ts: path.join(REFERENCE_TARGETS, 'ts', 'target.ts'), tla: path.join(REFERENCE_TARGETS, 'tla', 'target.ts') };

/** The spec/config.json of a fixture project of this file: the reference targets, ts the default, and `extra`. */
export function projectConfig(extra: Record<string, unknown> = {}): string {
  return JSON.stringify({ targets: FIXTURE_TARGETS, defaultTarget: 'ts', ...extra }, null, 2) + '\n';
}

/**
 * The constraint library a fixture project receives: the protocol's (`<workflow>/constraints/`)
 * and the reference targets' (each target's own `constraints/`), all copied into the fixture's
 * `spec/constraints/`.
 */
export const CONSTRAINT_LIBRARIES = [path.join(REPO, 'constraints'), ...Object.values(FIXTURE_TARGETS).map((m) => path.join(path.dirname(m), 'constraints'))];

/** Run a command through the CLI's asynchronous entry (mutate, compare), with options for tests. */
export function runIn(f: Fixture, args: string[], extra: Record<string, unknown> = {}): Promise<RunResult> {
  return runAsync(['--root', f.root, ...args], f.root, { extra });
}

/**
 * The step before a selective lock: `mutate <id> --changed` (against HEAD unless `--ref` is
 * given), one job, a short timeout floor; the fixture must be a git repository.
 */
export function mutateChanged(f: Fixture, id: string, ...more: string[]): Promise<RunResult> {
  return runIn(f, ['mutate', id, '--changed', '--jobs', '1', ...more], { minTimeoutMs: 4000 });
}

/** A fresh directory for the temporary trees of one run, so the test can see what is left in it. */
export function workDir(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'specgraph-work-'));
}

/** Live processes whose working directory or command line lies inside `dir` (a zombie counts as gone). */
export function processesIn(dir: string): { pid: number; cmd: string }[] {
  const out: { pid: number; cmd: string }[] = [];
  const real = fs.realpathSync(dir);
  for (const e of fs.readdirSync('/proc')) {
    if (!/^\d+$/.test(e) || Number(e) === process.pid) continue;
    try {
      if (/^\d+ \(.*\) Z/.test(fs.readFileSync(`/proc/${e}/stat`, 'utf8'))) continue;
      const cwd = fs.readlinkSync(`/proc/${e}/cwd`);
      const cmd = fs.readFileSync(`/proc/${e}/cmdline`, 'utf8').split('\0').join(' ');
      if (cwd === real || cwd.startsWith(real + path.sep) || cmd.includes(real) || cmd.includes(dir)) out.push({ pid: Number(e), cmd });
    } catch {
      // the process ended while we looked
    }
  }
  return out;
}

/** Wait (up to 5 s) until no process lies inside `dir`; returns the ones still there. */
export async function settled(dir: string): Promise<{ pid: number; cmd: string }[]> {
  const deadline = Date.now() + 5000;
  let left = processesIn(dir);
  while (left.length > 0 && Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, 50));
    left = processesIn(dir);
  }
  return left;
}

/** Run git in the fixture (a repository of its own, with a fixed identity). */
export function gitIn(f: Fixture, ...args: string[]): string {
  const r = spawnSync('git', ['-c', 'user.name=fixture', '-c', 'user.email=fixture@example.org', '-c', 'commit.gpgsign=false', '-c', 'init.defaultBranch=main', ...args], { cwd: f.root, encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`git ${args.join(' ')}: ${r.stderr}`);
  return r.stdout.trim();
}

/** Make the fixture a git repository and commit everything in it. */
export function gitCommitAll(f: Fixture, message: string): string {
  if (!f.exists('.git')) {
    gitIn(f, 'init', '-q');
    f.write('.gitignore', 'node_modules\n');
  }
  gitIn(f, 'add', '-A');
  gitIn(f, 'commit', '-q', '-m', message);
  return gitIn(f, 'rev-parse', 'HEAD');
}

export interface Fixture {
  root: string;
  write(rel: string, content: string): void;
  read(rel: string): string;
  exists(rel: string): boolean;
  rm(rel: string): void;
  edit(rel: string, from: string, to: string): void;
  run(...args: string[]): RunResult;
  cleanup(): void;
}

const NODE_SECTIONS = `## Vectors
- see tests

## Decisions
None.

## Open questions
None.
`;

export const ALPHA_MD = `---
id: alpha
kind: behaviour
depends: []   # leaf
upstream: [none]
---
# Alpha

Adds numbers.

## Contract
\`\`\`ts
export function add(a: number, b: number): number;
export type Pair = readonly [number, number];
\`\`\`
\`add\` never throws.

## Requirements
- **ALPHA-ADD-1** \`add(a, b)\` returns the sum of a and b.
- **ALPHA-ADD-2** \`add\` is commutative
  for all finite inputs.

${NODE_SECTIONS}`;

export const BETA_MD = `---
id: beta
kind: behaviour
depends: [alpha]
upstream: []
---
# Beta

Doubles numbers using alpha.

## Contract
\`\`\`ts
export function double(x: number): number;
\`\`\`

## Requirements
- **BETA-DBL-1** \`double(x)\` returns \`add(x, x)\`.

${NODE_SECTIONS}`;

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

/** A fixture project's directory and its Fixture handle (nothing written yet but spec/nodes/). */
export function emptyProject(): Fixture {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'specgraph-'));
  fs.mkdirSync(path.join(root, 'spec', 'nodes'), { recursive: true });
  return handle(root);
}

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

function handle(root: string): Fixture {
  const f: Fixture = {
    root,
    write(rel, content) {
      const p = path.join(root, rel);
      fs.mkdirSync(path.dirname(p), { recursive: true });
      fs.writeFileSync(p, content);
    },
    read: (rel) => fs.readFileSync(path.join(root, rel), 'utf8'),
    exists: (rel) => fs.existsSync(path.join(root, rel)),
    rm: (rel) => fs.rmSync(path.join(root, rel), { recursive: true, force: true }),
    edit(rel, from, to) {
      const s = f.read(rel);
      if (!s.includes(from)) throw new Error(`fixture edit: '${from}' not in ${rel}`);
      f.write(rel, s.replace(from, to));
    },
    run: (...args) => run(['--root', root, ...args]),
    cleanup: () => fs.rmSync(root, { recursive: true, force: true }),
  };
  return f;
}

// Authored records and holes (spec/decisions, spec/upstream, spec/holes).

const fmList = (xs: string[]): string => `[${xs.join(', ')}]`;

export function decisionMd(id: string, o: { status?: string; affects?: string[]; sources?: string[]; title?: string; extra?: string; body?: string } = {}): string {
  return `---
id: ${id}
kind: decision
status: ${o.status ?? 'decided'}    # comment
affects: ${fmList(o.affects ?? ['ALPHA-ADD-1'])}
${o.sources ? `sources: ${fmList(o.sources)}\n` : ''}${o.extra ?? ''}---
# ${o.title ?? `Decision ${id}`}

${o.body ?? `## Decision
We chose this.

## Alternatives
- That: would change ALPHA-ADD-1.
`}`;
}

export function upstreamMd(id: string, o: { source?: string; section?: string; lines?: string; sha256?: string; affects?: string[]; extra?: string } = {}): string {
  return `---
id: ${id}
kind: upstream
source: ${o.source ?? 'up:docs/Spec.md'}
section: ${o.section ?? 'Doubling'}
lines: ${o.lines ?? '2-3'}
sha256: ${o.sha256 ?? '0'.repeat(64)}
affects:
  - ${(o.affects ?? ['BETA-DBL-1']).join('\n  - ')}
${o.extra ?? ''}---
One-line summary of ${id}.
`;
}

/** A hole record. `blocks` is omitted (the class default applies) unless given. */
export function holeMd(
  id: string,
  o: { about?: string[]; foundBy?: string; cls?: string; status?: string; blocks?: string; blocksReason?: string; applied?: string[]; evidence?: string[]; title?: string; resolution?: boolean; extra?: string } = {},
): string {
  const status = o.status ?? 'open';
  return `---
id: ${id}
kind: hole
about: ${fmList(o.about ?? ['ALPHA-ADD-2'])}
found-by: ${o.foundBy ?? 'adversary-code'}
class: ${o.cls ?? 'clarification'}
status: ${status}
${o.blocks !== undefined ? `blocks: ${o.blocks}\n` : ''}${o.blocksReason !== undefined ? `blocks-reason: ${o.blocksReason}\n` : ''}${o.applied ? `applied: ${fmList(o.applied)}\n` : ''}${o.evidence ? `evidence: ${fmList(o.evidence)}\n` : ''}${o.extra ?? ''}---
# ${o.title ?? `Hole ${id}`}

What was found.
${(o.resolution ?? status === 'resolved') ? '\n## Resolution\nClarified ALPHA-ADD-2.\n' : ''}`;
}

// A five-requirement alpha, for per-requirement changes: one changed requirement is 20% of
// the node (below warnChanged), two are 40% (warns, at maxChanged), three are 60% (refused).

export const ALPHA5_MD = `---
id: alpha
kind: behaviour
depends: []
upstream: [none]
---
# Alpha

Arithmetic on numbers.

## Contract
\`\`\`ts
export function add(a: number, b: number): number;
export function neg(x: number): number;
export function mul(a: number, b: number): number;
\`\`\`
\`add\`, \`neg\` and \`mul\` never throw.

## Requirements
- **ALPHA-ADD-1** \`add(a, b)\` returns the sum of a and b.
- **ALPHA-ADD-2** \`add\` is commutative
  for all finite inputs.
- **ALPHA-NEG-1** \`neg(x)\` returns the negation of x.
- **ALPHA-MUL-1** \`mul(a, b)\` returns the product of a and b.
- **ALPHA-MUL-2** \`mul(a, 0)\` is 0 for every positive a.

## Vectors
- \`add(2, 3)\` = 5; \`neg(2)\` = -2; \`mul(2, 3)\` = 6

## Decisions
None.

## Open questions
None.
`;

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
