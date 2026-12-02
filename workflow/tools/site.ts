// Builds the static site that publishes the workflow (its documents and its tool) and the
// reference targets for agents:
// `node tools/site.ts --out <dir> --base-url <url/> [--version <string>] [--workflow <dir>] [--targets <dir>]`.
//
// Two roots are published: the protocol, the workflow directory; and the reference targets, a
// directory with one subdirectory per target (`--targets`, by default `targets/` beside the
// workflow directory when that exists; without it the site holds the protocol alone). The files
// published are each root's files as git tracks them (`git ls-files`; outside a repository, a
// walk that skips node_modules and dot-directories), so an untracked or ignored file is never
// published, and nothing outside the two roots is: a path that resolves outside its root fails
// the build. The entry document, ADOPTING.md, carries placeholders, the site's base URL and the
// version (and the list of published targets), written as a name in double braces; they are
// replaced in every published text file, the targets' included, and the build fails if a
// placeholder of that shape is left.
//
// Writes into <dir>:
//   index.html                    the entry document, escaped in a <pre>, under a header of links
//   ADOPTING.md                   the entry document, raw
//   llms.txt, llms-full.txt       an index of the documents (the protocol's, then the reference
//                                 targets'), and the protocol's documents in one file: the entry
//                                 document, the other top-level markdown documents (the method
//                                 documents), the README, the briefs, the constraints
//   workflow/<path>               every published file at its own path, and workflow/VERSION
//   specgraph-workflow.tgz        the same tree (top-level directory workflow/), reproducible
//   specgraph-workflow.tgz.sha256 its sha256, in sha256sum format
//   targets/<name>/<path>         for each target, every published file, and targets/<name>/VERSION
//   targets/<name>/llms-full.txt  the target's documents in one file: its README, its ADOPTING.md,
//                                 its other top-level documents, its briefs, its constraints
//   specgraph-target-<name>.tgz   the target's tree (top-level directory targets/<name>/), and
//   specgraph-target-<name>.tgz.sha256
//   .nojekyll
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

const USAGE = 'usage: node tools/site.ts --out <dir> --base-url <url ending in /> [--version <string>] [--workflow <dir>] [--targets <dir>]\n';
const ENTRY = 'ADOPTING.md';
const TARBALL = 'specgraph-workflow.tgz';
const targetTarball = (name: string): string => `specgraph-target-${name}.tgz`;
/** A target's name: its directory's name, which becomes part of URLs and of a file name. */
const TARGET_NAME = /^[a-z0-9][a-z0-9._-]*$/;
/** Written in pieces so that this file, which is published too, holds no placeholder. */
const placeholder = (name: string): string => `{${'{'}${name}}${'}'}`;
/** A placeholder left in a published file: a name in capitals between double braces. */
const LEFTOVER = /\{\{[A-Z][A-Z0-9_]*\}\}/;
/** mtime of every tarball entry (2000-01-01T00:00:00Z), so that the bytes do not depend on when. */
const TAR_MTIME = 946684800;

class SiteError extends Error {}

interface Options {
  out: string;
  baseUrl: string;
  version: string | undefined;
  workflow: string;
  /** The reference targets' directory, or undefined for a site of the protocol alone. */
  targets: string | undefined;
}

function parseArgs(argv: string[]): Options {
  const opts = new Map<string, string>();
  for (let i = 0; i < argv.length; i += 2) {
    const k = argv[i];
    const v = argv[i + 1];
    if (k === '-h' || k === '--help') {
      process.stdout.write(USAGE);
      process.exit(0);
    }
    if (k === undefined || !['--out', '--base-url', '--version', '--workflow', '--targets'].includes(k) || v === undefined) throw new SiteError(USAGE);
    opts.set(k, v);
  }
  const out = opts.get('--out');
  const baseUrl = opts.get('--base-url');
  if (out === undefined || baseUrl === undefined) throw new SiteError(USAGE);
  if (!baseUrl.endsWith('/')) throw new SiteError(`--base-url must end in a slash: ${baseUrl}`);
  if (!URL.canParse(baseUrl)) throw new SiteError(`--base-url is not a URL: ${baseUrl}`);
  const version = opts.get('--version');
  if (version !== undefined && (version === '' || /[\n\r]/.test(version))) throw new SiteError('--version must be one non-empty line');
  const workflow = resolve(opts.get('--workflow') ?? join(dirname(fileURLToPath(import.meta.url)), '..'));
  // An explicit --targets must exist; the default is used only when it does.
  const given = opts.get('--targets');
  const fallback = join(workflow, '..', 'targets');
  const targets = given !== undefined ? resolve(given) : existsSync(fallback) ? resolve(fallback) : undefined;
  return { out: resolve(out), baseUrl, version, workflow, targets };
}

const git = (cwd: string, ...args: string[]): string | undefined => {
  const r = spawnSync('git', args, { cwd, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  return r.status === 0 ? r.stdout : undefined;
};

/**
 * A root's files, relative to it, sorted: from git when it is in a repository, else a walk.
 * `what` names the root in refusals ("the workflow directory", "the targets directory").
 */
function listFiles(wf: string, out: string, what: string): string[] {
  let rels: string[];
  if (git(wf, 'rev-parse', '--is-inside-work-tree')?.trim() === 'true') {
    // Paths relative to wf, every tracked file under it; untracked and ignored files are not listed.
    rels = (git(wf, 'ls-files', '-z') ?? '').split('\0').filter((p) => p !== '' && existsSync(join(wf, p)));
  } else {
    rels = [];
    const walk = (dir: string): void => {
      for (const e of readdirSync(dir, { withFileTypes: true })) {
        const p = join(dir, e.name);
        if (e.isDirectory()) {
          if (e.name !== 'node_modules' && !e.name.startsWith('.') && p !== out) walk(p);
        } else if (existsSync(p)) rels.push(relative(wf, p));
      }
    };
    walk(wf);
  }
  const realWf = realpathSync(wf);
  const kept: string[] = [];
  for (const rel of rels) {
    const parts = rel.split(sep);
    if (parts.includes('node_modules')) continue;
    if (rel.startsWith('/') || parts.includes('..')) throw new SiteError(`refusing to publish a path outside ${what}: ${rel}`);
    const real = realpathSync(join(wf, rel));
    if (!real.startsWith(realWf + sep)) throw new SiteError(`refusing to publish ${rel}: it resolves outside ${what}`);
    if (lstatSync(real).isFile()) kept.push(parts.join('/'));
  }
  return kept.sort();
}

/** Replace the placeholders in a text file; a binary file (NUL byte or not UTF-8) is left alone. */
function substitute(data: Buffer, values: Record<string, string>): Buffer {
  if (data.includes(0)) return data;
  let text: string;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(data);
  } catch {
    return data;
  }
  for (const [name, value] of Object.entries(values)) text = text.split(placeholder(name)).join(value);
  return Buffer.from(text);
}

// A ustar archive, written directly: sorted entries, fixed mtime, owner 0:0 with no names.

function tarHeader(name: string, size: number, dir: boolean): Buffer {
  const h = Buffer.alloc(512);
  let base = name;
  let prefix = '';
  if (Buffer.byteLength(name) > 100) {
    // Split at a slash: the prefix field holds 155 bytes, the name field 100.
    const cut = [...name.matchAll(/\//g)].map((m) => m.index).find((i) => Buffer.byteLength(name.slice(0, i)) <= 155 && Buffer.byteLength(name.slice(i + 1)) <= 100 && i + 1 < name.length);
    if (cut === undefined) throw new SiteError(`path too long for a ustar archive: ${name}`);
    prefix = name.slice(0, cut);
    base = name.slice(cut + 1);
  }
  const put = (s: string, at: number, len: number): void => void h.write(s, at, len, 'utf8');
  const octal = (n: number, len: number): string => n.toString(8).padStart(len - 1, '0') + '\0';
  put(base, 0, 100);
  put(octal(dir ? 0o755 : 0o644, 8), 100, 8);
  put(octal(0, 8), 108, 8);
  put(octal(0, 8), 116, 8);
  put(octal(size, 12), 124, 12);
  put(octal(TAR_MTIME, 12), 136, 12);
  put(' '.repeat(8), 148, 8);
  put(dir ? '5' : '0', 156, 1);
  put('ustar\0', 257, 6);
  put('00', 263, 2);
  put(prefix, 345, 155);
  let sum = 0;
  for (const b of h) sum += b;
  put(sum.toString(8).padStart(6, '0') + '\0 ', 148, 8);
  return h;
}

function tarGz(files: Map<string, Buffer>): Buffer {
  const dirs = new Set<string>();
  for (const p of files.keys()) {
    const parts = p.split('/');
    for (let i = 1; i < parts.length; i++) dirs.add(parts.slice(0, i).join('/') + '/');
  }
  const names = [...dirs, ...files.keys()].sort();
  const blocks: Buffer[] = [];
  for (const n of names) {
    const data = files.get(n);
    if (data === undefined) {
      blocks.push(tarHeader(n, 0, true));
      continue;
    }
    blocks.push(tarHeader(n, data.length, false), data, Buffer.alloc((512 - (data.length % 512)) % 512));
  }
  blocks.push(Buffer.alloc(1024));
  // Node's gzip header carries no timestamp and no file name.
  return gzipSync(Buffer.concat(blocks), { level: 9 });
}

// Descriptions for llms.txt: a markdown file's first heading, else the first sentence of the
// first paragraph (or of a leading comment block, for a source file).

function describe(path: string, text: string): string | undefined {
  if (!path.endsWith('.md') && !path.endsWith('.ts')) return undefined;
  const body = text.replace(/^---\n[\s\S]*?\n---\n/, '');
  const heading = /^#\s+(.+)$/m.exec(body);
  if (path.endsWith('.md') && heading?.[1] !== undefined) return heading[1].trim();
  const lines = body.split('\n');
  const para: string[] = [];
  for (const l of lines) {
    const t = path.endsWith('.ts') ? (/^\s*\/\/\s?(.*)$/.exec(l)?.[1] ?? null) : l;
    if (t === null || t.trim() === '') {
      if (para.length > 0 || t === null) break;
      continue;
    }
    para.push(t.trim());
  }
  const s = para.join(' ');
  if (s === '') return undefined;
  return /^.*?[.!?](?=\s|$)/.exec(s)?.[0] ?? s;
}

const escapeHtml = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** A reference target as published: its name, its README's title, and its tree (paths `targets/<name>/...`). */
interface Target {
  name: string;
  title: string;
  tree: Map<string, Buffer>;
}

function landing(entry: string, base: string, version: string, targets: Target[]): string {
  const title = /^#\s+(.+)$/m.exec(entry)?.[1]?.trim() ?? 'Spec-graph driven development';
  const links: [string, string][] = [
    [ENTRY, 'entry document (raw markdown)'],
    ['llms.txt', 'llms.txt (index)'],
    ['llms-full.txt', 'llms-full.txt (all protocol documents in one file)'],
    [TARBALL, `${TARBALL} (docs and tool)`],
    ['workflow/README.md', 'workflow/README.md (the method)'],
  ];
  for (const t of targets) {
    const readme = `targets/${t.name}/README.md`;
    if (t.tree.has(readme)) links.push([readme, `${readme} (reference target ${t.name}: ${t.title})`]);
    links.push([targetTarball(t.name), `${targetTarball(t.name)} (reference target ${t.name})`]);
  }
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)}</title>
<style>
body { max-width: 52rem; margin: 2rem auto; padding: 0 1rem; font-family: system-ui, sans-serif; line-height: 1.5; }
pre { white-space: pre-wrap; overflow-wrap: anywhere; font: 0.9rem/1.5 ui-monospace, monospace; }
</style>
</head>
<body>
<header>
<p>Version ${escapeHtml(version)}. Raw files:</p>
<ul>
${links.map(([href, text]) => `<li><a href="${escapeHtml(base + href)}">${escapeHtml(text)}</a></li>`).join('\n')}
</ul>
</header>
<main>
<pre>${escapeHtml(entry)}</pre>
</main>
</body>
</html>
`;
}

/** The title of a markdown document: its first heading. */
const titleOf = (text: string): string | undefined => /^#\s+(.+)$/m.exec(text)?.[1]?.trim();

const byPath = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/**
 * The reference targets: every subdirectory of the targets directory that holds a published
 * file, by name, with its files relative to it. A file directly in the targets directory
 * belongs to no target and is not published.
 */
function listTargets(dir: string, out: string): Map<string, string[]> {
  const byName = new Map<string, string[]>();
  for (const rel of listFiles(dir, out, 'the targets directory')) {
    const cut = rel.indexOf('/');
    if (cut < 0) continue;
    const name = rel.slice(0, cut);
    if (!TARGET_NAME.test(name)) throw new SiteError(`a target's directory name must match ${TARGET_NAME.source}: ${name}`);
    byName.set(name, [...(byName.get(name) ?? []), rel.slice(cut + 1)]);
  }
  for (const [name, rels] of byName) {
    for (const own of ['VERSION', 'llms-full.txt']) if (rels.includes(own)) throw new SiteError(`target ${name} has a ${own} file; the build writes its own`);
  }
  return new Map([...byName].sort(([a], [b]) => byPath(a, b)));
}

/** The published targets, for the entry document: one line each, linking its ADOPTING.md (else its README). */
function targetList(targets: Map<string, string[]>, dir: string | undefined, base: string): string {
  if (targets.size === 0 || dir === undefined) return 'none';
  return [...targets]
    .map(([name, rels]) => {
      const title = rels.includes('README.md') ? titleOf(readFileSync(join(dir, name, 'README.md'), 'utf8')) : undefined;
      const doc = rels.includes('ADOPTING.md') ? 'ADOPTING.md' : rels.includes('README.md') ? 'README.md' : (rels[0] ?? '');
      return `- \`${name}\`${title === undefined ? '' : ` (${title})`}: ${base}targets/${name}/${doc}`;
    })
    .join('\n');
}

/** The markdown documents directly in `<root>/<dir>/` (dir '' for the root itself), in path order. */
function docsIn(keys: Iterable<string>, root: string, dir: string): string[] {
  const prefix = dir === '' ? `${root}/` : `${root}/${dir}/`;
  return [...keys].filter((p) => p.startsWith(prefix) && p.endsWith('.md') && !p.slice(prefix.length).includes('/')).sort(byPath);
}

function build(o: Options): Map<string, Buffer> {
  const wf = o.workflow;
  if (!existsSync(wf) || !lstatSync(wf).isDirectory()) throw new SiteError(`not a directory: ${wf}`);
  const realOut = existsSync(o.out) ? realpathSync(o.out) : o.out;
  const realWf = realpathSync(wf);
  if (realWf === realOut || realWf.startsWith(realOut + sep)) throw new SiteError(`--out must not contain the workflow directory: ${o.out}`);
  if (o.targets !== undefined) {
    if (!existsSync(o.targets) || !lstatSync(o.targets).isDirectory()) throw new SiteError(`not a directory: ${o.targets}`);
    const realT = realpathSync(o.targets);
    if (realT === realOut || realT.startsWith(realOut + sep)) throw new SiteError(`--out must not contain the targets directory: ${o.out}`);
  }
  const version = o.version ?? git(wf, 'rev-parse', 'HEAD')?.trim() ?? 'unversioned';
  const targetFiles = o.targets === undefined ? new Map<string, string[]>() : listTargets(o.targets, o.out);
  const values: Record<string, string> = { SITE_URL: o.baseUrl, VERSION: version, TARGETS: targetList(targetFiles, o.targets, o.baseUrl) };

  const rels = listFiles(wf, o.out, 'the workflow directory');
  if (!rels.includes(ENTRY)) throw new SiteError(`${ENTRY} is missing from ${wf} (or not tracked by git)`);
  if (rels.includes('VERSION')) throw new SiteError('the workflow directory has a VERSION file; the build writes its own');
  const tree = new Map<string, Buffer>();
  for (const rel of rels) tree.set(`workflow/${rel}`, substitute(readFileSync(join(wf, rel)), values));
  tree.set('workflow/VERSION', Buffer.from(version + '\n'));

  const targets: Target[] = [];
  for (const [name, trels] of targetFiles) {
    const t = new Map<string, Buffer>();
    for (const rel of trels) t.set(`targets/${name}/${rel}`, substitute(readFileSync(join(o.targets ?? '', name, rel)), values));
    t.set(`targets/${name}/VERSION`, Buffer.from(version + '\n'));
    const sorted = new Map([...t].sort(([a], [b]) => byPath(a, b)));
    targets.push({ name, title: titleOf(sorted.get(`targets/${name}/README.md`)?.toString('utf8') ?? '') ?? name, tree: sorted });
  }
  const all = new Map([...tree, ...targets.flatMap((t) => [...t.tree])]);
  const text = (p: string): string => all.get(p)?.toString('utf8') ?? '';
  const url = (p: string): string => o.baseUrl + p;

  const site = new Map<string, Buffer>();
  const entry = text(`workflow/${ENTRY}`);
  site.set(ENTRY, Buffer.from(entry));
  site.set('index.html', Buffer.from(landing(entry, o.baseUrl, version, targets)));
  for (const [p, data] of tree) site.set(p, data);

  const briefs = docsIn(tree.keys(), 'workflow', 'briefs');
  const constraints = docsIn(tree.keys(), 'workflow', 'constraints');
  // The method documents besides the README: every other markdown file at the top of the
  // workflow directory (the writing guide, say), in path order.
  const methodDocs = docsIn(tree.keys(), 'workflow', '').filter((p) => p !== `workflow/${ENTRY}` && p !== 'workflow/README.md');
  const tools = [...tree.keys()].filter((p) => /^workflow\/tools\/[^/]+\.ts$/.test(p));
  const listed = new Set([`workflow/${ENTRY}`, 'workflow/README.md', ...methodDocs, ...briefs, ...constraints, ...tools]);
  const other = [...tree.keys()].filter((p) => !listed.has(p));

  const rule = '='.repeat(78);
  const full = (paths: string[]): Buffer =>
    Buffer.from(paths.map((p) => `${rule}\nFILE: ${p}\nURL: ${url(p)}\n${rule}\n\n${text(p === ENTRY ? `workflow/${ENTRY}` : p).replace(/\n*$/, '\n')}`).join('\n'));
  // The protocol's documents only: the targets' are in their own llms-full.txt.
  site.set('llms-full.txt', full([ENTRY, ...methodDocs, 'workflow/README.md', ...briefs, ...constraints].filter((p) => site.has(p))));

  const readme = text('workflow/README.md');
  const title = titleOf(readme) ?? 'Spec-graph driven development';
  const summary = (readme.replace(/^#.*\n+/, '').split(/\n\s*\n/)[0] ?? '').replace(/\s*\n\s*/g, ' ').trim();
  const item = (p: string, label = p.replace(/^workflow\//, '')): string => {
    const d = describe(p, text(p === ENTRY ? `workflow/${ENTRY}` : p));
    return `- [${label}](${url(p)})${d === undefined ? '' : `: ${d}`}`;
  };
  const section = (name: string, items: string[], level = '##'): string => (items.length === 0 ? '' : `\n${level} ${name}\n\n${items.join('\n')}\n`);

  // Each target: its files, its llms-full.txt and its tarball; and its subsection of llms.txt.
  const targetSections: string[] = [];
  for (const t of targets) {
    const root = `targets/${t.name}`;
    const keys = [...t.tree.keys()];
    const lead = [`${root}/README.md`, `${root}/ADOPTING.md`].filter((p) => t.tree.has(p));
    const docs = [...lead, ...docsIn(keys, root, '').filter((p) => !lead.includes(p)), ...docsIn(keys, root, 'briefs'), ...docsIn(keys, root, 'constraints')];
    const rest = keys.filter((p) => !docs.includes(p));
    for (const [p, data] of t.tree) site.set(p, data);
    const fullPath = `${root}/llms-full.txt`;
    site.set(fullPath, full(docs));
    const tarName = targetTarball(t.name);
    const tgz = tarGz(t.tree);
    site.set(tarName, tgz);
    site.set(`${tarName}.sha256`, Buffer.from(`${createHash('sha256').update(tgz).digest('hex')}  ${tarName}\n`));
    const label = (p: string): string => p.slice(root.length + 1);
    targetSections.push(
      section(
        `\`${t.name}\`: ${t.title}`,
        [
          ...docs.map((p) => item(p, label(p))),
          `- [llms-full.txt](${url(fullPath)}): the target's README, ADOPTING.md, briefs and constraints, in one file`,
          `- [${tarName}](${url(tarName)}): the target's directory as a tarball (top-level directory ${root}/), with ${root}/VERSION; sha256 in [${tarName}.sha256](${url(`${tarName}.sha256`)})`,
          ...rest.map((p) => item(p, label(p))),
        ],
        '###',
      ),
    );
  }

  const intro =
    targets.length === 0
      ? `Version ${version}. Start with ${ENTRY}; every document below is also in llms-full.txt, and the whole directory, tool included, is in ${TARBALL}.\n`
      : `Version ${version}. Start with ${ENTRY}; every protocol document below is also in llms-full.txt, and the whole directory, tool included, is in ${TARBALL}. The reference targets come last, apart from the protocol, each with its own llms-full.txt and tarball.\n`;
  site.set(
    'llms.txt',
    Buffer.from(
      `# ${title}\n\n> ${summary}\n\n${intro}` +
        section('Start here', [
          item(ENTRY),
          `- [llms-full.txt](${url('llms-full.txt')}): ${ENTRY}, the method documents, every brief and every constraint, in one file`,
          `- [${TARBALL}](${url(TARBALL)}): the workflow directory (documents, tool sources and tests) as a tarball, with workflow/VERSION; sha256 in [${TARBALL}.sha256](${url(`${TARBALL}.sha256`)})`,
        ]) +
        section('Method', [...(site.has('workflow/README.md') ? [item('workflow/README.md')] : []), ...methodDocs.map((p) => item(p))]) +
        section('Briefs', briefs.map((p) => item(p))) +
        section('Constraints', constraints.map((p) => item(p))) +
        section('Tool', tools.map((p) => item(p))) +
        section('Optional', other.map((p) => item(p))) +
        (targets.length === 0
          ? ''
          : '\n## Reference targets\n\nNot part of the protocol above, which names no implementation language or formalism: targets a project may choose for its units, published with this version. Each is a directory of its own, with its documents, its briefs (addenda to the protocol\'s briefs, or replacements of them) and its constraints.\n' +
            targetSections.join('')),
    ),
  );

  const tgz = tarGz(tree);
  site.set(TARBALL, tgz);
  site.set(`${TARBALL}.sha256`, Buffer.from(`${createHash('sha256').update(tgz).digest('hex')}  ${TARBALL}\n`));
  site.set('.nojekyll', Buffer.alloc(0));

  const left: string[] = [];
  for (const [p, data] of site) {
    const m = p.endsWith('.tgz') ? null : LEFTOVER.exec(data.toString('utf8'));
    if (m) left.push(`${p}: ${m[0]}`);
  }
  if (left.length > 0) throw new SiteError(`placeholders left after substitution:\n  ${left.join('\n  ')}`);
  return site;
}

function write(out: string, site: Map<string, Buffer>): void {
  if (existsSync(out) && readdirSync(out).length > 0 && !existsSync(join(out, '.nojekyll'))) {
    throw new SiteError(`--out is a non-empty directory that is not an earlier build: ${out}`);
  }
  rmSync(out, { recursive: true, force: true });
  for (const [p, data] of site) {
    mkdirSync(dirname(join(out, p)), { recursive: true });
    writeFileSync(join(out, p), data);
  }
}

try {
  const o = parseArgs(process.argv.slice(2));
  const site = build(o);
  write(o.out, site);
  const size = (p: string): number => site.get(p)?.length ?? 0;
  const bundles = [...site.keys()].filter((p) => /^specgraph-target-.*\.tgz$/.test(p));
  console.log(`wrote ${o.out}: ${site.size} files; llms-full.txt ${size('llms-full.txt')} bytes, ${TARBALL} ${size(TARBALL)} bytes${bundles.map((p) => `, ${p} ${size(p)} bytes`).join('')}`);
} catch (e) {
  if (!(e instanceof SiteError)) throw e;
  process.stderr.write(`site: ${e.message.replace(/\n$/, '')}\n`);
  process.exitCode = e.message === USAGE ? 2 : 1;
}
