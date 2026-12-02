// The site generator (tools/site.ts), against small workflow directories in temp dirs: the file
// set, placeholder substitution (inside the tarball too), the refusals, reproducibility, what is
// never published (ignored, untracked, outside the directory), the tarball and llms.txt; and the
// reference targets published beside the protocol (a `targets/` directory beside the workflow
// directory, or none).
import assert from 'node:assert/strict';
import { spawnSync, type SpawnSyncReturns } from 'node:child_process';
import { createHash } from 'node:crypto';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import test from 'node:test';
import { gunzipSync } from 'node:zlib';
import { REPO } from './fixture.ts';

const SITE = path.join(REPO, 'tools', 'site.ts');
const BASE = 'https://example.org/docs/';
/** Built in pieces, as in site.ts, so that this file holds no placeholder of its own. */
const ph = (name: string): string => `{${'{'}${name}}${'}'}`;
const LEFTOVER = /\{\{[A-Z][A-Z0-9_]*\}\}/;
const LONG = `tools/${'deep-directory-name/'.repeat(5)}a-file-whose-path-is-longer-than-a-hundred-bytes.md`;

const FILES: Record<string, string> = {
  'ADOPTING.md': `# Adopting it\n\nRead ${ph('SITE_URL')}llms.txt (version ${ph('VERSION')}). Markup: <b>&</b>.\n`,
  'README.md': `# The method\n\nA method in one paragraph,\nover two lines.\n\nMore at ${ph('SITE_URL')}.\n`,
  'WRITING-SPECS.md': `# Writing spec text\n\nHow to word it; raw at ${ph('SITE_URL')}workflow/WRITING-SPECS.md.\n`,
  'STYLE.md': '# Style notes\n\nAnother method document.\n',
  'briefs/README.md': '# Briefs\n\nTemplates.\n',
  'briefs/worker.md': `# Brief: WORKER\n\nUses ${ph('SITE_URL')}workflow/README.md.\n`,
  'constraints/tidy.md': '---\nid: tidy\nkind: constraint\n---\n# Tidiness\n\nBody.\n',
  'tools/tool.ts': `// The tool: does things. More text.\nexport const at = '${ph('VERSION')}';\n`,
  'tools/check/tool.test.ts': '// Tests of the tool.\n',
  'package.json': '{ "private": true, "type": "module" }\n',
  [LONG]: 'deep\n',
};

interface Workflow {
  dir: string;
  root: string;
  cleanup(): void;
}

/**
 * A workflow directory `<tmp>/repo/workflow` holding FILES (plus `extra`), not yet a git
 * repository; with `targets`, also `<tmp>/repo/targets` holding those files (paths relative to it).
 */
function makeWorkflow(extra: Record<string, string> = {}, omit: string[] = [], targets?: Record<string, string>): Workflow {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'site-'));
  const dir = path.join(root, 'repo', 'workflow');
  const put = (base: string, files: Record<string, string>): void => {
    for (const [rel, content] of Object.entries(files)) {
      if (omit.includes(rel)) continue;
      fs.mkdirSync(path.dirname(path.join(base, rel)), { recursive: true });
      fs.writeFileSync(path.join(base, rel), content);
    }
  };
  put(dir, { ...FILES, ...extra });
  if (targets !== undefined) put(path.join(root, 'repo', 'targets'), targets);
  return { dir, root, cleanup: () => fs.rmSync(root, { recursive: true, force: true }) };
}

function withWorkflow(fn: (w: Workflow) => void, extra: Record<string, string> = {}, omit: string[] = [], targets?: Record<string, string>): void {
  const w = makeWorkflow(extra, omit, targets);
  try {
    fn(w);
  } finally {
    w.cleanup();
  }
}

function build(w: Workflow, out: string, ...more: string[]): SpawnSyncReturns<string> {
  const args = ['--workflow', w.dir, '--out', path.join(w.root, out), '--base-url', BASE, ...more];
  if (!more.includes('--no-version')) args.push('--version', 'v-test');
  return spawnSync(process.execPath, [SITE, ...args.filter((a) => a !== '--no-version')], { encoding: 'utf8' });
}

function listAll(dir: string): string[] {
  const out: string[] = [];
  const walk = (d: string): void => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p);
      else out.push(path.relative(dir, p).split(path.sep).join('/'));
    }
  };
  walk(dir);
  return out.sort();
}

interface TarEntry {
  name: string;
  type: string;
  mode: number;
  uid: number;
  gid: number;
  mtime: number;
  data: Buffer;
}

/** Read a ustar archive (enough of the format for what site.ts writes). */
function untar(tgz: Buffer): TarEntry[] {
  const tar = gunzipSync(tgz);
  const out: TarEntry[] = [];
  const str = (b: Buffer, at: number, len: number): string => b.subarray(at, at + len).toString('utf8').replace(/\0.*$/s, '');
  const num = (b: Buffer, at: number, len: number): number => parseInt(str(b, at, len).trim() || '0', 8);
  for (let off = 0; off + 512 <= tar.length; ) {
    const h = tar.subarray(off, off + 512);
    if (h.every((x) => x === 0)) break;
    const size = num(h, 124, 12);
    const prefix = str(h, 345, 155);
    const name = (prefix ? prefix + '/' : '') + str(h, 0, 100);
    let sum = 0;
    h.forEach((x, i) => (sum += i >= 148 && i < 156 ? 32 : x));
    assert.equal(num(h, 148, 8), sum, `checksum of ${name}`);
    assert.equal(str(h, 257, 6), 'ustar');
    out.push({ name, type: str(h, 156, 1), mode: num(h, 100, 8), uid: num(h, 108, 8), gid: num(h, 116, 8), mtime: num(h, 136, 12), data: Buffer.from(tar.subarray(off + 512, off + 512 + size)) });
    off += 512 + Math.ceil(size / 512) * 512;
  }
  return out;
}

const EXPECTED = ['.nojekyll', 'ADOPTING.md', 'index.html', 'llms-full.txt', 'llms.txt', 'specgraph-workflow.tgz', 'specgraph-workflow.tgz.sha256', ...[...Object.keys(FILES), 'VERSION'].map((p) => `workflow/${p}`)].sort();

test('site: the file set, and substitution in every published file', () => {
  withWorkflow((w) => {
    const r = build(w, 'out');
    assert.equal(r.status, 0, r.stderr);
    const out = path.join(w.root, 'out');
    assert.deepEqual(listAll(out), EXPECTED);
    const read = (p: string): string => fs.readFileSync(path.join(out, p), 'utf8');
    for (const p of listAll(out)) if (p !== 'specgraph-workflow.tgz') assert.doesNotMatch(read(p), LEFTOVER, p);
    assert.equal(read('ADOPTING.md'), `# Adopting it\n\nRead ${BASE}llms.txt (version v-test). Markup: <b>&</b>.\n`);
    assert.equal(read('workflow/ADOPTING.md'), read('ADOPTING.md'));
    assert.equal(read('workflow/tools/tool.ts'), "// The tool: does things. More text.\nexport const at = 'v-test';\n");
    assert.equal(read('workflow/briefs/worker.md'), `# Brief: WORKER\n\nUses ${BASE}workflow/README.md.\n`);
    assert.equal(read('workflow/VERSION'), 'v-test\n');
    // the landing page: the entry document escaped in a <pre>, links to the raw files, no script
    const html = read('index.html');
    assert.match(html, /<title>Adopting it<\/title>/);
    assert.match(html, /<pre>[^]*Markup: &lt;b&gt;&amp;&lt;\/b&gt;\.[^]*<\/pre>/);
    for (const f of ['ADOPTING.md', 'llms.txt', 'llms-full.txt', 'specgraph-workflow.tgz', 'workflow/README.md']) assert.ok(html.includes(`href="${BASE}${f}"`), f);
    assert.doesNotMatch(html, /<script|<link|src=/i);
    // llms-full.txt: entry, the other top-level documents (in path order), README, briefs,
    // constraints, each after a separator naming file and URL
    const full = read('llms-full.txt');
    const order = [...full.matchAll(/^FILE: (.*)\nURL: (.*)$/gm)].map((m) => [m[1], m[2]]);
    assert.deepEqual(
      order,
      ['ADOPTING.md', 'workflow/STYLE.md', 'workflow/WRITING-SPECS.md', 'workflow/README.md', 'workflow/briefs/README.md', 'workflow/briefs/worker.md', 'workflow/constraints/tidy.md'].map((p) => [p, BASE + p]),
    );
    assert.ok(full.includes(read('workflow/README.md')));
    assert.ok(full.includes(read('workflow/WRITING-SPECS.md')));
    assert.equal(read('workflow/WRITING-SPECS.md'), `# Writing spec text\n\nHow to word it; raw at ${BASE}workflow/WRITING-SPECS.md.\n`);
  });
});

test('site: the tarball holds the published tree under workflow/, with VERSION, reproducibly', () => {
  withWorkflow((w) => {
    assert.equal(build(w, 'out').status, 0);
    const out = path.join(w.root, 'out');
    const tgz = fs.readFileSync(path.join(out, 'specgraph-workflow.tgz'));
    assert.equal(tgz.readUInt32LE(4), 0, 'no gzip timestamp');
    const entries = untar(tgz);
    const names = entries.map((e) => e.name);
    assert.deepEqual(names, [...names].sort(), 'entries sorted');
    assert.ok(names.every((n) => n.startsWith('workflow/')), 'one top-level directory');
    const files = entries.filter((e) => e.type === '0');
    assert.deepEqual(files.map((e) => e.name), EXPECTED.filter((p) => p.startsWith('workflow/')));
    for (const e of entries) {
      assert.equal(e.mtime, 946684800, e.name);
      assert.equal(e.uid, 0);
      assert.equal(e.gid, 0);
      assert.equal(e.mode, e.type === '5' ? 0o755 : 0o644);
    }
    for (const e of files) {
      assert.deepEqual(e.data, fs.readFileSync(path.join(out, e.name)), e.name);
      assert.doesNotMatch(e.data.toString('utf8'), LEFTOVER, e.name);
    }
    assert.ok(names.includes(`workflow/${LONG}`) && Buffer.byteLength(`workflow/${LONG}`) > 100);
    assert.equal(files.find((e) => e.name === 'workflow/VERSION')?.data.toString(), 'v-test\n');
    // system tar reads it too, long path included
    const x = path.join(w.root, 'x');
    fs.mkdirSync(x);
    const t = spawnSync('tar', ['-xzf', path.join(out, 'specgraph-workflow.tgz'), '-C', x], { encoding: 'utf8' });
    assert.equal(t.status, 0, t.stderr);
    assert.deepEqual(fs.readdirSync(x), ['workflow']);
    assert.equal(fs.readFileSync(path.join(x, 'workflow', LONG), 'utf8'), 'deep\n');
    assert.equal(fs.readFileSync(path.join(x, 'workflow', 'ADOPTING.md'), 'utf8'), fs.readFileSync(path.join(out, 'ADOPTING.md'), 'utf8'));
    // the sha256 file, in sha256sum format
    const sha = createHash('sha256').update(tgz).digest('hex');
    assert.equal(fs.readFileSync(path.join(out, 'specgraph-workflow.tgz.sha256'), 'utf8'), `${sha}  specgraph-workflow.tgz\n`);
    // a second build, into another directory, gives the same bytes for every file
    assert.equal(build(w, 'again').status, 0);
    const again = path.join(w.root, 'again');
    assert.deepEqual(listAll(again), listAll(out));
    for (const p of listAll(out)) assert.ok(fs.readFileSync(path.join(out, p)).equals(fs.readFileSync(path.join(again, p))), p);
  });
});

test('site: every llms.txt link names a file that was written', () => {
  withWorkflow((w) => {
    assert.equal(build(w, 'out').status, 0);
    const out = path.join(w.root, 'out');
    const llms = fs.readFileSync(path.join(out, 'llms.txt'), 'utf8');
    assert.match(llms, /^# The method\n\n> A method in one paragraph, over two lines\.\n/);
    const links = [...llms.matchAll(/\]\(([^)]+)\)/g)].map((m) => m[1] ?? '');
    assert.ok(links.length >= 10);
    for (const l of links) {
      assert.ok(l.startsWith(BASE), l);
      assert.ok(fs.existsSync(path.join(out, l.slice(BASE.length))), l);
    }
    // every document is listed, with a description from its heading or first sentence
    for (const p of ['ADOPTING.md', 'workflow/README.md', 'workflow/briefs/worker.md', 'workflow/constraints/tidy.md', 'workflow/tools/tool.ts']) assert.ok(links.includes(BASE + p), p);
    assert.ok(llms.includes(`(${BASE}workflow/constraints/tidy.md): Tidiness\n`));
    assert.ok(llms.includes(`(${BASE}workflow/tools/tool.ts): The tool: does things.\n`));
  });
});

test('site: the top-level documents besides the entry and the README are method documents', () => {
  withWorkflow((w) => {
    assert.equal(build(w, 'out').status, 0);
    const llms = fs.readFileSync(path.join(w.root, 'out', 'llms.txt'), 'utf8');
    const sections = new Map([...llms.matchAll(/^## (.+)\n\n((?:- .*\n)+)/gm)].map((m) => [m[1], m[2] ?? '']));
    assert.equal(
      sections.get('Method'),
      [
        `- [README.md](${BASE}workflow/README.md): The method`,
        `- [STYLE.md](${BASE}workflow/STYLE.md): Style notes`,
        `- [WRITING-SPECS.md](${BASE}workflow/WRITING-SPECS.md): Writing spec text`,
      ].join('\n') + '\n',
    );
    // listed once: not again under Optional, and the entry document only under Start here
    for (const [name, body] of sections) {
      if (name !== 'Method') assert.ok(!body.includes('WRITING-SPECS.md') && !body.includes('STYLE.md'), name);
    }
    assert.ok(!(sections.get('Method') ?? '').includes('ADOPTING.md'));
    assert.match(llms, /llms-full\.txt\): ADOPTING\.md, the method documents, every brief and every constraint, in one file/);
  });
  // a workflow directory with no other top-level document still builds, with the README alone
  withWorkflow(
    (w) => {
      assert.equal(build(w, 'out').status, 0);
      const llms = fs.readFileSync(path.join(w.root, 'out', 'llms.txt'), 'utf8');
      assert.match(llms, /\n## Method\n\n- \[README\.md\]\([^)]+\): The method\n\n## Briefs/);
      const full = fs.readFileSync(path.join(w.root, 'out', 'llms-full.txt'), 'utf8');
      assert.deepEqual([...full.matchAll(/^FILE: (.*)$/gm)].map((m) => m[1]).slice(0, 2), ['ADOPTING.md', 'workflow/README.md']);
    },
    {},
    ['WRITING-SPECS.md', 'STYLE.md'],
  );
});

test('site: refuses a missing entry document, a base URL without a slash, and a placeholder left', () => {
  withWorkflow(
    (w) => {
      const r = build(w, 'out');
      assert.equal(r.status, 1);
      assert.match(r.stderr, /ADOPTING\.md is missing/);
      assert.ok(!fs.existsSync(path.join(w.root, 'out')));
    },
    {},
    ['ADOPTING.md'],
  );
  withWorkflow((w) => {
    const r = spawnSync(process.execPath, [SITE, '--workflow', w.dir, '--out', path.join(w.root, 'out'), '--base-url', 'https://example.org/docs'], { encoding: 'utf8' });
    assert.equal(r.status, 1);
    assert.match(r.stderr, /--base-url must end in a slash/);
    assert.ok(!fs.existsSync(path.join(w.root, 'out')));
  });
  withWorkflow(
    (w) => {
      const r = build(w, 'out');
      assert.equal(r.status, 1);
      assert.ok(r.stderr.includes(`workflow/constraints/odd.md: ${ph('OTHER')}`), r.stderr);
      assert.ok(!fs.existsSync(path.join(w.root, 'out')));
    },
    { 'constraints/odd.md': `# Odd\n\nSee ${ph('OTHER')}.\n` },
  );
});

test('site: outside a repository, node_modules and dot-directories are skipped; a path outside the directory is refused', () => {
  withWorkflow(
    (w) => {
      const r = build(w, 'out');
      assert.equal(r.status, 0, r.stderr);
      assert.deepEqual(listAll(path.join(w.root, 'out')), EXPECTED);
    },
    { 'node_modules/dep/index.js': 'x\n', '.cache/secret.md': 'x\n' },
  );
  withWorkflow((w) => {
    fs.writeFileSync(path.join(w.root, 'repo', 'private.md'), 'private\n');
    fs.symlinkSync(path.join('..', '..', 'private.md'), path.join(w.dir, 'briefs', 'linked.md'));
    const r = build(w, 'out');
    assert.equal(r.status, 1);
    assert.match(r.stderr, /refusing to publish briefs\/linked\.md: it resolves outside the workflow directory/);
    assert.ok(!fs.existsSync(path.join(w.root, 'out')));
  });
  // an output directory that holds the workflow directory is refused (it would be removed)
  withWorkflow((w) => {
    const r = spawnSync(process.execPath, [SITE, '--workflow', w.dir, '--out', path.join(w.root, 'repo'), '--base-url', BASE], { encoding: 'utf8' });
    assert.equal(r.status, 1);
    assert.match(r.stderr, /--out must not contain the workflow directory/);
    assert.ok(fs.existsSync(path.join(w.dir, 'ADOPTING.md')));
  });
});

test('site: in a repository, only tracked files of the workflow directory are published', () => {
  withWorkflow((w) => {
    const repo = path.join(w.root, 'repo');
    const git = (...args: string[]): string => {
      const r = spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.invalid', '-c', 'commit.gpgsign=false', '-c', 'init.defaultBranch=main', ...args], { cwd: repo, encoding: 'utf8' });
      assert.equal(r.status, 0, r.stderr);
      return r.stdout.trim();
    };
    fs.writeFileSync(path.join(repo, 'private.md'), 'private\n');
    fs.writeFileSync(path.join(repo, '.gitignore'), 'workflow/ignored.md\n_site/\n');
    fs.writeFileSync(path.join(w.dir, 'ignored.md'), 'ignored\n');
    git('init', '-q');
    git('add', '-A');
    git('commit', '-q', '-m', 'init');
    fs.writeFileSync(path.join(w.dir, 'untracked.md'), 'untracked\n');
    const head = git('rev-parse', 'HEAD');
    // --out inside the workflow directory: ignored by git, so never published either
    const r = spawnSync(process.execPath, [SITE, '--workflow', w.dir, '--out', path.join(w.dir, '_site'), '--base-url', BASE], { encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
    const out = path.join(w.dir, '_site');
    assert.deepEqual(listAll(out), EXPECTED);
    // without --version, the version is the commit
    assert.equal(fs.readFileSync(path.join(out, 'workflow', 'VERSION'), 'utf8'), `${head}\n`);
    assert.ok(fs.readFileSync(path.join(out, 'ADOPTING.md'), 'utf8').includes(`(version ${head})`));
    const names = untar(fs.readFileSync(path.join(out, 'specgraph-workflow.tgz'))).map((e) => e.name);
    for (const n of ['workflow/ignored.md', 'workflow/untracked.md', 'workflow/private.md', 'private.md']) assert.ok(!names.includes(n), n);
    // a rebuild into the same directory replaces it
    const r2 = spawnSync(process.execPath, [SITE, '--workflow', w.dir, '--out', out, '--base-url', BASE], { encoding: 'utf8' });
    assert.equal(r2.status, 0, r2.stderr);
    assert.deepEqual(listAll(out), EXPECTED);
    // an entry document that exists but is not tracked is missing
    git('rm', '-q', '--cached', 'workflow/ADOPTING.md');
    const r3 = build(w, 'out');
    assert.equal(r3.status, 1);
    assert.match(r3.stderr, /ADOPTING\.md is missing .*not tracked by git/);
  });
});

// Reference targets: `<repo>/targets/<name>/`, beside the workflow directory.

const TARGETS: Record<string, string> = {
  'ts/README.md': `# Target ts\n\nA reference target; site ${ph('SITE_URL')}.\n`,
  'ts/ADOPTING.md': `# Adopting target ts\n\nVersion ${ph('VERSION')}; then back to ${ph('SITE_URL')}ADOPTING.md.\n`,
  'ts/NOTES.md': '# Notes on ts\n\nAnother document.\n',
  'ts/briefs/implementer.md': '# Addendum for target ts: IMPLEMENTER\n\nHow.\n',
  'ts/briefs/check-writer.md': '# Addendum for target ts: CHECK WRITER\n\nHow.\n',
  'ts/constraints/typed.md': '---\nid: typed\nkind: constraint\n---\n# Typed\n\nBody.\n',
  'ts/target.ts': '// The ts target module.\nexport const name = "ts";\n',
  'tla/README.md': '# Target tla\n\nModels.\n',
  'tla/briefs/model-author.md': '# Brief: MODEL AUTHOR\n\nReplaces implementer.md.\n',
  'tla/constraints/models.md': '---\nid: models\nkind: constraint\n---\n# Models\n\nBody.\n',
  'STRAY.md': '# Not a target\n\nA file directly in the targets directory.\n',
};
const TARGET_FILES = Object.keys(TARGETS).filter((p) => p.includes('/'));
const targetFilesOf = (name: string): string[] => [...TARGET_FILES.filter((p) => p.startsWith(`${name}/`)), `${name}/VERSION`].map((p) => `targets/${p}`).sort();
const EXPECTED_WITH_TARGETS = [
  ...EXPECTED,
  ...['ts', 'tla'].flatMap((n) => [...targetFilesOf(n), `targets/${n}/llms-full.txt`, `specgraph-target-${n}.tgz`, `specgraph-target-${n}.tgz.sha256`]),
].sort();

function withTargets(fn: (w: Workflow) => void, extra: Record<string, string> = {}, targets: Record<string, string> = TARGETS): void {
  withWorkflow(fn, extra, [], targets);
}

test('site: with no targets directory beside the workflow, the site is the protocol alone', () => {
  withWorkflow((w) => {
    assert.equal(build(w, 'out').status, 0);
    const out = path.join(w.root, 'out');
    assert.deepEqual(listAll(out), EXPECTED);
    const llms = fs.readFileSync(path.join(out, 'llms.txt'), 'utf8');
    assert.doesNotMatch(llms, /Reference targets|targets\//);
    assert.doesNotMatch(fs.readFileSync(path.join(out, 'index.html'), 'utf8'), /targets\/|specgraph-target-/);
  });
  // an explicit --targets that does not exist is refused
  withWorkflow((w) => {
    const r = build(w, 'out', '--targets', path.join(w.root, 'nowhere'));
    assert.equal(r.status, 1);
    assert.match(r.stderr, /not a directory: .*nowhere/);
    assert.ok(!fs.existsSync(path.join(w.root, 'out')));
  });
});

test('site: targets beside the workflow are published under targets/<name>/, with substitution, apart from the protocol', () => {
  withTargets(
    (w) => {
      const r = build(w, 'out');
      assert.equal(r.status, 0, r.stderr);
      const out = path.join(w.root, 'out');
      assert.deepEqual(listAll(out), EXPECTED_WITH_TARGETS);
      const read = (p: string): string => fs.readFileSync(path.join(out, p), 'utf8');
      for (const p of listAll(out)) if (!p.endsWith('.tgz')) assert.doesNotMatch(read(p), LEFTOVER, p);
      // placeholders in target files, and the list of targets in the entry document
      assert.equal(read('targets/ts/ADOPTING.md'), `# Adopting target ts\n\nVersion v-test; then back to ${BASE}ADOPTING.md.\n`);
      assert.equal(read('targets/ts/VERSION'), 'v-test\n');
      assert.ok(read('ADOPTING.md').includes(`\n- \`tla\` (Target tla): ${BASE}targets/tla/README.md\n- \`ts\` (Target ts): ${BASE}targets/ts/ADOPTING.md\n`), read('ADOPTING.md'));
      // a file directly in targets/ belongs to no target
      assert.ok(!fs.existsSync(path.join(out, 'targets', 'STRAY.md')));
      // the protocol's llms-full.txt holds the protocol's documents only
      const full = read('llms-full.txt');
      assert.deepEqual(
        [...full.matchAll(/^FILE: (.*)$/gm)].map((m) => m[1]),
        ['ADOPTING.md', 'workflow/STYLE.md', 'workflow/WRITING-SPECS.md', 'workflow/README.md', 'workflow/briefs/README.md', 'workflow/briefs/worker.md', 'workflow/constraints/tidy.md'],
      );
      assert.doesNotMatch(full, /^(FILE|URL): .*targets\//m);
      // each target's llms-full.txt: README, ADOPTING, other top-level documents, briefs, constraints
      const tsFull = read('targets/ts/llms-full.txt');
      assert.deepEqual(
        [...tsFull.matchAll(/^FILE: (.*)\nURL: (.*)$/gm)].map((m) => [m[1], m[2]]),
        ['README.md', 'ADOPTING.md', 'NOTES.md', 'briefs/check-writer.md', 'briefs/implementer.md', 'constraints/typed.md'].map((p) => [`targets/ts/${p}`, `${BASE}targets/ts/${p}`]),
      );
      assert.ok(tsFull.includes(read('targets/ts/ADOPTING.md')));
      assert.deepEqual([...read('targets/tla/llms-full.txt').matchAll(/^FILE: (.*)$/gm)].map((m) => m[1]), ['targets/tla/README.md', 'targets/tla/briefs/model-author.md', 'targets/tla/constraints/models.md']);
      // llms.txt: the reference targets come last, one subsection per target
      const llms = read('llms.txt');
      const h2 = [...llms.matchAll(/^## (.+)$/gm)].map((m) => m[1]);
      assert.deepEqual(h2, ['Start here', 'Method', 'Briefs', 'Constraints', 'Tool', 'Optional', 'Reference targets']);
      const refs = llms.slice(llms.indexOf('\n## Reference targets\n'));
      assert.deepEqual([...refs.matchAll(/^### (.+)$/gm)].map((m) => m[1]), ['`tla`: Target tla', '`ts`: Target ts']);
      const before = llms.slice(0, llms.indexOf('\n## Reference targets\n'));
      assert.doesNotMatch(before, /targets\/|specgraph-target-/);
      for (const p of ['targets/ts/README.md', 'targets/ts/ADOPTING.md', 'targets/ts/briefs/implementer.md', 'targets/ts/constraints/typed.md', 'targets/ts/target.ts', 'targets/ts/llms-full.txt', 'specgraph-target-ts.tgz', 'specgraph-target-ts.tgz.sha256', 'specgraph-target-tla.tgz']) {
        assert.ok(refs.includes(`(${BASE}${p})`), p);
      }
      assert.ok(refs.includes(`- [briefs/implementer.md](${BASE}targets/ts/briefs/implementer.md): Addendum for target ts: IMPLEMENTER\n`));
      for (const l of [...llms.matchAll(/\]\(([^)]+)\)/g)].map((m) => m[1] ?? '')) assert.ok(fs.existsSync(path.join(out, l.slice(BASE.length))), l);
      // the landing page links each target's README and tarball
      const html = read('index.html');
      for (const f of ['targets/ts/README.md', 'targets/tla/README.md', 'specgraph-target-ts.tgz', 'specgraph-target-tla.tgz']) assert.ok(html.includes(`href="${BASE}${f}"`), f);
      // the protocol's tarball holds nothing of the targets
      assert.ok(untar(fs.readFileSync(path.join(out, 'specgraph-workflow.tgz'))).every((e) => e.name.startsWith('workflow/')));
    },
    { 'ADOPTING.md': `# Adopting it\n\nRead ${ph('SITE_URL')}llms.txt (version ${ph('VERSION')}).\n\nTargets:\n\n${ph('TARGETS')}\n` },
  );
});

test('site: each target tarball holds targets/<name>/ with VERSION, reproducibly', () => {
  withTargets((w) => {
    assert.equal(build(w, 'out').status, 0);
    const out = path.join(w.root, 'out');
    for (const name of ['ts', 'tla']) {
      const file = `specgraph-target-${name}.tgz`;
      const tgz = fs.readFileSync(path.join(out, file));
      assert.equal(tgz.readUInt32LE(4), 0, 'no gzip timestamp');
      const entries = untar(tgz);
      const names = entries.map((e) => e.name);
      assert.deepEqual(names, [...names].sort());
      assert.ok(names.every((n) => n.startsWith(`targets/${name}/`) || n === 'targets/'), names.join(' '));
      const files = entries.filter((e) => e.type === '0');
      assert.deepEqual(files.map((e) => e.name), targetFilesOf(name));
      for (const e of entries) assert.equal(e.mtime, 946684800, e.name);
      for (const e of files) assert.deepEqual(e.data, fs.readFileSync(path.join(out, e.name)), e.name);
      assert.equal(files.find((e) => e.name === `targets/${name}/VERSION`)?.data.toString(), 'v-test\n');
      const sha = createHash('sha256').update(tgz).digest('hex');
      assert.equal(fs.readFileSync(path.join(out, `${file}.sha256`), 'utf8'), `${sha}  ${file}\n`);
      const x = path.join(w.root, `x-${name}`);
      fs.mkdirSync(x);
      const t = spawnSync('tar', ['-xzf', path.join(out, file), '-C', x], { encoding: 'utf8' });
      assert.equal(t.status, 0, t.stderr);
      assert.deepEqual(fs.readdirSync(x), ['targets']);
      assert.deepEqual(fs.readdirSync(path.join(x, 'targets')), [name]);
    }
    assert.equal(build(w, 'again').status, 0);
    const again = path.join(w.root, 'again');
    assert.deepEqual(listAll(again), listAll(out));
    for (const p of listAll(out)) assert.ok(fs.readFileSync(path.join(out, p)).equals(fs.readFileSync(path.join(again, p))), p);
  });
});

test('site: targets refusals: a placeholder left, a symlink out of the targets directory, a VERSION of its own, a bad name, --out holding it', () => {
  withTargets(
    (w) => {
      const r = build(w, 'out');
      assert.equal(r.status, 1);
      assert.ok(r.stderr.includes(`targets/ts/briefs/odd.md: ${ph('OTHER')}`), r.stderr);
      assert.ok(!fs.existsSync(path.join(w.root, 'out')));
    },
    {},
    { ...TARGETS, 'ts/briefs/odd.md': `# Odd\n\nSee ${ph('OTHER')}.\n` },
  );
  withTargets((w) => {
    // the workflow directory is outside the targets directory too
    fs.symlinkSync(path.join('..', '..', 'workflow', 'README.md'), path.join(w.root, 'repo', 'targets', 'ts', 'linked.md'));
    const r = build(w, 'out');
    assert.equal(r.status, 1);
    assert.match(r.stderr, /refusing to publish ts\/linked\.md: it resolves outside the targets directory/);
    assert.ok(!fs.existsSync(path.join(w.root, 'out')));
  });
  withTargets(
    (w) => {
      const r = build(w, 'out');
      assert.equal(r.status, 1);
      assert.match(r.stderr, /target tla has a VERSION file; the build writes its own/);
    },
    {},
    { ...TARGETS, 'tla/VERSION': 'mine\n' },
  );
  withTargets(
    (w) => {
      const r = build(w, 'out');
      assert.equal(r.status, 1);
      assert.match(r.stderr, /a target's directory name must match .*: Bad Name/);
    },
    {},
    { ...TARGETS, 'Bad Name/README.md': '# Bad\n' },
  );
  withTargets((w) => {
    // an output directory that holds the targets directory is refused (it would be removed)
    const t = path.join(w.root, 't');
    fs.mkdirSync(t);
    fs.renameSync(path.join(w.root, 'repo', 'targets'), path.join(t, 'targets'));
    const r = spawnSync(process.execPath, [SITE, '--workflow', w.dir, '--targets', path.join(t, 'targets'), '--out', t, '--base-url', BASE], { encoding: 'utf8' });
    assert.equal(r.status, 1);
    assert.match(r.stderr, /--out must not contain the targets directory/);
    assert.ok(fs.existsSync(path.join(t, 'targets', 'ts', 'README.md')));
  });
});

test('site: --targets names a targets directory anywhere; the default is the sibling of the workflow directory', () => {
  withTargets((w) => {
    // moved away from the workflow directory: no default, the site is the protocol alone ...
    const elsewhere = path.join(w.root, 'elsewhere');
    fs.renameSync(path.join(w.root, 'repo', 'targets'), elsewhere);
    assert.equal(build(w, 'out').status, 0);
    assert.deepEqual(listAll(path.join(w.root, 'out')), EXPECTED);
    // ... unless named
    const r = build(w, 'named', '--targets', elsewhere);
    assert.equal(r.status, 0, r.stderr);
    assert.deepEqual(listAll(path.join(w.root, 'named')), EXPECTED_WITH_TARGETS);
  });
});

test('site: in a repository, only tracked files of the targets directory are published, and nothing outside the two roots', () => {
  withTargets((w) => {
    const repo = path.join(w.root, 'repo');
    const git = (...args: string[]): void => {
      const r = spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.invalid', '-c', 'commit.gpgsign=false', '-c', 'init.defaultBranch=main', ...args], { cwd: repo, encoding: 'utf8' });
      assert.equal(r.status, 0, r.stderr);
    };
    fs.writeFileSync(path.join(repo, 'private.md'), 'private\n');
    fs.mkdirSync(path.join(repo, 'project'));
    fs.writeFileSync(path.join(repo, 'project', 'secret.md'), 'secret\n');
    fs.writeFileSync(path.join(repo, '.gitignore'), 'targets/ts/ignored.md\n');
    fs.writeFileSync(path.join(repo, 'targets', 'ts', 'ignored.md'), 'ignored\n');
    git('init', '-q');
    git('add', '-A');
    git('commit', '-q', '-m', 'init');
    fs.writeFileSync(path.join(repo, 'targets', 'tla', 'untracked.md'), 'untracked\n');
    const r = build(w, 'out');
    assert.equal(r.status, 0, r.stderr);
    const out = path.join(w.root, 'out');
    assert.deepEqual(listAll(out), EXPECTED_WITH_TARGETS);
    const names = ['ts', 'tla'].flatMap((n) => untar(fs.readFileSync(path.join(out, `specgraph-target-${n}.tgz`))).map((e) => e.name));
    for (const n of ['targets/ts/ignored.md', 'targets/tla/untracked.md']) assert.ok(!names.includes(n), n);
    for (const p of listAll(out)) {
      const data = fs.readFileSync(path.join(out, p), 'utf8');
      assert.ok(!data.includes('private\n') && !data.includes('secret\n'), p);
    }
    // a target whose files are all untracked is not published
    git('rm', '-q', '-r', '--cached', 'targets/tla');
    assert.equal(build(w, 'again').status, 0);
    const again = listAll(path.join(w.root, 'again'));
    assert.ok(!again.some((p) => p.startsWith('targets/tla/') || p.startsWith('specgraph-target-tla')), again.join(' '));
    assert.ok(again.includes('targets/ts/README.md'));
  });
});
