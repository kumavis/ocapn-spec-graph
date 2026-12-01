// The site generator (tools/site.ts), against small workflow directories in temp dirs: the file
// set, placeholder substitution (inside the tarball too), the refusals, reproducibility, what is
// never published (ignored, untracked, outside the directory), the tarball and llms.txt.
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

/** A workflow directory `<tmp>/repo/workflow` holding FILES (plus `extra`), not yet a git repository. */
function makeWorkflow(extra: Record<string, string> = {}, omit: string[] = []): Workflow {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'site-'));
  const dir = path.join(root, 'repo', 'workflow');
  for (const [rel, content] of Object.entries({ ...FILES, ...extra })) {
    if (omit.includes(rel)) continue;
    fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
    fs.writeFileSync(path.join(dir, rel), content);
  }
  return { dir, root, cleanup: () => fs.rmSync(root, { recursive: true, force: true }) };
}

function withWorkflow(fn: (w: Workflow) => void, extra: Record<string, string> = {}, omit: string[] = []): void {
  const w = makeWorkflow(extra, omit);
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
