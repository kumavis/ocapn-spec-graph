// Builds the static site that publishes the workflow (its documents and its tool) for agents:
// `node tools/site.ts --out <dir> --base-url <url/> [--version <string>] [--workflow <dir>]`.
//
// The files published are the workflow directory's files as git tracks them (`git ls-files`;
// outside a repository, a walk that skips node_modules and dot-directories), so an untracked or
// ignored file is never published. The entry document, ADOPTING.md, carries two placeholders,
// the site's base URL and the version, written as a name in double braces; they are replaced in
// every published text file, and the build fails if a placeholder of that shape is left.
//
// Writes into <dir>:
//   index.html                    the entry document, escaped in a <pre>, under a header of links
//   ADOPTING.md                   the entry document, raw
//   llms.txt, llms-full.txt       an index of the documents, and the documents in one file: the
//                                 entry document, the other top-level markdown documents (the
//                                 method documents), the README, the briefs, the constraints
//   workflow/<path>               every published file at its own path, and workflow/VERSION
//   specgraph-workflow.tgz        the same tree (top-level directory workflow/), reproducible
//   specgraph-workflow.tgz.sha256 its sha256, in sha256sum format
//   .nojekyll
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

const USAGE = 'usage: node tools/site.ts --out <dir> --base-url <url ending in /> [--version <string>] [--workflow <dir>]\n';
const ENTRY = 'ADOPTING.md';
const TARBALL = 'specgraph-workflow.tgz';
/** Written in pieces so that this file, which is published too, holds no placeholder. */
const placeholder = (name: string): string => `{${'{'}${name}}${'}'}`;
/** A placeholder left in a published file: a name in capitals between double braces. */
const LEFTOVER = /\{\{[A-Z][A-Z0-9_]*\}\}/;
/** mtime of every tarball entry (2000-01-01T00:00:00Z), so that the bytes do not depend on when. */
const TAR_MTIME = 946684800;

class SiteError extends Error {}

function parseArgs(argv: string[]): { out: string; baseUrl: string; version: string | undefined; workflow: string } {
  const opts = new Map<string, string>();
  for (let i = 0; i < argv.length; i += 2) {
    const k = argv[i];
    const v = argv[i + 1];
    if (k === '-h' || k === '--help') {
      process.stdout.write(USAGE);
      process.exit(0);
    }
    if (k === undefined || !['--out', '--base-url', '--version', '--workflow'].includes(k) || v === undefined) throw new SiteError(USAGE);
    opts.set(k, v);
  }
  const out = opts.get('--out');
  const baseUrl = opts.get('--base-url');
  if (out === undefined || baseUrl === undefined) throw new SiteError(USAGE);
  if (!baseUrl.endsWith('/')) throw new SiteError(`--base-url must end in a slash: ${baseUrl}`);
  if (!URL.canParse(baseUrl)) throw new SiteError(`--base-url is not a URL: ${baseUrl}`);
  const version = opts.get('--version');
  if (version !== undefined && (version === '' || /[\n\r]/.test(version))) throw new SiteError('--version must be one non-empty line');
  const workflow = opts.get('--workflow') ?? join(dirname(fileURLToPath(import.meta.url)), '..');
  return { out: resolve(out), baseUrl, version, workflow: resolve(workflow) };
}

const git = (cwd: string, ...args: string[]): string | undefined => {
  const r = spawnSync('git', args, { cwd, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  return r.status === 0 ? r.stdout : undefined;
};

/** The workflow's files, relative to it, sorted: from git when it is in a repository, else a walk. */
function listFiles(wf: string, out: string): string[] {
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
    if (rel.startsWith('/') || parts.includes('..')) throw new SiteError(`refusing to publish a path outside the workflow directory: ${rel}`);
    const real = realpathSync(join(wf, rel));
    if (!real.startsWith(realWf + sep)) throw new SiteError(`refusing to publish ${rel}: it resolves outside the workflow directory`);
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

function landing(entry: string, base: string, version: string): string {
  const title = /^#\s+(.+)$/m.exec(entry)?.[1]?.trim() ?? 'Spec-graph driven development';
  const links: [string, string][] = [
    [ENTRY, 'entry document (raw markdown)'],
    ['llms.txt', 'llms.txt (index)'],
    ['llms-full.txt', 'llms-full.txt (all documents in one file)'],
    [TARBALL, `${TARBALL} (docs and tool)`],
    ['workflow/README.md', 'workflow/README.md (the method)'],
  ];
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

function build(o: { out: string; baseUrl: string; version: string | undefined; workflow: string }): Map<string, Buffer> {
  const wf = o.workflow;
  if (!existsSync(wf) || !lstatSync(wf).isDirectory()) throw new SiteError(`not a directory: ${wf}`);
  const realOut = existsSync(o.out) ? realpathSync(o.out) : o.out;
  const realWf = realpathSync(wf);
  if (realWf === realOut || realWf.startsWith(realOut + sep)) throw new SiteError(`--out must not contain the workflow directory: ${o.out}`);
  const version = o.version ?? git(wf, 'rev-parse', 'HEAD')?.trim() ?? 'unversioned';
  const values: Record<string, string> = { SITE_URL: o.baseUrl, VERSION: version };

  const rels = listFiles(wf, o.out);
  if (!rels.includes(ENTRY)) throw new SiteError(`${ENTRY} is missing from ${wf} (or not tracked by git)`);
  if (rels.includes('VERSION')) throw new SiteError('the workflow directory has a VERSION file; the build writes its own');
  const tree = new Map<string, Buffer>();
  for (const rel of rels) tree.set(`workflow/${rel}`, substitute(readFileSync(join(wf, rel)), values));
  tree.set('workflow/VERSION', Buffer.from(version + '\n'));
  const text = (p: string): string => tree.get(p)?.toString('utf8') ?? '';
  const url = (p: string): string => o.baseUrl + p;

  const site = new Map<string, Buffer>();
  const entry = text(`workflow/${ENTRY}`);
  site.set(ENTRY, Buffer.from(entry));
  site.set('index.html', Buffer.from(landing(entry, o.baseUrl, version)));
  for (const [p, data] of tree) site.set(p, data);

  const docs = (dir: string): string[] => [...tree.keys()].filter((p) => p.startsWith(`workflow/${dir}/`) && p.endsWith('.md') && p.split('/').length === 3);
  const briefs = docs('briefs');
  const constraints = docs('constraints');
  // The method documents besides the README: every other markdown file at the top of the
  // workflow directory (the writing guide, say), in path order.
  const methodDocs = [...tree.keys()].filter((p) => /^workflow\/[^/]+\.md$/.test(p) && p !== `workflow/${ENTRY}` && p !== 'workflow/README.md');
  const tools = [...tree.keys()].filter((p) => /^workflow\/tools\/[^/]+\.ts$/.test(p));
  const listed = new Set([`workflow/${ENTRY}`, 'workflow/README.md', ...methodDocs, ...briefs, ...constraints, ...tools]);
  const other = [...tree.keys()].filter((p) => !listed.has(p));

  const fullOrder = [ENTRY, ...methodDocs, 'workflow/README.md', ...briefs, ...constraints].filter((p) => site.has(p));
  const rule = '='.repeat(78);
  site.set('llms-full.txt', Buffer.from(fullOrder.map((p) => `${rule}\nFILE: ${p}\nURL: ${url(p)}\n${rule}\n\n${text(p === ENTRY ? `workflow/${ENTRY}` : p).replace(/\n*$/, '\n')}`).join('\n')));

  const readme = text('workflow/README.md');
  const title = /^#\s+(.+)$/m.exec(readme)?.[1]?.trim() ?? 'Spec-graph driven development';
  const summary = (readme.replace(/^#.*\n+/, '').split(/\n\s*\n/)[0] ?? '').replace(/\s*\n\s*/g, ' ').trim();
  const item = (p: string, label = p.replace(/^workflow\//, '')): string => {
    const d = describe(p, text(p === ENTRY ? `workflow/${ENTRY}` : p));
    return `- [${label}](${url(p)})${d === undefined ? '' : `: ${d}`}`;
  };
  const section = (name: string, items: string[]): string => (items.length === 0 ? '' : `\n## ${name}\n\n${items.join('\n')}\n`);
  site.set(
    'llms.txt',
    Buffer.from(
      `# ${title}\n\n> ${summary}\n\nVersion ${version}. Start with ${ENTRY}; every document below is also in llms-full.txt, and the whole directory, tool included, is in ${TARBALL}.\n` +
        section('Start here', [
          item(ENTRY),
          `- [llms-full.txt](${url('llms-full.txt')}): ${ENTRY}, the method documents, every brief and every constraint, in one file`,
          `- [${TARBALL}](${url(TARBALL)}): the workflow directory (documents, tool sources and tests) as a tarball, with workflow/VERSION; sha256 in [${TARBALL}.sha256](${url(`${TARBALL}.sha256`)})`,
        ]) +
        section('Method', [...(site.has('workflow/README.md') ? [item('workflow/README.md')] : []), ...methodDocs.map((p) => item(p))]) +
        section('Briefs', briefs.map((p) => item(p))) +
        section('Constraints', constraints.map((p) => item(p))) +
        section('Tool', tools.map((p) => item(p))) +
        section('Optional', other.map((p) => item(p))),
    ),
  );

  const tgz = tarGz(tree);
  site.set(TARBALL, tgz);
  site.set(`${TARBALL}.sha256`, Buffer.from(`${createHash('sha256').update(tgz).digest('hex')}  ${TARBALL}\n`));
  site.set('.nojekyll', Buffer.alloc(0));

  const left: string[] = [];
  for (const [p, data] of site) {
    const m = p === TARBALL ? null : LEFTOVER.exec(data.toString('utf8'));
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
  console.log(`wrote ${o.out}: ${site.size} files; llms-full.txt ${size('llms-full.txt')} bytes, ${TARBALL} ${size(TARBALL)} bytes`);
} catch (e) {
  if (!(e instanceof SiteError)) throw e;
  process.stderr.write(`site: ${e.message.replace(/\n$/, '')}\n`);
  process.exitCode = e.message === USAGE ? 2 : 1;
}
