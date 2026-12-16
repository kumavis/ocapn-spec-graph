// The lean target: units that are Lean 4 developments — a model, statements of what must hold of
// it, and machine-checked proofs of those statements.
//
// Layout of a lean unit gen/<id>/ (module names: <Root>.<Stem>, <Root>.check.<Stem>,
// <Root>.proofs.<Stem>, where <Root> is the unit id in UpperCamelCase, `two-party` -> TwoParty):
//   *.lean              the model: types, the state, the transition relation, helpers
//   check/*.lean        statements: `def <Name> : Prop := ...`, each with `-- check: <ID>, ...` right above
//   proofs/*.lean       proofs: `theorem <name> : <Statement> := ...`, each with `-- proves: <ID>, ...` right above
//
// Comment conventions (Lean line comments, on a line of their own):
//   -- req: ID, ID           above a definition of the model: it exists because of those requirements
//   -- req-none: ID — why    in the model: a requirement that needs no definition of its own
//   -- check: ID, ID         in the comment block right above a statement of check/: what it states
//   -- without: ID, ID       beside a -- check: line: the statement refutes the guarantee without
//                            those restrictions (the broader failure, committed)
//   -- proves: ID, ID        in the comment block right above a theorem of proofs/
//
// This module reads the files (a lexer that blanks comments and strings), the node keys and the
// settings, and reports the LEAN-n findings and the citations. Running Lean is run.ts.

import * as fs from 'node:fs';
import * as path from 'node:path';
import type { BehaviourNode, Citation, FileAnalysis, Finding, Spec } from '../../workflow/tools/target-api.ts';
import { cmp, isPlainObject, ownName, unitDirOf, unitFiles } from './host.ts';

// ---------------------------------------------------------------------------
// Node keys: models, checked-only, restrictions

/** A node's `models:`. */
export const modelsOf = (n: BehaviourNode): string[] => (n.keys.get('models') as string[] | undefined) ?? []; // narrow: leanReadNodeKeys sets a string[]
/** A node's `checked-only:`. */
export const checkedOnlyOf = (n: BehaviourNode): string[] => (n.keys.get('checked-only') as string[] | undefined) ?? []; // narrow: leanReadNodeKeys sets a string[]
/** A node's `restrictions:`. */
export const restrictionsOf = (n: BehaviourNode): string[] => (n.keys.get('restrictions') as string[] | undefined) ?? []; // narrow: leanReadNodeKeys sets a string[]
/** Whether a node is of this target (by the name the project's config gives it). */
export const isLean = (n: { target: string }): boolean => n.target === ownName();

/** The frontmatter keys only a lean node takes (the `tla` target defines the same three, with the same meaning). */
export const LEAN_NODE_KEYS = {
  models: { kind: 'nodes', help: 'the code units whose behaviour this model abstracts (informational)' },
  'checked-only': { kind: 'requirements', help: 'requirement IDs the model does not cite: guarantees its statements state and its proofs prove' },
  restrictions: { kind: 'requirements', help: 'requirement IDs that narrow where the proved guarantees hold; each needs a decision record (the sign-off)' },
} as const;

/** Read `models:`, `checked-only:` and `restrictions:` from a node's frontmatter (any node's; on another target's they are then refused or read by it). */
export function leanReadNodeKeys(fm: ReadonlyMap<string, string | string[]>, report: (message: string) => void): Map<string, unknown> {
  const listKey = (key: string): string[] => {
    const v = fm.get(key);
    if (v === undefined) return [];
    if (typeof v === 'string') {
      report(`'${key}' must be a list, e.g. [a, b]`);
      return [];
    }
    if (new Set(v).size !== v.length) report(`'${key}' lists an entry twice`);
    return v;
  };
  return new Map<string, unknown>([['models', listKey('models')], ['checked-only', listKey('checked-only')], ['restrictions', listKey('restrictions')]]);
}

/** Module roots a unit may not take: the toolchain's own libraries. */
export const RESERVED_ROOTS = ['Init', 'Std', 'Lean', 'Lake', 'LeanChecker', 'LeanExport', 'LeanIR', 'Leanc', 'Mathlib', 'Batteries', 'Aesop', 'Qq', 'ProofWidgets', 'Plausible'];

/** The module root of a unit: its id in UpperCamelCase (`two-party` is `TwoParty`). */
export function moduleRoot(id: string): string {
  return id.split('-').filter((p) => p !== '').map((p) => (p[0] ?? '').toUpperCase() + p.slice(1)).join('');
}

/** `models` names units of another target, `checked-only` and `restrictions` the node's own requirements; the root is not a library's. */
export function leanValidateNode(n: BehaviourNode, spec: Spec, report: (message: string) => void): void {
  if (!isLean(n)) return; // another target reads the same keys and validates its own nodes
  for (const m of modelsOf(n)) {
    const mn = spec.nodes.get(m);
    if (!mn) report(`'models' names '${m}', which is not a behaviour node`);
    else if (isLean(mn)) report(`'models' names '${m}', a lean unit: a model abstracts the behaviour of units of other targets`);
  }
  const own = new Set(n.requirements.map((r) => r.id));
  for (const key of ['checked-only', 'restrictions'] as const) {
    for (const x of key === 'checked-only' ? checkedOnlyOf(n) : restrictionsOf(n)) {
      if (!own.has(x)) report(`'${key}' names '${x}', which is not a requirement of this node`);
    }
  }
  const root = moduleRoot(n.id);
  if (RESERVED_ROOTS.includes(root)) report(`a lean unit's modules are named after it (${root}.*), and ${root} is a library of the toolchain: choose another id`);
  for (const other of spec.nodes.values()) {
    if (other.id !== n.id && isLean(other) && moduleRoot(other.id) === root && cmp(other.id, n.id) < 0) report(`its module root ${root} is also that of lean unit '${other.id}': choose ids that differ in more than hyphens`);
  }
}

/** A model and code are linked through the spec, never by a dependency: in either direction. */
export function leanDependencyError(dependant: BehaviourNode, dependency: BehaviourNode): string | null {
  if (isLean(dependant)) return `depends on '${dependency.id}', a ${dependency.target} unit: a lean unit may depend on lean units only (a model and code are linked through the spec)`;
  if (isLean(dependency)) return `depends on '${dependency.id}', a lean unit: a ${dependant.target} unit may not depend on a lean unit (they are linked through the spec)`;
  return null;
}

/** The nodes whose `models` name `id` (of any target: the `tla` target reads the same key). */
export function modelledBy(spec: Spec, id: string): string[] {
  return [...spec.nodes.values()].filter((n) => modelsOf(n).includes(id)).map((n) => n.id).sort(cmp);
}

// ---------------------------------------------------------------------------
// Restrictions and their sign-off

/** A decision record as the core gives it in spec.decisions. */
type Decision = Spec['decisions'] extends Map<string, infer D> ? D : never;

/** Whether a decision record stands (not superseded or withdrawn), as the core reads it. */
const stands = (d: Decision): boolean => d.status !== 'superseded' && d.status !== 'withdrawn';

/** The standing decision records whose `affects` names the requirement ID itself (not a whole node). */
export function decisionsFor(spec: Spec, id: string): Decision[] {
  return [...spec.decisions.values()].filter((d) => stands(d) && d.affects.includes(id)).sort((a, b) => cmp(a.id, b.id));
}

/** A restriction's sign-off: 'signed' (some standing record affecting it is `decided`), 'awaiting', or 'none' (no standing record). */
export function signOff(spec: Spec, id: string): { state: 'signed' | 'awaiting' | 'none'; decisions: Decision[] } {
  const decisions = decisionsFor(spec, id);
  if (decisions.length === 0) return { state: 'none', decisions };
  return { state: decisions.some((d) => d.status === 'decided') ? 'signed' : 'awaiting', decisions };
}

/** How the report names a restriction's decision records. */
export function signOffText(spec: Spec, id: string): string {
  const s = signOff(spec, id);
  if (s.state === 'none') return 'no decision record affects it: not signed off';
  const recs = s.decisions.map((d) => `${d.id} (${d.status})`).join(', ');
  return s.state === 'signed' ? `signed off: ${recs}` : `awaiting the owner's sign-off: ${recs}`;
}

/** The first sentence of a requirement's text. */
export function firstSentence(text: string): string {
  const t = text.replace(/^\*\*[^*]+\*\*\s*/, '').replace(/\s+/g, ' ').trim();
  const m = /^(.+?[.!?])(\s|$)/.exec(t);
  return m ? (m[1] ?? t) : t;
}

/** Status notes: what a model abstracts (on its target note), unsigned restrictions, and which lean units abstract a unit. */
export function leanStatusNotes(n: BehaviourNode, spec: Spec): { target?: string; notes: string[] } {
  const notes: string[] = [];
  const by = modelledBy(spec, n.id).filter((x) => {
    const m = spec.nodes.get(x);
    return m !== undefined && isLean(m);
  });
  if (by.length > 0) notes.push(`modelled by ${by.join(', ')} (target lean)`);
  if (isLean(n)) {
    for (const r of restrictionsOf(n)) {
      const s = signOff(spec, r);
      if (s.state !== 'signed') notes.push(`restriction ${r}: ${signOffText(spec, r)}`);
    }
  }
  const target = [...(modelsOf(n).length > 0 ? [`models ${modelsOf(n).join(', ')}`] : []), ...(restrictionsOf(n).length > 0 ? [`restricted by ${restrictionsOf(n).join(', ')}`] : [])].join('; ');
  return { ...(isLean(n) && target !== '' ? { target } : {}), notes };
}

/** `trace` notes under a requirement of a lean node. */
export function leanTraceNotes(n: BehaviourNode, id: string, spec: Spec): string[] {
  const out: string[] = [];
  if (checkedOnlyOf(n).includes(id)) out.push("checked-only: a guarantee the unit's statements state and its proofs prove; the model does not cite it");
  if (restrictionsOf(n).includes(id)) out.push(`restriction: narrows where the proved guarantees hold; ${signOffText(spec, id)}`);
  return out;
}

// ---------------------------------------------------------------------------
// The pinned toolchain and the project's configuration

/** The Lean toolchain fetch-lean downloads: a release archive, pinned by URL and sha256 (Linux x86_64). */
export const LEAN_TOOLCHAIN = {
  version: '4.37.0',
  url: 'https://github.com/leanprover/lean4/releases/download/v4.37.0/lean-4.37.0-linux.tar.zst',
  sha256: '7b808df6098591a7f3ce1d473e7a6d55043683fc9fb35242db744ce871f25a43',
  /** The directory the archive unpacks to, under <root>/.tools/. */
  dir: 'lean-4.37.0-linux',
};

/** How lean units are checked; a project overrides any key in spec/config.json under "lean". */
export interface LeanConfig {
  /** A Lean 4 toolchain directory the project installed itself (with bin/lean and bin/leanchecker); null: <root>/.tools/<dir>, written by fetch-lean. Relative to the project root. */
  toolchain: string | null;
  /** How long one Lean process (a file's elaboration, the audit, the kernel replay) may take before its process group is killed. */
  timeoutSeconds: number;
  /** How many Lean processes run at once. */
  jobs: number;
}

export const DEFAULT_LEAN_CONFIG: LeanConfig = { toolchain: null, timeoutSeconds: 600, jobs: 2 };

const LEAN_KEYS = ['toolchain', 'timeoutSeconds', 'jobs'];

/** spec/config.json "lean" (`raw`; undefined when absent) over the defaults. */
export function leanLoadConfig(raw: unknown, root: string): { config: LeanConfig; errors: string[] } {
  const out: LeanConfig = { ...DEFAULT_LEAN_CONFIG };
  const errors: string[] = [];
  if (raw === undefined) return { config: out, errors };
  if (!isPlainObject(raw)) return { config: out, errors: [`'${ownName()}' must be an object`] };
  for (const [k, x] of Object.entries(raw)) {
    const err = (message: string): void => {
      errors.push(`${ownName()}.${k}: ${message}`);
    };
    if (k === 'toolchain') {
      if (typeof x !== 'string' || x.trim() === '') err(`must be a non-empty string, a toolchain directory (got ${JSON.stringify(x)})`);
      else out.toolchain = path.resolve(root, x);
    } else if (k === 'timeoutSeconds' || k === 'jobs') {
      if (typeof x !== 'number' || !Number.isInteger(x) || x < 1) err(`must be an integer >= 1 (got ${JSON.stringify(x)})`);
      else out[k] = x;
    } else err(`unknown key (expected ${LEAN_KEYS.join(', ')})`);
  }
  return { config: out, errors };
}

/** The project's settings of this target, or the defaults. */
export const leanConfigOf = (spec: Spec): LeanConfig => (spec.targetConfig.get(ownName()) as LeanConfig | undefined) ?? DEFAULT_LEAN_CONFIG; // narrow: leanLoadConfig returns a LeanConfig

// ---------------------------------------------------------------------------
// Reading Lean source

/** A `--` comment: its line (1-based), its text after `--`, and whether it stands on a line of its own. */
export interface LineComment {
  line: number;
  text: string;
  whole: boolean;
}

const IDENT_CHAR = /[\p{L}\p{N}_'!?]/u;

/**
 * Lean source with comments (`--` to the end of the line, nested `/- ... -/`) and the contents of
 * string, raw string and character literals replaced by spaces: line and column positions are
 * kept. The `--` comments are returned by line. An approximation of Lean's lexer, used for the
 * citations and the early findings; LEAN-5 (code Lean would run) reads the raw text instead.
 */
export function scanLean(text: string): { code: string; comments: Map<number, LineComment> } {
  const out: string[] = [];
  const found: { from: number; to: number }[] = [];
  const blank = (ch: string): string => (ch === '\n' ? '\n' : ' ');
  let i = 0;
  while (i < text.length) {
    const c = text[i] ?? '';
    const n = text[i + 1] ?? '';
    const prev = i > 0 ? (text[i - 1] ?? '') : '';
    if (c === '-' && n === '-') {
      const from = i;
      while (i < text.length && text[i] !== '\n') {
        out.push(' ');
        i++;
      }
      found.push({ from, to: i });
      continue;
    }
    if (c === '/' && n === '-') {
      let depth = 1;
      out.push('  ');
      i += 2;
      while (i < text.length && depth > 0) {
        const a = text[i] ?? '';
        const b = text[i + 1] ?? '';
        if (a === '/' && b === '-') {
          depth++;
          out.push('  ');
          i += 2;
        } else if (a === '-' && b === '/') {
          depth--;
          out.push('  ');
          i += 2;
        } else {
          out.push(blank(a));
          i++;
        }
      }
      continue;
    }
    // Raw strings: r"...", r#"..."#, r##"..."##.
    if (c === 'r' && !IDENT_CHAR.test(prev)) {
      const m = /^r(#*)"/.exec(text.slice(i, i + 64));
      if (m) {
        const hashes = m[1] ?? '';
        const close = `"${hashes}`;
        const end = text.indexOf(close, i + m[0].length);
        const stop = end < 0 ? text.length : end + close.length;
        out.push(m[0]);
        for (let k = i + m[0].length; k < stop; k++) out.push(k >= stop - close.length && end >= 0 ? (text[k] ?? '') : blank(text[k] ?? ''));
        i = stop;
        continue;
      }
    }
    if (c === '"') {
      out.push('"');
      i++;
      while (i < text.length && text[i] !== '"') {
        if (text[i] === '\\' && i + 1 < text.length) {
          out.push(' ', blank(text[i + 1] ?? ''));
          i += 2;
          continue;
        }
        out.push(blank(text[i] ?? ''));
        i++;
      }
      if (i < text.length) {
        out.push('"');
        i++;
      }
      continue;
    }
    if (c === "'" && !IDENT_CHAR.test(prev)) {
      const m = /^'(?:\\(?:u\{[0-9a-fA-F]+\}|x[0-9a-fA-F]{2}|.)|[^\\\n'])'/u.exec(text.slice(i, i + 16));
      if (m) {
        out.push("'", ...[...m[0].slice(1, -1)].map(() => ' '), "'");
        i += m[0].length;
        continue;
      }
    }
    out.push(c);
    i++;
  }
  const code = out.join('');
  const comments = new Map<number, LineComment>();
  let line = 1;
  let at = 0;
  for (const { from, to } of found) {
    for (; at < from; at++) if (text[at] === '\n') line++;
    const start = code.lastIndexOf('\n', from - 1) + 1;
    comments.set(line, { line, text: text.slice(from + 2, to).replace(/\r$/, ''), whole: code.slice(start, from).trim() === '' });
  }
  return { code, comments };
}

/** A declaration of a Lean file, as the lexer sees it. */
export interface LeanDecl {
  kind: string;
  /** As written after the keyword. */
  name: string;
  /** With the enclosing namespaces (`_root_.` removed). */
  fullName: string;
  line: number;
  /** The signature as written, from after the name to `:=` (or `where`, `|`), whitespace collapsed. */
  signature: string;
  /** The whole-line `--` comments right above it (nearest last). */
  above: LineComment[];
}

/** A citation comment: `-- req:`, `-- req-none:`, `-- check:`, `-- without:` or `-- proves:`. */
export interface LeanCite {
  kind: 'req' | 'req-none' | 'check' | 'without' | 'proves';
  ids: string[];
  note: string;
  line: number;
  /** Malformed: no IDs. */
  bad: boolean;
}

export interface LeanFile {
  /** Unit-relative path. */
  rel: string;
  abs: string;
  part: 'model' | 'check' | 'proofs';
  /** The Lean module name (<Root>.<Stem>, <Root>.check.<Stem>, <Root>.proofs.<Stem>). */
  module: string;
  raw: string;
  code: string;
  comments: Map<number, LineComment>;
  imports: { name: string; line: number }[];
  decls: LeanDecl[];
  cites: LeanCite[];
}

const ID_SRC = '[A-Z][A-Z0-9]*(?:-[A-Z0-9]+)+';
const ID_LIST_RE = new RegExp(`^(${ID_SRC}(?:\\s*,\\s*${ID_SRC})*)(.*)$`);

function parseIds(s: string): { ids: string[]; rest: string } {
  const m = ID_LIST_RE.exec(s.trim());
  if (!m) return { ids: [], rest: s.trim() };
  return { ids: (m[1] ?? '').split(/\s*,\s*/), rest: (m[2] ?? '').trim() };
}

const DECL_RE = /^\s*(?:@\[[^\]]*\]\s*)*(?:(?:private|protected|noncomputable|nonrec|partial|unsafe|public|meta)\s+)*(def|abbrev|theorem|lemma|instance|structure|inductive|class|axiom|opaque|example)\b\s*([^\s:(\[{]*)/;
const CITE_RE = /^\s*(req-none|req|check|without|proves):(.*)$/;

/** Read one Lean file of a unit (or of a dependency's model). */
export function readLeanFile(abs: string, rel: string, root: string): LeanFile {
  const raw = fs.readFileSync(abs, 'utf8');
  const { code, comments } = scanLean(raw);
  const lines = code.split('\n');
  const part = rel.startsWith('check/') ? 'check' : rel.startsWith('proofs/') ? 'proofs' : 'model';
  const stem = path.basename(rel, '.lean');
  const module = part === 'model' ? `${root}.${stem}` : `${root}.${part}.${stem}`;
  const f: LeanFile = { rel, abs, part, module, raw, code, comments, imports: [], decls: [], cites: [] };
  const ns: { kind: 'namespace' | 'section'; name: string }[] = [];
  lines.forEach((l, i) => {
    const line = i + 1;
    const imp = /^\s*(?:(?:public|private)\s+)?(?:meta\s+)?import\s+(?:all\s+)?(\S+)/.exec(l);
    if (imp) f.imports.push({ name: imp[1] ?? '', line });
    const nsm = /^\s*namespace\s+(\S+)/.exec(l);
    if (nsm) ns.push({ kind: 'namespace', name: nsm[1] ?? '' });
    const sec = /^\s*(?:noncomputable\s+)?section\b\s*(\S*)/.exec(l);
    if (sec) ns.push({ kind: 'section', name: sec[1] ?? '' });
    if (/^\s*end\b/.test(l)) ns.pop();
    const d = DECL_RE.exec(l);
    if (d) {
      const kind = d[1] ?? '';
      const name = d[2] ?? '';
      const prefix = ns.filter((x) => x.kind === 'namespace').map((x) => x.name);
      const fullName = name.startsWith('_root_.') ? name.slice(7) : [...prefix, name].filter((x) => x !== '').join('.');
      // The signature: from after the name up to `:=`, `where` or a `|` alternative, across lines.
      const restOfFile = [l.slice((d.index ?? 0) + d[0].length), ...lines.slice(i + 1, i + 40)].join('\n');
      const stop = restOfFile.search(/:=|\bwhere\b|^\s*\|/m);
      const signature = (stop < 0 ? restOfFile : restOfFile.slice(0, stop)).replace(/\s+/g, ' ').trim();
      const above: LineComment[] = [];
      for (let j = line - 1; j >= 1; j--) {
        const c = comments.get(j);
        if (c === undefined || !c.whole) break;
        above.unshift(c);
      }
      f.decls.push({ kind, name, fullName, line, signature, above });
    }
    const c = comments.get(line);
    if (c?.whole) {
      const m = CITE_RE.exec(c.text);
      if (m) {
        const { ids, rest } = parseIds(m[2] ?? '');
        f.cites.push({ kind: m[1] as LeanCite['kind'], ids, note: rest.replace(/^[—-]\s*/, ''), line, bad: ids.length === 0 }); // narrow: CITE_RE's alternatives are the kinds
      }
    }
  });
  return f;
}

/** A statement of check/: a `def`/`abbrev` with a `-- check:` line in the comment block right above. */
export interface Statement {
  file: LeanFile;
  decl: LeanDecl;
  ids: string[];
  /** The restrictions whose broader failure it states (`-- without:`). */
  without: string[];
  checkLine: number;
  /** The statement's source text: its declaration up to the next declaration or blank line. */
  source: string;
}

/** A theorem of proofs/ with a `-- proves:` line in the comment block right above. */
export interface ProvedTheorem {
  file: LeanFile;
  decl: LeanDecl;
  ids: string[];
  provesLine: number;
}

export interface LeanUnitInfo {
  id: string;
  root: string;
  dir: string;
  model: LeanFile[];
  checks: LeanFile[];
  proofs: LeanFile[];
  /** Unit-relative paths that are not Lean files of the layout. */
  other: string[];
  /** The model files of the units it depends on (transitively), with their unit. */
  depModel: { unit: string; file: LeanFile }[];
  statements: Statement[];
  theorems: ProvedTheorem[];
}

const citeOf = (d: LeanDecl, kind: LeanCite['kind']): { ids: string[]; line: number } | null => {
  for (const c of d.above) {
    const m = CITE_RE.exec(c.text);
    if (m && m[1] === kind) return { ids: parseIds(m[2] ?? '').ids, line: c.line };
  }
  return null;
};

/** The source text of a declaration: from its comment block to the line before the next declaration or blank line. */
function sourceOf(f: LeanFile, d: LeanDecl): string {
  const raw = f.raw.split(/\r?\n/);
  const code = f.code.split('\n');
  const from = d.above.length > 0 ? (d.above[0]?.line ?? d.line) : d.line;
  let to = d.line;
  for (let j = d.line; j < raw.length; j++) {
    const l = code[j] ?? '';
    if ((raw[j] ?? '').trim() === '' || DECL_RE.test(l) || /^\s*(end|namespace|section|open|variable)\b/.test(l)) break;
    to = j + 1;
  }
  return raw.slice(from - 1, to).join('\n').trimEnd();
}

/** Read a lean unit's files, its statements and proved theorems, and the models of the units it depends on. */
export function readLeanUnit(spec: Spec, id: string): LeanUnitInfo {
  const dir = unitDirOf(spec.root, id);
  const root = moduleRoot(id);
  const info: LeanUnitInfo = { id, root, dir, model: [], checks: [], proofs: [], other: [], depModel: [], statements: [], theorems: [] };
  const files = fs.existsSync(dir) ? [...unitFiles(spec.root, id)].sort((a, b) => cmp(a[0], b[0])) : [];
  for (const [rel, abs] of files) {
    if (/^[^/]+\.lean$/.test(rel)) info.model.push(readLeanFile(abs, rel, root));
    else if (/^check\/[^/]+\.lean$/.test(rel)) info.checks.push(readLeanFile(abs, rel, root));
    else if (/^proofs\/[^/]+\.lean$/.test(rel)) info.proofs.push(readLeanFile(abs, rel, root));
    else info.other.push(rel);
  }
  const seen = new Set<string>([id]);
  const walk = (u: string): void => {
    for (const d of spec.nodes.get(u)?.depends ?? []) {
      if (seen.has(d)) continue;
      seen.add(d);
      if (fs.existsSync(unitDirOf(spec.root, d))) {
        for (const [rel, abs] of [...unitFiles(spec.root, d)].sort((a, b) => cmp(a[0], b[0]))) {
          if (/^[^/]+\.lean$/.test(rel)) info.depModel.push({ unit: d, file: readLeanFile(abs, rel, moduleRoot(d)) });
        }
      }
      walk(d);
    }
  };
  walk(id);
  for (const f of info.checks) {
    for (const d of f.decls) {
      const c = citeOf(d, 'check');
      if (c === null) continue;
      info.statements.push({ file: f, decl: d, ids: c.ids, without: citeOf(d, 'without')?.ids ?? [], checkLine: c.line, source: sourceOf(f, d) });
    }
  }
  for (const f of info.proofs) {
    for (const d of f.decls) {
      const c = citeOf(d, 'proves');
      if (c !== null) info.theorems.push({ file: f, decl: d, ids: c.ids, provesLine: c.line });
    }
  }
  return info;
}

/** The statement a theorem's signature names (`: <Name>`), by full name or a dotted suffix of it; null when it names none. */
export function statementNamed(info: LeanUnitInfo, signature: string): Statement | null {
  const m = /^:\s*([^\s]+)$/.exec(signature);
  if (!m) return null;
  const name = (m[1] ?? '').replace(/^_root_\./, '');
  return info.statements.find((s) => s.decl.fullName === name) ?? info.statements.find((s) => s.decl.fullName.endsWith(`.${name}`)) ?? null;
}

// ---------------------------------------------------------------------------
// The LEAN-n checks

/** The requirement IDs of the lean constraint this target mechanises, and how. */
export const MECHANISED_LEAN: Record<string, string> = {
  'LEAN-1': 'unit layout and file names',
  'LEAN-2': 'imports of the model and of check/, and citation comments in the model',
  'LEAN-3': 'import targets',
  'LEAN-4': 'scan for axiom, sorry, admit, opaque, partial, unsafe, implemented_by, extern, native_decide, prelude and set_option',
  'LEAN-5': 'scan of the raw text for #eval, run_cmd, macro, syntax, elab, initialize and the like',
  'LEAN-6': 'scan for notation, infix, prefix, postfix and instance priorities or attributes',
  'LEAN-7': '-- check:, -- without: and -- proves: placement and form',
  'LEAN-8': '-- req:, -- req-none:, -- check: and checked-only',
  'LEAN-9': 'restrictions against the standing decision records, and -- without:',
};

/** Words LEAN-4 refuses in the code (comments and strings blanked). */
export const FORBIDDEN_WORDS = ['axiom', 'sorry', 'admit', 'opaque', 'partial', 'prelude'];
/**
 * Words LEAN-5 refuses anywhere in a file's raw text, comments and strings included: each marks
 * code Lean runs while it elaborates the file (or compiled code a proof would run), which could
 * change the files the check reads. A unit with one is not run at all.
 */
export const EXECUTION_WORDS = ['#eval', '#exec', 'run_cmd', 'run_elab', 'run_meta', 'run_tac', 'macro', 'macro_rules', 'syntax', 'elab', 'elab_rules', 'declare_syntax_cat', 'initialize', 'builtin_initialize', 'native_decide', 'implemented_by', 'extern', 'unsafe'];
/** Words LEAN-6 refuses in the code: they change what text means, so a statement could read as one thing and state another. */
export const MEANING_WORDS = ['notation', 'infix', 'infixl', 'infixr', 'prefix', 'postfix', 'binder_predicate'];
/** The options `set_option` may set (LEAN-4); others could weaken checking. */
export const ALLOWED_OPTIONS = /^(maxHeartbeats|maxRecDepth|synthInstance\.maxHeartbeats|synthInstance\.maxSize|autoImplicit|relaxedAutoImplicit|linter\.[A-Za-z0-9_.]+|pp\.[A-Za-z0-9_.]+)$/;
/** The libraries of the toolchain a unit may import (LEAN-3). */
export const ALLOWED_LIBRARIES = ['Init', 'Std'];

const wordRe = (w: string): RegExp => new RegExp(`(?<![\\p{L}\\p{N}_'!?])${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{N}_'!?])`, 'gu');

/** Where each word occurs in `text`, by line. */
function occurrences(text: string, words: readonly string[]): { word: string; line: number }[] {
  const out: { word: string; line: number }[] = [];
  text.split('\n').forEach((l, i) => {
    for (const w of words) if (wordRe(w).test(l)) out.push({ word: w, line: i + 1 });
  });
  return out;
}

/** The roots of the modules a file of the unit may import, besides the libraries: the unit's and its direct dependencies'. */
function importAllowed(info: LeanUnitInfo, f: LeanFile, name: string, directRoots: Map<string, string>): { ok: true } | { ok: false; req: string; why: string } {
  const top = name.split('.')[0] ?? '';
  if (ALLOWED_LIBRARIES.includes(top)) return { ok: true };
  const own = new Map([...info.model, ...info.checks, ...info.proofs].map((x) => [x.module, x]));
  const target = own.get(name);
  if (target !== undefined) {
    if (f.part === 'model' && target.part !== 'model') return { ok: false, req: 'LEAN-2', why: `import ${name}, a module of ${target.part}/: the model imports nothing of its statements or proofs` };
    if (f.part === 'check' && target.part === 'proofs') return { ok: false, req: 'LEAN-2', why: `import ${name}, a module of proofs/: a statement does not depend on its proofs` };
    return { ok: true };
  }
  const dep = info.depModel.find((d) => d.file.module === name);
  if (dep !== undefined) {
    if (directRoots.has(moduleRoot(dep.unit))) return { ok: true };
    return { ok: false, req: 'LEAN-3', why: `import ${name}, a model module of ${dep.unit}, which is not in depends` };
  }
  return { ok: false, req: 'LEAN-3', why: `import ${name}: not ${ALLOWED_LIBRARIES.join(' or ')} (the toolchain's libraries), a module of this unit, or a model module of a unit in depends` };
}

/** LEAN-5 over the raw text of every file of the unit: the words, and imports of anything else (read in the raw text too). */
export function executionFindings(info: LeanUnitInfo, spec: Spec): { file: string; line: number; message: string }[] {
  const node = spec.nodes.get(info.id);
  const roots = new Set([info.root, ...(node?.depends ?? []).map(moduleRoot), ...ALLOWED_LIBRARIES]);
  const out: { file: string; line: number; message: string }[] = [];
  for (const f of [...info.model, ...info.checks, ...info.proofs]) {
    for (const o of occurrences(f.raw, EXECUTION_WORDS)) out.push({ file: `gen/${info.id}/${f.rel}`, line: o.line, message: `'${o.word}' (read in the raw text, comments included): it marks code Lean would run while elaborating; the unit is not run while it has one` });
    f.raw.split('\n').forEach((l, i) => {
      for (const m of l.matchAll(/(?<![\p{L}\p{N}_'!?])import\s+(?:all\s+)?([^\s]+)/gu)) {
        const top = (m[1] ?? '').split('.')[0] ?? '';
        if (!roots.has(top)) out.push({ file: `gen/${info.id}/${f.rel}`, line: i + 1, message: `'import ${m[1] ?? ''}' (read in the raw text, comments included): a unit imports only ${ALLOWED_LIBRARIES.join(', ')}, its own modules and its dependencies' models; the unit is not run while it has one` });
      }
    });
  }
  return out;
}

/** The findings of the LEAN-n checks for one unit, by requirement ID, and the warnings. */
export function leanFindings(spec: Spec, id: string, info: LeanUnitInfo = readLeanUnit(spec, id)): { findings: Map<string, Finding[]>; warnings: Finding[] } {
  const node = spec.nodes.get(id);
  const findings = new Map<string, Finding[]>();
  const warnings: Finding[] = [];
  const g = (rel: string): string => `gen/${id}/${rel}`;
  const add = (req: string, file: string, line: number, message: string): void => {
    findings.set(req, [...(findings.get(req) ?? []), { file, line, message }]);
  };
  const all = [...info.model, ...info.checks, ...info.proofs];

  // LEAN-1: layout and file names.
  if (info.model.length === 0) add('LEAN-1', g(''), 0, 'no model: a lean unit has its model as *.lean at the top level of gen/<id>/');
  for (const rel of info.other) add('LEAN-1', g(rel), 0, 'a lean unit holds only *.lean at its top level, check/*.lean (statements) and proofs/*.lean (proofs)');
  for (const f of all) {
    const stem = path.basename(f.rel, '.lean');
    if (!/^[A-Za-z][A-Za-z0-9_]*$/.test(stem)) add('LEAN-1', g(f.rel), 0, `file name ${stem}.lean: a module name is a Lean identifier (letters, digits, _; starting with a letter)`);
  }

  // LEAN-2 and LEAN-3: imports.
  const directRoots = new Map((node?.depends ?? []).map((d) => [moduleRoot(d), d]));
  for (const f of all) {
    for (const imp of f.imports) {
      const r = importAllowed(info, f, imp.name, directRoots);
      if (!r.ok) add(r.req, g(f.rel), imp.line, r.why);
    }
  }
  for (const f of info.model) {
    for (const c of f.cites) if (c.kind === 'check' || c.kind === 'without' || c.kind === 'proves') add('LEAN-2', g(f.rel), c.line, `-- ${c.kind}: in the model: statements are written in check/ and proved in proofs/, not by the model`);
  }

  // LEAN-4: what weakens checking or leaves a proof out.
  const execution = executionFindings(info, spec);
  const executionAt = new Set(execution.map((e) => `${e.file}:${e.line}`));
  for (const f of all) {
    for (const o of occurrences(f.code, FORBIDDEN_WORDS)) {
      const why = o.word === 'axiom' ? 'an axiom is assumed, not proved' : o.word === 'sorry' || o.word === 'admit' ? 'a proof left out' : o.word === 'opaque' ? 'an opaque constant has no definition, so what is stated of it says nothing checkable' : o.word === 'partial' ? 'a partial definition is opaque to proofs' : 'prelude drops the core library, so names such as Nat could mean anything';
      add('LEAN-4', g(f.rel), o.line, `uses ${o.word}: ${why}`);
    }
    f.code.split('\n').forEach((l, i) => {
      for (const m of l.matchAll(/(?<![\p{L}\p{N}_'!?])set_option\s+([^\s]+)/gu)) {
        if (!ALLOWED_OPTIONS.test(m[1] ?? '')) add('LEAN-4', g(f.rel), i + 1, `set_option ${m[1] ?? ''}: only time and recursion limits, auto-implicit, linter and pp options may be set (others could weaken checking)`);
      }
      if (/(?<![\p{L}\p{N}_'!?])decide\s*\+\s*native\b|native\s*:=\s*true/u.test(l)) add('LEAN-4', g(f.rel), i + 1, 'native evaluation: the compiler, not the kernel, would decide it');
    });
  }

  // LEAN-5: code Lean would run.
  for (const e of execution) add('LEAN-5', e.file, e.line, e.message);

  // LEAN-6: what changes the meaning of text.
  for (const f of all) {
    for (const o of occurrences(f.code, MEANING_WORDS)) if (!executionAt.has(`${g(f.rel)}:${o.line}`)) add('LEAN-6', g(f.rel), o.line, `declares ${o.word}: new notation could make a statement read as one thing and state another`);
    f.code.split('\n').forEach((l, i) => {
      if (/\binstance\s*\(\s*priority\s*:=/.test(l)) add('LEAN-6', g(f.rel), i + 1, 'an instance priority: it could change which instance a statement elaborates with');
      if (/\battribute\s*\[[^\]]*(\binstance\b|-\s*[\p{L}_])/u.test(l) || /@\[[^\]]*\b(default_instance|instance)\b/.test(l)) add('LEAN-6', g(f.rel), i + 1, 'an instance attribute added or erased: it could change which instance a statement elaborates with');
      if (/\b(local|scoped)\s+instance\b/.test(l)) add('LEAN-6', g(f.rel), i + 1, 'a local or scoped instance: it could change which instance a statement elaborates with');
    });
  }

  // LEAN-7: statements and proofs, as written.
  const restrictions = new Set(node !== undefined ? restrictionsOf(node) : []);
  for (const f of all) {
    for (const c of f.cites) {
      if (c.bad) add(c.kind === 'req' || c.kind === 'req-none' ? 'LEAN-8' : 'LEAN-7', g(f.rel), c.line, `malformed -- ${c.kind}: comment (expected requirement IDs)`);
    }
  }
  const attached = new Set<string>();
  for (const s of info.statements) {
    attached.add(`${s.file.rel}:${s.checkLine}`);
    const w = citeOf(s.decl, 'without');
    if (w !== null) attached.add(`${s.file.rel}:${w.line}`);
    if (s.decl.kind !== 'def' && s.decl.kind !== 'abbrev') add('LEAN-7', g(s.file.rel), s.decl.line, `-- check: stands above a ${s.decl.kind}: a statement is a definition, def <Name> : Prop := ...`);
    else if (s.decl.signature !== ': Prop') add('LEAN-7', g(s.file.rel), s.decl.line, `${s.decl.name} is not written as a closed proposition: def ${s.decl.name} : Prop := ... (its signature is '${s.decl.signature}')`);
  }
  for (const t of info.theorems) {
    attached.add(`${t.file.rel}:${t.provesLine}`);
    if (t.decl.kind !== 'theorem') {
      add('LEAN-7', g(t.file.rel), t.decl.line, `-- proves: stands above a ${t.decl.kind}: a proof is a theorem, theorem <name> : <Statement> := ...`);
      continue;
    }
    const s = statementNamed(info, t.decl.signature);
    if (s === null) {
      add('LEAN-7', g(t.file.rel), t.decl.line, `theorem ${t.decl.name} has -- proves: but its type '${t.decl.signature.replace(/^:\s*/, '')}' is not a statement of check/: it must be exactly a statement's name`);
      continue;
    }
    const a = [...new Set(t.ids)].sort(cmp).join(', ');
    const b = [...new Set(s.ids)].sort(cmp).join(', ');
    if (a !== b) add('LEAN-7', g(t.file.rel), t.provesLine, `-- proves: ${a}, but the statement ${s.decl.fullName} it proves says -- check: ${b}`);
  }
  for (const f of all) {
    for (const c of f.cites) {
      if (attached.has(`${f.rel}:${c.line}`) || c.bad) continue;
      if (c.kind === 'check' || c.kind === 'without') {
        if (f.part === 'check') add('LEAN-7', g(f.rel), c.line, `-- ${c.kind}: is not in the comment block right above a statement (def <Name> : Prop :=)${c.kind === 'without' ? ', beside its -- check: line' : ''}`);
        else if (f.part === 'proofs') add('LEAN-7', g(f.rel), c.line, `-- ${c.kind}: in proofs/: statements are in check/`);
      }
      if (c.kind === 'proves') {
        if (f.part === 'proofs') add('LEAN-7', g(f.rel), c.line, '-- proves: is not in the comment block right above a theorem');
        else if (f.part === 'check') add('LEAN-7', g(f.rel), c.line, '-- proves: in check/: proofs are in proofs/');
      }
    }
  }

  // LEAN-8: traceability.
  const cited = new Set<string>();
  for (const f of all) {
    for (const c of f.cites) {
      for (const x of c.ids) if (!spec.requirements.has(x)) add(c.kind === 'without' ? 'LEAN-9' : c.kind === 'req' || c.kind === 'req-none' || c.kind === 'check' ? 'LEAN-8' : 'LEAN-7', g(f.rel), c.line, `-- ${c.kind}: cites ${x}, which does not exist in the spec`);
      if ((c.kind === 'req' || c.kind === 'req-none') && f.part !== 'model') add('LEAN-8', g(f.rel), c.line, `-- ${c.kind}: in ${f.part}/: the model cites the rules; a statement cites what it states with -- check:`);
      if ((c.kind === 'req' || c.kind === 'req-none') && f.part === 'model') for (const x of c.ids) cited.add(x);
    }
  }
  const checkedOnly = new Set(node !== undefined ? checkedOnlyOf(node) : []);
  const stated = new Set(info.statements.flatMap((s) => s.ids));
  for (const r of node?.requirements ?? []) {
    if (checkedOnly.has(r.id)) {
      if (cited.has(r.id)) add('LEAN-8', r.file, r.line, `${r.id} is checked-only, yet the model cites it: a guarantee the statements state is not built into the model`);
      if (!stated.has(r.id)) add('LEAN-8', r.file, r.line, `${r.id} is checked-only, and no statement cites it (-- check: ${r.id} above a statement of check/)`);
    } else if (!cited.has(r.id)) add('LEAN-8', r.file, r.line, `no -- req: ${r.id} in the model (gen/${id}/*.lean) and no -- req-none:, and it is not declared checked-only in the node`);
  }

  // LEAN-9: restrictions are signed off; -- without: names restrictions.
  for (const s of info.statements) {
    for (const x of s.without) if (!restrictions.has(x) && spec.requirements.has(x)) add('LEAN-9', g(s.file.rel), citeOf(s.decl, 'without')?.line ?? s.checkLine, `-- without: ${x}, which is not in the node's restrictions`);
  }
  const reqOf = new Map((node?.requirements ?? []).map((r) => [r.id, r]));
  for (const x of restrictions) {
    const r = reqOf.get(x);
    if (signOff(spec, x).state === 'none') add('LEAN-9', r?.file ?? `spec/nodes/${id}.md`, r?.line ?? 1, `restriction ${x} is in no standing decision record's affects: a restriction is signed off by a decision record (spec/decisions/), status needs-owner until the owner rules`);
  }
  if (node !== undefined) warnings.push(...restrictionFindings(spec, node, info));
  return { findings, warnings };
}

/** The warnings of a unit's restrictions: each not signed off by the owner (awaiting), and each with no broader failure recorded. */
function restrictionFindings(spec: Spec, node: BehaviourNode, info: LeanUnitInfo): Finding[] {
  const out: Finding[] = [];
  const reqOf = new Map(node.requirements.map((r) => [r.id, r]));
  for (const x of restrictionsOf(node)) {
    const r = reqOf.get(x);
    const at = { file: r?.file ?? `spec/nodes/${node.id}.md`, line: r?.line ?? 1 };
    if (signOff(spec, x).state === 'awaiting') out.push({ ...at, message: `restriction ${x}: ${signOffText(spec, x)}` });
    if (!info.statements.some((s) => s.without.includes(x))) out.push({ ...at, message: `no broader failure recorded for ${x}: the restriction is not shown to be needed` });
  }
  return out;
}

/** What `lock` warns of a lean unit's restrictions: not signed off (awaiting, or no record), and no broader failure recorded. */
export function restrictionWarnings(spec: Spec, node: BehaviourNode): string[] {
  if (!isLean(node) || restrictionsOf(node).length === 0) return [];
  const info = readLeanUnit(spec, node.id);
  const out: string[] = [];
  for (const x of restrictionsOf(node)) if (signOff(spec, x).state === 'none') out.push(`restriction ${x}: ${signOffText(spec, x)}`);
  return [...out, ...restrictionFindings(spec, node, info).map((f) => f.message)];
}

// ---------------------------------------------------------------------------
// Traceability (analyze)

/** The check name of a statement: its full name. */
export const checkName = (s: Statement): string => s.decl.fullName;

/** FileAnalysis records for a lean unit: the model's -- req: comments, one check citation per statement, the proofs' -- proves: (as code citing the IDs). */
export function analyzeLeanUnit(spec: Spec, id: string): FileAnalysis[] {
  if (!fs.existsSync(unitDirOf(spec.root, id))) return [];
  const info = readLeanUnit(spec, id);
  const out: FileAnalysis[] = [];
  for (const f of [...info.model, ...info.checks, ...info.proofs]) {
    const inCheck = f.part === 'check';
    const fa: FileAnalysis = { abs: f.abs, rel: `gen/${id}/${f.rel}`, inCheck, isTest: inCheck, imports: [], findings: [], citations: [], warnings: [] };
    if (f.part === 'model') {
      for (const c of f.cites) if ((c.kind === 'req' || c.kind === 'req-none') && !c.bad) fa.citations.push({ kind: c.kind, ids: c.ids, line: c.line, name: '', note: c.note });
    } else if (f.part === 'proofs') {
      for (const t of info.theorems.filter((x) => x.file === f)) fa.citations.push({ kind: 'req', ids: t.ids, line: t.provesLine, name: t.decl.fullName, note: `proves (theorem ${t.decl.fullName})` });
    } else {
      for (const s of info.statements.filter((x) => x.file === f)) {
        const c: Citation = { kind: 'test', ids: s.ids, line: s.decl.line, name: checkName(s), note: s.without.length > 0 ? `without ${s.without.join(', ')}` : '' };
        fa.citations.push(c);
      }
    }
    out.push(fa);
  }
  return out.sort((a, b) => cmp(a.rel, b.rel));
}
