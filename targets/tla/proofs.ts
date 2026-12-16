// Proofs of a tla unit, checked with the TLA+ proof system (TLAPS, executable `tlapm`).
//
// Layout: gen/<id>/proofs/<Module>.tla are proof modules. They are on the implementation side of
// the unit for the core (everything outside check/ is), beside the model: when a proved guarantee
// changes, red-first captures the failing checks and the model and proofs are patched, as code is.
// The model never depends on them. A proof module EXTENDS the unit's model, its property modules,
// its other proof modules, the models of the units it depends on, and the standard and
// proof-library modules tlapm ships (no INSTANCE: TLA-9).
//
// Citation: a comment line `\* proves: <ID>, <ID>` directly above `THEOREM <Name> ==` (or LEMMA,
// PROPOSITION, COROLLARY). Each such theorem is one check, `proof <Module>: <Theorem>`, whose
// statement is exactly `S => []P` (or `S => P`) for a SPECIFICATION and a property a cfg checks
// (TLA-9); the core sees the check at the definition of P in check/. A theorem without the
// citation is a lemma.
//
// A check passes only if tlapm proved every obligation of its theorem, the theorem has no missing
// or omitted step, and no other theorem of the unit's proof modules is unproved or incomplete
// (which lemmas a theorem uses is not tracked, so a failing lemma fails every proof check of the
// unit, and the message names it). tlapm does not prove the theorems of the modules a module
// EXTENDS, so every proof module is run on its own.

import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import type { BatchJob, BatchResult, BehaviourNode, CommandContext, RunResult, Spec } from '../../workflow/tools/target-api.ts';
import { cmp, firstLine, relTo, runSupervisedBatch, unitDirOf } from './host.ts';
import { STANDARD_MODULES, checkedOnlyOf, lineComments, readTlaUnit, stripTla, tlaConfigOf, type TlaCheck, type TlaModule, type TlaUnitInfo } from './tla.ts';

/** A node's `proved:` (read by tlaReadNodeKeys on every node). */
export const provedOf = (n: BehaviourNode): string[] => (n.keys.get('proved') as string[] | undefined) ?? []; // narrow: tlaReadNodeKeys sets a string[]

/** The modules of tlapm's standard library a proof module may also EXTEND or INSTANCE (besides STANDARD_MODULES). */
export const PROOF_LIBRARY_MODULES = [
  'BagsTheorems', 'FiniteSetTheorems', 'Folds', 'FunctionTheorems', 'Functions', 'NaturalsInduction', 'SequenceTheorems', 'TLAPS', 'WellFoundedInduction',
];

/** The keywords that start a theorem. */
const THEOREM_KEYWORDS = ['THEOREM', 'LEMMA', 'PROPOSITION', 'COROLLARY'];

// ---------------------------------------------------------------------------
// The prover: which archive a project accepts, where it is installed, how it is resolved

/**
 * The tool's DEFAULT tlapm archive, used when spec/config.json names none (tla.tlapmSha256,
 * tla.tlapmUrl or tla.tlapm). `1.6.0-pre` is a rolling pre-release upstream: the file at this
 * address is replaced without notice, so this hash goes stale whenever upstream republishes, and
 * fetch-tools then refuses the download and names the ways out. It was measured on 2026-12-16
 * (the archive's tlapm --version printed e82eb09); nothing reports that as the installed version:
 * reports and records show what the installed tlapm prints. A project that wants its checks
 * reproducible later keeps its own copy of an archive and names it (tla.tlapmUrl, tla.tlapmSha256).
 */
export const TLAPM_DEFAULT = {
  release: '1.6.0-pre',
  platform: 'linux-x64',
  url: 'https://github.com/tlaplus/tlapm/releases/download/1.6.0-pre/tlapm-1.6.0-pre-x86_64-linux-gnu.tar.gz',
  sha256: 'c7ca191197ca50a27e7302e5cf0c4afa4dc087388ef9548cc6d8abb4e5447477',
  /** The top directory of the archive (of any archive tla.tlapmUrl names, too). */
  top: 'tlapm',
};

/** The file in the installed directory recording the sha256 of the archive it was unpacked from. */
export const TLAPM_MARKER = '.archive-sha256';

/** How the project names its prover in spec/config.json "tla" (tlapm absolute; null when not set). */
export interface ProverSettings {
  tlapm: string | null;
  tlapmUrl: string | null;
  tlapmSha256: string | null;
}

/** Which of the ways to name the prover is in use: tla.tlapm; tla.tlapmUrl with tla.tlapmSha256; tla.tlapmSha256 alone; the tool's default. */
export type ProverSource = 'tlapm' | 'url' | 'sha256' | 'default';

/** The archive fetch-tools downloads and accepts: its address, its sha256, and who named them. */
export function proverArchive(s: ProverSettings): { url: string; sha256: string; source: 'url' | 'sha256' | 'default' } {
  if (s.tlapmUrl !== null && s.tlapmSha256 !== null) return { url: s.tlapmUrl, sha256: s.tlapmSha256, source: 'url' };
  if (s.tlapmSha256 !== null) return { url: TLAPM_DEFAULT.url, sha256: s.tlapmSha256, source: 'sha256' };
  return { url: TLAPM_DEFAULT.url, sha256: TLAPM_DEFAULT.sha256, source: 'default' };
}

/** In words, for doctor, fetch-tools and the error messages. */
export function proverSourceText(source: ProverSource): string {
  switch (source) {
    case 'tlapm':
      return 'tla.tlapm in spec/config.json';
    case 'url':
      return 'tla.tlapmUrl and tla.tlapmSha256 in spec/config.json';
    case 'sha256':
      return `tla.tlapmSha256 in spec/config.json, at the default ${TLAPM_DEFAULT.release} address`;
    default:
      return `the tool's default for the ${TLAPM_DEFAULT.release} address, which goes stale whenever upstream republishes`;
  }
}

/** The installed build of the archive with this sha256: <root>/.tools/tlapm-<its first 12 hex digits>/ (one directory per accepted archive). */
export const tlapmDir = (root: string, sha: string): string => path.join(root, '.tools', `tlapm-${sha.slice(0, 12)}`);
export const tlapmExe = (root: string, sha: string): string => path.join(tlapmDir(root, sha), 'bin', 'tlapm');
/** Directory names under .tools/ that hold an installed build (and the name builds had before they were keyed by hash). */
const BUILD_DIR = /^tlapm-(?:[0-9a-f]{12}|1\.6\.0-pre)$/;

/** The builds under <root>/.tools/ other than the one of `sha` (fetch-tools removes them when it installs that one). */
export function otherBuilds(root: string, sha: string): string[] {
  const tools = path.join(root, '.tools');
  if (!fs.existsSync(tools)) return [];
  const own = path.basename(tlapmDir(root, sha));
  return fs.readdirSync(tools).filter((n) => BUILD_DIR.test(n) && n !== own).sort().map((n) => path.join(tools, n));
}

const versions = new Map<string, string | null>();

/** What `tlapm --version` prints (cached per executable and mtime), or null when it cannot be run. */
export function tlapmVersion(exe: string): string | null {
  let key = exe;
  try {
    key = `${exe}\0${fs.statSync(exe).mtimeMs}`;
  } catch {
    // not a path: a command name, resolved through PATH
  }
  const hit = versions.get(key);
  if (hit !== undefined) return hit;
  const r = spawnSync(exe, ['--version'], { encoding: 'utf8', timeout: 60 * 1000 });
  const v = r.error || r.status !== 0 ? null : (r.stdout ?? '').trim().split('\n')[0]?.trim() || 'unknown';
  versions.set(key, v);
  return v;
}

/** The prover settings of a loaded config. */
export const proverSettings = (c: { tlapm: string | null; tlapmUrl: string | null; tlapmSha256: string | null }): ProverSettings => ({ tlapm: c.tlapm, tlapmUrl: c.tlapmUrl, tlapmSha256: c.tlapmSha256 });

/** The tlapm a project's proofs run with, or why there is none (naming fetch-tools and the settings). */
export function resolveProver(root: string, settings: ProverSettings): { tlapm: string; version: string; source: ProverSource } | { error: string } {
  const shown = (p: string): string => (relTo(root, p).startsWith('..') ? p : relTo(root, p));
  if (settings.tlapm !== null) {
    const v = fs.existsSync(settings.tlapm) ? tlapmVersion(settings.tlapm) : null;
    if (v === null) return { error: `the proof system is not installed: tla.tlapm in spec/config.json names ${shown(settings.tlapm)}, which ${fs.existsSync(settings.tlapm) ? 'does not run (tlapm --version failed)' : 'does not exist'}` };
    return { tlapm: settings.tlapm, version: v, source: 'tlapm' };
  }
  if (settings.tlapmUrl !== null && settings.tlapmSha256 === null) return { error: 'the proof system is not installed: tla.tlapmUrl in spec/config.json needs tla.tlapmSha256, the sha256 of the archive at that address' };
  const { sha256: want, source } = proverArchive(settings);
  const dir = tlapmDir(root, want);
  const exe = tlapmExe(root, want);
  if (!fs.existsSync(exe)) {
    const others = otherBuilds(root, want).map((d) => `${shown(d)}/`);
    const stale = others.length > 0 ? ` (${others.join(', ')} ${others.length === 1 ? 'holds the build' : 'hold builds'} of another archive: the archive accepted has changed; it is now that of ${proverSourceText(source)})` : '';
    return { error: `the proof system is not installed: no ${shown(exe)}${stale}; run: specgraph --root <project> fetch-tools (it installs tlapm when a node has proved:, or with --prover), or set "tlapm" under "tla" in spec/config.json to a tlapm you installed` };
  }
  const marker = path.join(dir, TLAPM_MARKER);
  const recorded = fs.existsSync(marker) ? fs.readFileSync(marker, 'utf8').trim() : '';
  if (recorded !== want) return { error: `${shown(dir)} is not the build of the archive with sha256 ${want.slice(0, 12)}… (${proverSourceText(source)}): its ${TLAPM_MARKER} does not record that hash; run fetch-tools --prover again` };
  const v = tlapmVersion(exe);
  if (v === null) return { error: `${shown(exe)} does not run (tlapm --version failed); run fetch-tools --prover again` };
  return { tlapm: exe, version: v, source };
}

// ---------------------------------------------------------------------------
// The structure of a module: theorems, module-level assumptions, OMITTED, RECURSIVE

export interface TlaTheorem {
  keyword: string;
  /** `THEOREM <Name> ==`; null for an unnamed theorem. */
  name: string | null;
  /** The keyword's line, 1-based. */
  line: number;
  /** The last line of the theorem and its proof (before the next top-level unit). */
  end: number;
  /** The statement, comments removed and blanks collapsed. */
  statement: string;
  /** The identifiers of the statement. */
  names: Set<string>;
  /** Whether a proof follows the statement (PROOF, BY, OBVIOUS, OMITTED or a step). */
  hasProof: boolean;
  /** The `\* proves:` line directly above it. */
  proves: { ids: string[]; line: number } | null;
}

export interface TlaStructure {
  theorems: TlaTheorem[];
  /** Module-level ASSUME, ASSUMPTION and AXIOM, with their text. */
  assumes: { keyword: string; line: number; text: string }[];
  /** Lines of OMITTED. */
  omitted: number[];
  /** Lines of RECURSIVE. */
  recursive: number[];
  /** Every `\* proves:` comment line; `theorem` is the theorem it is directly above (null: none). */
  provesLines: { line: number; ids: string[]; raw: string; theorem: TlaTheorem | null; named: boolean }[];
  /**
   * Every name the module binds, with its lines: `Name ==`, `Name(...) ==` and `Name[...] ==`
   * anywhere (module level, LET, DEFINE, a theorem's name), and the names CONSTANT(S),
   * VARIABLE(S), PARAMETER(S) and RECURSIVE declare.
   */
  bound: Map<string, number[]>;
  /** The lines where top-level units start (definitions, declarations, theorems, the module's end). */
  unitStarts: number[];
  /** Lines of INSTANCE. */
  instances: number[];
}

/** The source text of the top-level unit (a definition, say) that starts at `line`: up to the next unit, blank lines at its end dropped. */
export function unitText(text: string, structure: TlaStructure, line: number): string {
  const lines = text.split(/\r?\n/);
  const end = (structure.unitStarts.find((u) => u > line) ?? lines.length + 1) - 1;
  const out = lines.slice(line - 1, end);
  while (out.length > 0 && (out[out.length - 1] ?? '').trim() === '') out.pop();
  return out.join('\n');
}

const ID_SRC = '[A-Z][A-Z0-9]*(?:-[A-Z0-9]+)+';
const ID_LIST_RE = new RegExp(`^(${ID_SRC}(?:\\s*,\\s*${ID_SRC})*)\\s*$`);

/** A line that starts a top-level unit other than a theorem or an ASSUME (which may be the ASSUME of an ASSUME ... PROVE). */
const UNIT_START_RE = /^(?:(?:ASSUMPTION|AXIOM|CONSTANTS?|VARIABLES?|PARAMETERS?|LOCAL|INSTANCE|RECURSIVE|USE|HIDE|EXTENDS)\b|-{4,}|={4,}|[A-Za-z_][A-Za-z0-9_]*\s*(?:\([^)]*\))?\s*==|[A-Za-z_][A-Za-z0-9_]*\s+\S+\s+[A-Za-z_][A-Za-z0-9_]*\s*==|[A-Za-z_][A-Za-z0-9_]*\s*\[[^\]]*\]\s*==)/;
const THEOREM_RE = new RegExp(`^(${THEOREM_KEYWORDS.join('|')})\\b`);

const cache = new WeakMap<TlaModule, TlaStructure>();

/** The structure of a module (read once per TlaModule). */
export function structureOf(m: TlaModule): TlaStructure {
  let s = cache.get(m);
  if (s === undefined) {
    s = readStructure(fs.readFileSync(m.abs, 'utf8'));
    cache.set(m, s);
  }
  return s;
}

/**
 * Read a module's theorems and module-level assumptions.
 *
 * Top-level units start in column 0. A theorem extends from its keyword to the line before the
 * next line that starts, in column 0, a definition, a declaration, another theorem, ASSUMPTION,
 * AXIOM, USE, HIDE or the module's end. An ASSUME is part of an ASSUME ... PROVE when it is inside
 * a theorem and a PROVE after it in that theorem closes it (they are paired like brackets); every
 * other ASSUME, and every ASSUMPTION and AXIOM, is module-level.
 */
export function readStructure(text: string): TlaStructure {
  const stripped = stripTla(text);
  // The code with comments removed but string literals as written (for statements).
  let code = '';
  let inStr = false;
  for (let i = 0; i < stripped.length; i++) {
    const ch = stripped[i] ?? '';
    if (ch === '"') {
      inStr = !inStr;
      code += ch;
    } else code += inStr && ch !== '\n' ? (text[i] ?? ch) : ch;
  }
  const lines = stripped.split('\n');
  const lineStart: number[] = [0];
  for (let i = 0; i < stripped.length; i++) if (stripped[i] === '\n') lineStart.push(i + 1);
  const lineOf = (off: number): number => {
    let lo = 0;
    let hi = lineStart.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if ((lineStart[mid] ?? 0) <= off) lo = mid;
      else hi = mid - 1;
    }
    return lo + 1;
  };
  // Tokens: identifiers (not `\in` and the like), step labels, `==`.
  const toks: { text: string; off: number; line: number }[] = [];
  for (const m of stripped.matchAll(/<\d+>|<\*>|<\+>|[A-Za-z_][A-Za-z0-9_]*|==/g)) {
    const before = m.index > 0 ? (stripped[m.index - 1] ?? '') : '';
    if (/^[A-Za-z_]/.test(m[0]) && (before === '\\' || /[0-9]/.test(before))) continue;
    toks.push({ text: m[0], off: m.index, line: lineOf(m.index) });
  }
  const theoremStarts: number[] = [];
  const unitStarts: number[] = [];
  lines.forEach((l, i) => {
    if (THEOREM_RE.test(l)) {
      theoremStarts.push(i + 1);
      unitStarts.push(i + 1);
    } else if (UNIT_START_RE.test(l)) unitStarts.push(i + 1);
  });
  const nextUnitAfter = (line: number): number => unitStarts.find((u) => u > line) ?? lines.length + 1;
  const out: TlaStructure = { theorems: [], assumes: [], omitted: [], recursive: [], provesLines: [], bound: new Map(), unitStarts, instances: [] };
  const bind = (name: string, line: number): void => {
    out.bound.set(name, [...(out.bound.get(name) ?? []), line]);
  };
  for (const m of stripped.matchAll(/([A-Za-z_][A-Za-z0-9_]*)\s*(?:\([^()]*\)|\[[^\]]*\])?\s*==(?!=)/g)) {
    const before = m.index > 0 ? (stripped[m.index - 1] ?? '') : '';
    if (before === '\\' || /[A-Za-z0-9_]/.test(before)) continue;
    bind(m[1] ?? '', lineOf(m.index));
  }
  lines.forEach((l, i) => {
    if (!/^(?:CONSTANTS?|VARIABLES?|PARAMETERS?|RECURSIVE)\b/.test(l)) return;
    const end = nextUnitAfter(i + 1) - 1;
    for (const t of toks) {
      if (t.line < i + 1 || t.line > end || !/^[A-Za-z_]/.test(t.text) || /^(?:CONSTANTS?|VARIABLES?|PARAMETERS?|RECURSIVE)$/.test(t.text) || t.text === '_') continue;
      bind(t.text, t.line);
    }
  });
  const collapse = (s: string): string => s.replace(/\s+/g, ' ').trim();
  const textBetween = (from: number, toLine: number): string => collapse(code.slice(from, toLine <= lines.length ? (lineStart[toLine - 1] ?? code.length) : code.length));
  // Theorems.
  for (const start of theoremStarts) {
    const end = nextUnitAfter(start) - 1;
    const inside = toks.filter((t) => t.line >= start && t.line <= end);
    const keyword = inside[0]?.text ?? 'THEOREM';
    let name: string | null = null;
    let from = (inside[0]?.off ?? 0) + keyword.length;
    if (inside[1] !== undefined && /^[A-Za-z_]/.test(inside[1].text) && inside[2]?.text === '==') {
      name = inside[1].text;
      from = inside[2].off + 2;
    } else if (inside[1]?.text === '==') from = inside[1].off + 2;
    const proofTok = inside.find((t) => t.off >= from && (/^<[\d*+]+>$/.test(t.text) || ['PROOF', 'BY', 'OBVIOUS', 'OMITTED'].includes(t.text)));
    const stop = proofTok?.off ?? (end < lines.length ? (lineStart[end] ?? code.length) : code.length);
    const statement = collapse(code.slice(from, stop));
    const names = new Set(inside.filter((t) => t.off >= from && t.off < stop && /^[A-Za-z_]/.test(t.text)).map((t) => t.text));
    out.theorems.push({ keyword, name, line: start, end, statement, names, hasProof: proofTok !== undefined, proves: null });
    // ASSUME ... PROVE pairs inside; an ASSUME left open is module-level.
    const open: { off: number; line: number }[] = [];
    for (const t of inside) {
      if (t.text === 'ASSUME') open.push({ off: t.off, line: t.line });
      else if (t.text === 'PROVE') open.pop();
    }
    for (const a of open) out.assumes.push({ keyword: 'ASSUME', line: a.line, text: textBetween(a.off, end + 1) });
  }
  const theoremAt = (line: number): TlaTheorem | undefined => out.theorems.find((t) => line >= t.line && line <= t.end);
  for (const t of toks) {
    if (t.text === 'OMITTED') out.omitted.push(t.line);
    else if (t.text === 'RECURSIVE') out.recursive.push(t.line);
    else if (t.text === 'INSTANCE') out.instances.push(t.line);
    else if (t.text === 'ASSUMPTION' || t.text === 'AXIOM' || (t.text === 'ASSUME' && theoremAt(t.line) === undefined)) {
      out.assumes.push({ keyword: t.text, line: t.line, text: textBetween(t.off, nextUnitAfter(t.line)) });
    }
  }
  out.assumes.sort((a, b) => a.line - b.line);
  // `\* proves:` lines: in the block of whole-line comments directly above a theorem's keyword.
  const comments = lineComments(text);
  const raw = text.split(/\r?\n/);
  for (const c of comments.values()) {
    const m = /^\s*proves:\s*(.*?)\s*$/.exec(c.text);
    if (!m) continue;
    const ids = ID_LIST_RE.exec(m[1] ?? '') ? (m[1] ?? '').split(/\s*,\s*/) : [];
    let below = c.line + 1;
    while (comments.get(below)?.whole === true) below++;
    const th = c.whole ? out.theorems.find((t) => t.line === below) ?? null : null;
    out.provesLines.push({ line: c.line, ids, raw: (raw[c.line - 1] ?? '').trim(), theorem: th, named: th !== null && th.name !== null });
    if (th !== null && th.name !== null && ids.length > 0 && th.proves === null) th.proves = { ids, line: c.line };
  }
  out.provesLines.sort((a, b) => a.line - b.line);
  return out;
}

// ---------------------------------------------------------------------------
// The proof checks of a unit, and TLA-8 and TLA-9

/** One proof check: a theorem cited with `\* proves:`. */
export interface ProofCheck {
  /** `proof <Module>: <Theorem>`. */
  name: string;
  module: TlaModule;
  theorem: TlaTheorem;
  ids: string[];
}

/** The proof checks of a unit, in module order, theorems in file order. */
export function proofChecksOf(info: TlaUnitInfo): ProofCheck[] {
  const out: ProofCheck[] = [];
  for (const m of info.proofs) {
    const mod = m.name ?? path.basename(m.rel, '.tla');
    for (const t of structureOf(m).theorems) if (t.proves !== null && t.name !== null) out.push({ name: `proof ${mod}: ${t.name}`, module: m, theorem: t, ids: t.proves.ids });
  }
  return out;
}

/**
 * TLA-8 (proof hygiene) and TLA-9 (proved traceability) for a unit; `add` records a finding. Also,
 * under TLA-1, a unit with proofs in a project whose copy of the constraint lacks TLA-8 or TLA-9
 * (the core reports findings only for the IDs a project's constraint lists).
 */
export function proofFindings(spec: Spec, id: string, info: TlaUnitInfo, add: (req: string, file: string, line: number, message: string) => void): void {
  restrictionFindings(spec, id, info, add);
  const node = spec.nodes.get(id);
  const proved = node !== undefined ? provedOf(node) : [];
  if (info.proofs.length === 0 && proved.length === 0) {
    // `\* proves:` outside proofs/ is still a finding.
    for (const m of info.checks) for (const p of structureOf(m).provesLines) add('TLA-9', `gen/${id}/${m.rel}`, p.line, '\\* proves: in a property module: theorems that prove a guarantee are in proofs/');
    return;
  }
  const g = (rel: string): string => `gen/${id}/${rel}`;
  const tlaReqs = new Set([...spec.constraints.values()].flatMap((c) => (c.requirements.some((r) => r.id === 'TLA-1') ? c.requirements.map((r) => r.id) : [])));
  const lacking = ['TLA-8', 'TLA-9', 'TLA-10'].filter((x) => !tlaReqs.has(x));
  if (tlaReqs.size > 0 && lacking.length > 0) {
    add('TLA-1', info.proofs.length > 0 ? g(info.proofs[0]?.rel ?? 'proofs/') : node?.file ?? g(''), 1, `the unit has proofs, and the project's tla constraint (spec/constraints/) has no ${lacking.join(' or ')}: copy the target's constraints/tla.md into spec/constraints/, so that its proof hygiene and proved traceability are checked`);
  }

  // TLA-8: proof hygiene.
  if (info.proofs.length > 0) {
    for (const m of [...info.checks, ...info.proofs]) {
      for (const a of structureOf(m).assumes) {
        add('TLA-8', g(m.rel), a.line, `module-level ${a.keyword} outside the model: in a unit with proofs, the model's own assumptions about its constants (which TLC checks for each cfg) are the only hypotheses; state it in the model from the node's rules, or as ASSUME ... PROVE inside a theorem`);
      }
    }
    for (const m of info.proofs) for (const l of structureOf(m).omitted) add('TLA-8', g(m.rel), l, 'OMITTED: a proof step left unproved is not a proof; prove it, or report what remains unproved');
    // RECURSIVE in any module a proof module reaches.
    const byName = new Map<string, { file: string; mod: TlaModule }>();
    for (const m of [...info.model, ...info.checks, ...info.proofs]) if (m.name !== null) byName.set(m.name, { file: g(m.rel), mod: m });
    for (const d of info.depModel) if (d.mod.name !== null && !byName.has(d.mod.name)) byName.set(d.mod.name, { file: `gen/${d.unit}/${d.mod.rel}`, mod: d.mod });
    const reachedFrom = new Map<string, string>();
    const queue: { name: string; from: string }[] = info.proofs.flatMap((m) => (m.name !== null ? [{ name: m.name, from: m.name }] : []));
    while (queue.length > 0) {
      const q = queue.shift();
      if (q === undefined || reachedFrom.has(q.name)) continue;
      const hit = byName.get(q.name);
      if (hit === undefined) continue;
      reachedFrom.set(q.name, q.from);
      for (const imp of hit.mod.imports) queue.push({ name: imp.name, from: q.from });
    }
    for (const [name, from] of [...reachedFrom].sort((a, b) => cmp(a[0], b[0]))) {
      const hit = byName.get(name);
      if (hit === undefined) continue;
      for (const l of structureOf(hit.mod).recursive) {
        add('TLA-8', hit.file, l, `RECURSIVE${name !== from ? `, in a module the proof module ${from} reaches` : ''}: the proof system (tlapm) does not support recursive operators; define it as a recursive function (f[n \\in Nat] == ...) or by another definition`);
      }
      // A theorem outside proofs/ is taken by tlapm as a fact: only the proof modules are proved.
      if (!info.proofs.includes(hit.mod)) {
        for (const t of structureOf(hit.mod).theorems) {
          add('TLA-8', hit.file, t.line, `${t.keyword}${t.name !== null ? ` ${t.name}` : ''} outside proofs/, in a module the proof module ${from} reaches: tlapm uses it as a fact without proving it (it proves only the modules it is run on, which are those of proofs/); move it into proofs/, or drop it`);
        }
      }
    }
    // A unit's module named like a standard or proof-library module is read by tlapm in its place.
    const units = [...info.model, ...info.checks, ...info.proofs].map((m) => ({ file: g(m.rel), mod: m }));
    for (const d of info.depModel) units.push({ file: `gen/${d.unit}/${d.mod.rel}`, mod: d.mod });
    for (const u of units) {
      const n = u.mod.name ?? path.basename(u.mod.rel, '.tla');
      if (reservedModules().includes(n)) add('TLA-8', u.file, u.mod.nameLine, `module ${n} has the name of a standard or proof-library module: tlapm would read this file in place of the trusted one; rename it`);
    }
  }

  // TLA-9: proved traceability.
  const provedSet = new Set(proved);
  const cited = new Set<string>();
  for (const m of info.checks) for (const p of structureOf(m).provesLines) add('TLA-9', g(m.rel), p.line, '\\* proves: in a property module: theorems that prove a guarantee are in proofs/');
  for (const m of info.proofs) {
    const s = structureOf(m);
    for (const p of s.provesLines) {
      if (p.ids.length === 0) add('TLA-9', g(m.rel), p.line, `malformed \\* proves: comment (expected '\\* proves: <ID>, <ID>'): ${p.raw}`);
      else if (p.theorem === null) add('TLA-9', g(m.rel), p.line, `\\* proves: ${p.ids.join(', ')} is not directly above a theorem: it goes on the line right above 'THEOREM <Name> ==' (or LEMMA, PROPOSITION, COROLLARY)`);
      else if (!p.named) add('TLA-9', g(m.rel), p.line, `\\* proves: ${p.ids.join(', ')} is above an unnamed theorem: name it, 'THEOREM <Name> == ...', so its check has a name`);
      else if (p.theorem.proves?.line !== p.line) add('TLA-9', g(m.rel), p.line, `a second \\* proves: line above ${p.theorem.name ?? ''}: one line lists every ID it proves`);
    }
    for (const t of s.theorems) {
      if (t.proves === null || t.name === null) continue;
      for (const x of t.proves.ids) {
        cited.add(x);
        if (!spec.requirements.has(x)) {
          add('TLA-9', g(m.rel), t.proves.line, `\\* proves: cites ${x}, which does not exist in the spec`);
          continue;
        }
        if (!provedSet.has(x)) add('TLA-9', g(m.rel), t.proves.line, `\\* proves: cites ${x}, which is not in the node's proved: list it there (a guarantee in checked-only), or drop the citation`);
      }
      const why = provedStatementProblem(info, m, t);
      if (why !== null) add('TLA-9', g(m.rel), t.line, why);
    }
    for (const l of s.instances) add('TLA-9', g(m.rel), l, 'INSTANCE in a proof module: an instance (with WITH) can substitute the constants under the names a theorem states; a proof module EXTENDS the modules it needs');
  }
  for (const r of node?.requirements ?? []) {
    if (provedSet.has(r.id) && !cited.has(r.id)) add('TLA-9', r.file, r.line, `${r.id} is in proved, and no theorem of proofs/ cites it (\\* proves: ${r.id} right above 'THEOREM <Name> ==')`);
  }
}

/** Module names a unit's module may not take: the standard modules and every module tlapm's library ships (a local file shadows them). */
export const reservedModules = (): string[] => [
  ...new Set([...STANDARD_MODULES, ...PROOF_LIBRARY_MODULES, 'Bags', 'FiniteSets', 'RealTime', 'BagsTheorems_proofs', 'FiniteSetTheorems_proofs', 'NaturalsInduction_proofs', 'SequenceTheorems_proofs', 'WellFoundedInduction_proofs']),
];

/** Strip one pair of parentheses around the whole of `s`, when they match each other. */
function unparen(s: string): string {
  const t = s.trim();
  if (!t.startsWith('(') || !t.endsWith(')')) return t;
  let depth = 0;
  for (let i = 0; i < t.length; i++) {
    if (t[i] === '(') depth++;
    else if (t[i] === ')') depth--;
    if (depth === 0 && i < t.length - 1) return t;
  }
  return t.slice(1, -1).trim();
}

const IDENT_RE = /^[A-Za-z_][A-Za-z0-9_]*$/;

/** The exact form `S => []P` or `S => P` of a proved statement (one optional pair of parentheses around the whole and around either side), or null. */
export function exactForm(statement: string): { spec: string; property: string; always: boolean } | null {
  const whole = unparen(statement);
  const parts = whole.split('=>');
  if (parts.length !== 2 || /<=$|<$/.test(parts[0] ?? '') || /^>/.test(parts[1] ?? '')) return null;
  const left = unparen(parts[0] ?? '');
  let right = unparen(parts[1] ?? '');
  let always = false;
  if (right.startsWith('[]')) {
    always = true;
    right = unparen(right.slice(2));
  }
  if (!IDENT_RE.test(left) || !IDENT_RE.test(right)) return null;
  return { spec: left, property: right, always };
}

/** The module (and the definition) of the unit's model or its dependencies' models that defines `name`, or null. */
function modelDefinition(id: string, info: TlaUnitInfo, name: string): { file: string; mod: TlaModule; line: number } | null {
  for (const m of info.model) for (const d of m.defs) if (d.name === name) return { file: `gen/${id}/${m.rel}`, mod: m, line: d.line };
  for (const dm of info.depModel) for (const d of dm.mod.defs) if (d.name === name) return { file: `gen/${dm.unit}/${dm.mod.rel}`, mod: dm.mod, line: d.line };
  return null;
}

/** Whether module `to` is reached from `from` through EXTENDS only (among the unit's and its dependencies' modules). */
function extendsReaches(info: TlaUnitInfo, from: TlaModule, to: TlaModule): boolean {
  const byName = new Map<string, TlaModule>();
  for (const m of [...info.model, ...info.checks, ...info.proofs, ...info.depModel.map((d) => d.mod)]) if (m.name !== null && !byName.has(m.name)) byName.set(m.name, m);
  const seen = new Set<TlaModule>();
  const queue = [from];
  while (queue.length > 0) {
    const m = queue.shift();
    if (m === undefined || seen.has(m)) continue;
    if (m === to) return true;
    seen.add(m);
    for (const imp of m.imports) {
      const next = imp.how === 'EXTENDS' ? byName.get(imp.name) : undefined;
      if (next !== undefined) queue.push(next);
    }
  }
  return false;
}

/** What a `\* proves:` theorem states, exactly: the cfgs that back it, and the definitions of S and P. */
export interface ProvedForm {
  spec: string;
  property: string;
  always: boolean;
  /** The definitions of S and P: file, line, source text. */
  definitions: { name: string; file: string; line: number; text: string }[];
}

/**
 * Why a `\* proves:` theorem's statement is not exactly what TLC checks (TLA-9), or null. The
 * statement is `S => []P` (P an INVARIANT) or `S => P` (P a PROPERTY) of some cfg with
 * `SPECIFICATION S` that is not a witness for P; P's `\* check:` line cites every ID the theorem
 * proves; S and P are the unit's own definitions (no proof module binds either name, the proof
 * module reaches their modules through EXTENDS only).
 */
export function provedStatementProblem(info: TlaUnitInfo, m: TlaModule, t: TlaTheorem): string | null {
  const name = t.name ?? '';
  const ids = t.proves?.ids ?? [];
  const f = exactForm(t.statement);
  if (f === null) return `the statement of ${name} is not exactly 'S => []P' (P an INVARIANT of a cfg) or 'S => P' (P a PROPERTY), S and P names: what is proved must be exactly what TLC checks, with the bound removed; a hypothesis or restriction goes into the definition of P (or of S) in check/, written by the property writer, not into the theorem`;
  const { spec: S, property: P, always } = f;
  const kind = always ? 'INVARIANT' : 'PROPERTY';
  const listing = info.cfgs.filter((c) => (always ? c.invariants : c.properties).some((p) => p.name === P) && !c.expects.some((e) => e.kind === 'violation' && e.name === P));
  const backing = listing.filter((c) => c.specification?.name === S);
  if (backing.length === 0) {
    if (listing.some((c) => c.specification === null && c.init !== null)) return `${name} states ${S} => ${always ? '[]' : ''}${P}, and the cfgs that check ${P} as an ${kind} use INIT and NEXT: a proved guarantee is backed by a cfg with SPECIFICATION ${S}, the formula the theorem states`;
    return `${name} states ${S} => ${always ? '[]' : ''}${P}, and no cfg has SPECIFICATION ${S} and ${P} as an ${kind} (not as an expected violation): what is proved must be exactly what TLC checks${always ? '' : " (an INVARIANT P is stated 'S => []P', a PROPERTY 'S => P')"}`;
  }
  const checks = info.list.filter((c) => c.property === P && backing.includes(c.cfg));
  const cites = new Set(checks.flatMap((c) => c.ids));
  const missing = ids.filter((x) => !cites.has(x));
  if (missing.length > 0) return `${name} proves ${missing.join(', ')}, which the \\* check: line of ${P} does not cite: the property a theorem proves verifies every ID the theorem cites`;
  for (const pm of info.proofs) {
    const st = structureOf(pm);
    for (const n of [S, P]) {
      const lines = st.bound.get(n);
      if (lines !== undefined) return `${name} states ${S} => ${always ? '[]' : ''}${P}, and proof module ${pm.name ?? pm.rel} binds the name ${n} (line ${lines.join(', ')}): S and P must mean the unit's own definitions, so no proof module defines or declares them`;
    }
  }
  const pDef = checks[0];
  const pMod = pDef === undefined ? undefined : info.checks.find((c) => c.rel === pDef.file);
  if (pMod === undefined) return `${name} states ${P}, which is not defined in check/`;
  if (!extendsReaches(info, m, pMod)) return `${name} states ${P}, defined in ${pMod.name ?? pMod.rel}, which proof module ${m.name ?? m.rel} does not reach through EXTENDS: it EXTENDS the property module, so that ${P} is the property TLC checks`;
  const sDef = modelDefinition(info.id, info, S);
  if (sDef === null) return `${name} states ${S}, which the model does not define`;
  if (!extendsReaches(info, m, sDef.mod)) return `${name} states ${S}, defined in ${sDef.mod.name ?? sDef.mod.rel}, which proof module ${m.name ?? m.rel} does not reach through EXTENDS`;
  return null;
}

/** The exact form of a `\* proves:` theorem with the definitions of S and P, for the report; null when it is not of that form. */
export function provedForm(info: TlaUnitInfo, t: TlaTheorem): ProvedForm | null {
  const f = exactForm(t.statement);
  if (f === null) return null;
  const defs: ProvedForm['definitions'] = [];
  const sDef = modelDefinition(info.id, info, f.spec);
  if (sDef !== null) defs.push({ name: f.spec, file: sDef.file, line: sDef.line, text: unitText(fs.readFileSync(sDef.mod.abs, 'utf8'), structureOf(sDef.mod), sDef.line) });
  const pCheck = info.list.find((c) => c.property === f.property && c.file !== c.cfg.rel);
  const pMod = pCheck === undefined ? undefined : info.checks.find((c) => c.rel === pCheck.file);
  if (pCheck !== undefined && pMod !== undefined) defs.push({ name: f.property, file: `gen/${info.id}/${pMod.rel}`, line: pCheck.line, text: unitText(fs.readFileSync(pMod.abs, 'utf8'), structureOf(pMod), pCheck.line) });
  return { ...f, definitions: defs };
}

/**
 * Where a proof check is placed for the core: at the definition, in check/, of the property its
 * theorem proves (the check side of the unit); at the theorem, in proofs/, when the statement does
 * not have the exact form.
 */
export function proofCheckSite(info: TlaUnitInfo, p: ProofCheck): { rel: string; line: number; inCheck: boolean } {
  const f = exactForm(p.theorem.statement);
  const c = f === null ? undefined : info.list.find((x) => x.property === f.property && x.file !== x.cfg.rel);
  return c !== undefined ? { rel: c.file, line: c.line, inCheck: true } : { rel: p.module.rel, line: p.theorem.line, inCheck: false };
}

/** The module-level assumptions of the unit's model and its dependencies' models: the hypotheses of every proof. */
export function modelAssumptions(id: string, info: TlaUnitInfo): { file: string; line: number; text: string }[] {
  const out: { file: string; line: number; text: string }[] = [];
  for (const m of info.model) for (const a of structureOf(m).assumes) out.push({ file: `gen/${id}/${m.rel}`, line: a.line, text: a.text });
  for (const d of info.depModel) for (const a of structureOf(d.mod).assumes) out.push({ file: `gen/${d.unit}/${d.mod.rel}`, line: a.line, text: a.text });
  return out;
}

// ---------------------------------------------------------------------------
// tlapm's output (--toolbox 0 0 --strict, its standard error)

export interface Obligation {
  id: number;
  /** `<line>:<col>:<line>:<col>`. */
  loc: string;
  line: number;
  status: 'proved' | 'trivial' | 'failed' | 'open';
  /** Each backend that failed on it, and why. */
  attempts: { prover: string; reason: string }[];
  /** The obligation as tlapm printed it (from its last failed attempt). */
  text: string;
}

export interface TlapmRun {
  /** Why the module could not be checked (it does not parse, tlapm crashed or timed out); null when it ran. */
  error: string | null;
  obligations: Obligation[];
  /** Lines of missing and of omitted proofs. */
  missing: number[];
  omitted: number[];
}

/**
 * Classify a tlapm run. An obligation is tried by several backends in turn, so one id can have
 * several `failed` blocks and then a `proved` one: it is proved (or trivial) when any block says
 * so, failed when some block failed and none proved it, and open otherwise.
 */
export function parseTlapm(output: string, status: number | null, timedOut: boolean, startError: string, timeoutMs: number): TlapmRun {
  const run: TlapmRun = { error: null, obligations: [], missing: [], omitted: [] };
  const lines = output.split(/\r?\n/);
  const blocks: Map<string, string>[] = [];
  const stray: string[] = [];
  let cur: Map<string, string> | null = null;
  let key = '';
  for (const l of lines) {
    if (l === '@!!BEGIN') {
      cur = new Map();
      key = '';
    } else if (l === '@!!END') {
      if (cur !== null) blocks.push(cur);
      cur = null;
    } else if (cur !== null) {
      const m = /^@!!([a-z]+):(.*)$/.exec(l);
      if (m) {
        key = m[1] ?? '';
        cur.set(key, m[2] ?? '');
      } else if (key !== '') cur.set(key, `${cur.get(key) ?? ''}\n${l}`);
    } else stray.push(l);
  }
  for (const l of stray) {
    const m = /^(Missing|Omitted) proof at File "[^"]*", line (\d+)/.exec(l);
    if (m) (m[1] === 'Missing' ? run.missing : run.omitted).push(Number(m[2]));
  }
  const byId = new Map<number, Obligation>();
  let count: number | null = null;
  const warnings: string[] = [];
  for (const b of blocks) {
    const type = b.get('type') ?? '';
    if (type === 'obligationsnumber') count = Number(b.get('count') ?? '0');
    else if (type === 'warning') warnings.push((b.get('msg') ?? '').trim());
    else if (type === 'obligation') {
      const id = Number(b.get('id') ?? '-1');
      const loc = b.get('loc') ?? '';
      let o = byId.get(id);
      if (o === undefined) {
        o = { id, loc, line: Number(loc.split(':')[0] ?? '0'), status: 'open', attempts: [], text: '' };
        byId.set(id, o);
      }
      const st = b.get('status') ?? '';
      if (st === 'proved' || st === 'trivial') o.status = st;
      else if (st === 'failed') {
        if (o.status === 'open') o.status = 'failed';
        o.attempts.push({ prover: b.get('prover') ?? '?', reason: b.get('reason') ?? '?' });
        const text = (b.get('obl') ?? '').trim();
        if (text !== '') o.text = text;
      }
    }
  }
  run.obligations = [...byId.values()].sort((a, b) => a.id - b.id);
  const abnormal = stray.map((l) => /tlapm ending abnormally with (.*)$/.exec(l)?.[1]).find((x) => x !== undefined);
  if (startError !== '') run.error = `could not start tlapm: ${startError}`;
  else if (timedOut) run.error = `timed out after ${Math.round(timeoutMs / 1000)} s (tlapm's process group was killed); raise tla.proofTimeoutSeconds in spec/config.json`;
  else if (abnormal !== undefined || warnings.length > 0) {
    const all = [...warnings, ...stray.filter((l) => /^Error:/.test(l))].join('\n');
    if (/Recursive/.test(all) || /Recursive/.test(abnormal ?? '')) {
      const where = /File "\.?\/?([^"]*)", line (\d+)/.exec(all);
      run.error = `the proof system does not support RECURSIVE operators${where ? ` (${where[1] ?? ''}, line ${where[2] ?? ''})` : ''}: define a recursive function or another definition`;
    } else {
      const errLine = stray.findIndex((l) => /^Error:/.test(l));
      const fromStray = errLine >= 0 ? `${stray[errLine - 1]?.startsWith('File ') === true ? `${stray[errLine - 1] ?? ''} ` : ''}${stray[errLine] ?? ''}` : '';
      const text = (warnings[0] ?? fromStray).replace(/\s+/g, ' ').trim() || fromStray || `tlapm ended abnormally with ${abnormal ?? '?'}`;
      run.error = firstLine(`tlapm: ${text.replace(/File "\.\//g, 'File "')}`, 300);
    }
  } else if (count !== null && run.obligations.length < count) run.error = `tlapm reported ${count} obligations and results for ${run.obligations.length}`;
  else if (run.obligations.some((o) => o.status === 'open')) run.error = `tlapm reported no result for ${run.obligations.filter((o) => o.status === 'open').length} obligation(s)`;
  else if (status !== 0 && run.obligations.every((o) => o.status !== 'failed') && run.missing.length + run.omitted.length === 0) {
    const tail = stray.filter((l) => l.trim() !== '').slice(-3).join(' ');
    run.error = firstLine(`tlapm exited with status ${String(status)}${tail !== '' ? `: ${tail}` : ''}`, 300);
  }
  return run;
}

/** What tlapm found for one theorem of a module. */
export interface TheoremVerdict {
  theorem: TlaTheorem;
  proved: number;
  trivial: number;
  failed: Obligation[];
  missing: number[];
  omitted: number[];
}

/** Each theorem's obligations, missing and omitted steps (an obligation belongs to the last theorem starting at or before its line). */
export function verdicts(structure: TlaStructure, run: TlapmRun): { theorems: TheoremVerdict[]; outside: Obligation[] } {
  const ts = [...structure.theorems].sort((a, b) => a.line - b.line);
  const out = ts.map((theorem): TheoremVerdict => ({ theorem, proved: 0, trivial: 0, failed: [], missing: [], omitted: [] }));
  const owner = (line: number): TheoremVerdict | undefined => {
    let hit: TheoremVerdict | undefined;
    for (const v of out) if (v.theorem.line <= line) hit = v;
    return hit;
  };
  const outside: Obligation[] = [];
  for (const o of run.obligations) {
    const v = owner(o.line);
    if (v === undefined) {
      if (o.status === 'failed') outside.push(o);
      continue;
    }
    if (o.status === 'proved') v.proved++;
    else if (o.status === 'trivial') v.trivial++;
    else if (o.status === 'failed') v.failed.push(o);
  }
  for (const l of run.missing) owner(l)?.missing.push(l);
  for (const l of run.omitted) owner(l)?.omitted.push(l);
  return { theorems: out, outside };
}

/** A theorem tlapm did not prove: why, in a few words; null when it is proved. */
export function unprovedWhy(v: TheoremVerdict): string | null {
  const parts: string[] = [];
  if (v.failed.length > 0) parts.push(`${v.failed.length} obligation${v.failed.length === 1 ? '' : 's'} failed`);
  if (v.missing.length > 0) parts.push(`${v.missing.length} missing proof${v.missing.length === 1 ? '' : 's'} (line ${v.missing.join(', ')})`);
  if (v.omitted.length > 0) parts.push(`${v.omitted.length} omitted proof${v.omitted.length === 1 ? '' : 's'} (line ${v.omitted.join(', ')})`);
  return parts.length > 0 ? parts.join(', ') : null;
}

/** A failed obligation, in full: where, which backends failed and why, and the obligation. */
export function obligationLines(file: string, o: Obligation, indent = ''): string[] {
  const [l1, c1, l2, c2] = o.loc.split(':');
  const where = l1 === l2 ? `${file}:${l1 ?? '?'}:${c1 ?? '?'}-${c2 ?? '?'}` : `${file}:${l1 ?? '?'}:${c1 ?? '?'}-${l2 ?? '?'}:${c2 ?? '?'}`;
  const why = o.attempts.map((a) => `${a.prover}: ${a.reason}`).join('; ');
  return [`${indent}obligation failed at ${where}${why !== '' ? ` (${why})` : ''}:`, ...(o.text !== '' ? o.text : '(tlapm did not print it)').split('\n').map((x) => `${indent}  ${x}`)];
}

/** A tlapm run of one module: the job (in a process group of its own; its standard output discarded, its standard error read). */
export function tlapmJob(tlapm: string, module: string, cwd: string, opts: { cacheDir: string; fresh: boolean; threads: number; stretch: number; timeoutMs: number }): BatchJob {
  const args = ['--toolbox', '0', '0', '--strict', '--cache-dir', opts.cacheDir, '--threads', String(opts.threads), '--stretch', String(opts.stretch), ...(opts.fresh ? ['--nofp', '--cleanfp'] : []), `${module}.tla`];
  // tlapm writes the toolbox protocol, the missing and omitted steps and its errors on standard
  // error; standard output (backend chatter) is dropped so it cannot interleave with them.
  return { cwd, command: '/bin/sh', args: ['-c', 'exec "$0" "$@" 2>&1 >/dev/null', tlapm, ...args], timeoutMs: opts.timeoutMs };
}

// ---------------------------------------------------------------------------
// Running a unit's proof checks (check, lock)

/** One proof check's result, as runTlaChecks records it. */
export interface ProofResult {
  check: ProofCheck;
  outcome: 'pass' | 'violated' | 'errored';
  detail: string;
  proved: number | null;
  trivial: number | null;
  failed: number | null;
  /** The failed obligations and the incomplete steps, in full. */
  lines: string[];
  ms: number;
  /** The definitions of S and P of the statement `S => []P` (or `S => P`), for the report. */
  definitions: ProvedForm['definitions'];
}

export interface ProofRun {
  results: ProofResult[];
  version: string;
  /** The hypotheses of every proof: the model's module-level assumptions. */
  assumptions: { file: string; line: number; text: string }[];
}

/**
 * Prove every proof module of a unit from scratch (no fingerprint cache), in `work` (the modules
 * are already there), at most `jobs` at once; one result per proof check.
 */
export function runProofChecks(spec: Spec, id: string, info: TlaUnitInfo, work: string): ProofRun | null {
  const checks = proofChecksOf(info);
  if (checks.length === 0) return null;
  const c = tlaConfigOf(spec);
  const assumptions = modelAssumptions(id, info);
  const defsOf = (check: ProofCheck): ProvedForm['definitions'] => provedForm(info, check.theorem)?.definitions ?? [];
  const errored = (why: string, version = ''): ProofRun => ({ results: checks.map((check) => ({ check, outcome: 'errored', detail: why, proved: null, trivial: null, failed: null, lines: [], ms: 0, definitions: defsOf(check) })), version, assumptions });
  const prover = resolveProver(spec.root, proverSettings(c));
  if ('error' in prover) return errored(prover.error);
  const timeoutMs = c.proofTimeoutSeconds * 1000;
  const mods = info.proofs;
  const jobs = mods.map((m, k) => {
    const cacheDir = path.join(work, `tlapm-${k}`);
    fs.mkdirSync(cacheDir, { recursive: true });
    return tlapmJob(prover.tlapm, path.basename(m.rel, '.tla'), work, { cacheDir, fresh: true, threads: c.proverThreads, stretch: c.proofStretch, timeoutMs });
  });
  const res = runSupervisedBatch(jobs, c.jobs);
  const runs = mods.map((m, k) => {
    const r: BatchResult = res[k] ?? { status: null, timedOut: false, output: '', error: 'not run', ms: 0 };
    const run = parseTlapm(r.output, r.status, r.timedOut, r.error, timeoutMs);
    return { mod: m, r, run, v: verdicts(structureOf(m), run) };
  });
  const results: ProofResult[] = checks.map((check) => {
    const own = runs.find((x) => x.mod === check.module);
    const ms = own?.r.ms ?? 0;
    const fail = (outcome: ProofResult['outcome'], detail: string, o: Partial<ProofResult> = {}): ProofResult => ({ check, outcome, detail, proved: null, trivial: null, failed: null, lines: [], ms, definitions: defsOf(check), ...o });
    if (own === undefined) return fail('errored', 'not run');
    if (own.run.error !== null) return fail('errored', `${check.module.rel} could not be checked: ${own.run.error}`);
    const v = own.v.theorems.find((x) => x.theorem === check.theorem);
    if (v === undefined) return fail('errored', 'the theorem was not found in tlapm\'s results');
    const counts = { proved: v.proved, trivial: v.trivial, failed: v.failed.length };
    const file = path.basename(check.module.rel);
    const why = unprovedWhy(v);
    if (why !== null) {
      const lines = [...v.failed.flatMap((o) => obligationLines(file, o)), ...v.missing.map((l) => `missing proof at ${file}:${l}`), ...v.omitted.map((l) => `omitted proof at ${file}:${l}`)];
      return fail('violated', `not proved: ${why}`, { ...counts, lines });
    }
    // Conservative: any other theorem of the unit's proof modules that is not proved fails it too.
    for (const other of runs) {
      if (other.run.error !== null) return fail('errored', `proof module ${other.mod.rel} could not be checked: ${other.run.error}`, counts);
      const of = path.basename(other.mod.rel);
      if (other.v.outside.length > 0) return fail('violated', `${other.v.outside.length} obligation(s) of ${of} outside every theorem failed`, { ...counts, lines: other.v.outside.flatMap((o) => obligationLines(of, o)) });
      for (const ov of other.v.theorems) {
        if (ov.theorem === check.theorem) continue;
        const w = unprovedWhy(ov);
        if (w === null) continue;
        const label = `${ov.theorem.keyword} ${ov.theorem.name ?? `at line ${ov.theorem.line}`} (${of}:${ov.theorem.line})`;
        return fail('violated', `proved, but ${label} is not proved (${w}); which lemmas a theorem uses is not tracked, so every theorem of the unit's proof modules must be proved`, { ...counts, lines: [...ov.failed.flatMap((o) => obligationLines(of, o)), ...ov.missing.map((l) => `missing proof at ${of}:${l}`), ...ov.omitted.map((l) => `omitted proof at ${of}:${l}`)] });
      }
    }
    return fail('pass', 'proved', counts);
  });
  // A proof the statement rules or the hygiene rules do not let count is not a pass, whatever tlapm says.
  const problems: string[] = [];
  proofFindings(spec, id, info, (req, file, line, message) => {
    if (req === 'TLA-8' || req === 'TLA-9') problems.push(`${req} ${file}${line > 0 ? `:${line}` : ''}: ${message}`);
  });
  if (problems.length > 0) {
    for (const r of results) {
      if (r.outcome !== 'pass') continue;
      r.outcome = 'violated';
      r.detail = `proved by tlapm, but not counted: ${problems.length} TLA-8/TLA-9 finding${problems.length === 1 ? '' : 's'} (the unit's check lists them)`;
      r.lines = [...problems.map((x) => `not counted: ${x}`), ...r.lines];
    }
  }
  return { results, version: prover.version, assumptions };
}

// ---------------------------------------------------------------------------
// `prove <id> [<Module>]`: the proof writer's loop, with a fingerprint cache under .tools/

/** The fingerprint cache of `prove` for a unit (never used by check or lock). */
export const proveCacheDir = (root: string, id: string): string => path.join(root, '.tools', 'tlapm-cache', id);

export function proveCommand(spec: Spec, args: string[], flags: { fresh: boolean }, isModel: (n: BehaviourNode) => boolean): { code: number; out: string[]; err: string[]; json: unknown } {
  const [id, only, ...rest] = args;
  const usage = 'usage: specgraph prove <id> [<Module>] [--fresh]';
  if (id === undefined || rest.length > 0 || args.some((a) => a.startsWith('--'))) return { code: 2, out: [], err: [usage], json: { error: usage } };
  const node = spec.nodes.get(id);
  if (node === undefined) return { code: 2, out: [], err: [`prove: no behaviour node '${id}'`], json: { error: `no behaviour node '${id}'` } };
  if (!isModel(node)) return { code: 2, out: [], err: [`prove: ${id} has target ${node.target}; proofs belong to a tla unit`], json: { error: 'not a tla unit' } };
  if (!fs.existsSync(unitDirOf(spec.root, id))) return { code: 2, out: [], err: [`prove: no gen/${id}/`], json: { error: `no gen/${id}/` } };
  const info = readTlaUnit(spec, id);
  if (info.proofs.length === 0) return { code: 2, out: [], err: [`prove: ${id} has no proof modules (gen/${id}/proofs/*.tla)`], json: { error: 'no proof modules' } };
  const mods = only === undefined ? info.proofs : info.proofs.filter((m) => m.name === only || path.basename(m.rel, '.tla') === only);
  if (mods.length === 0) return { code: 2, out: [], err: [`prove: ${only ?? ''} is not a proof module of ${id} (${info.proofs.map((m) => path.basename(m.rel, '.tla')).join(', ')})`], json: { error: 'no such proof module' } };
  const c = tlaConfigOf(spec);
  const prover = resolveProver(spec.root, proverSettings(c));
  if ('error' in prover) return { code: 1, out: [], err: [`prove ${id}: ${prover.error}`], json: { error: prover.error } };
  // Static problems the prover would trip on or that make a proof not count (TLA-8, TLA-9), for the modules proved.
  const problems: string[] = [];
  proofFindings(spec, id, info, (req, file, line, message) => {
    if (req === 'TLA-8' || req === 'TLA-9' || req === 'TLA-10') problems.push(`${req} ${file}${line > 0 ? `:${line}` : ''}  ${message}`);
  });
  const cacheDir = proveCacheDir(spec.root, id);
  fs.mkdirSync(cacheDir, { recursive: true });
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'specgraph-tlapm-'));
  const out: string[] = [];
  const modulesJson: unknown[] = [];
  let unproved = 0;
  let errored = 0;
  let total = 0;
  try {
    for (const m of [...info.depModel.map((d) => d.mod), ...info.model, ...info.checks, ...info.proofs]) fs.copyFileSync(m.abs, path.join(work, path.basename(m.rel)));
    const timeoutMs = c.proofTimeoutSeconds * 1000;
    const res = runSupervisedBatch(mods.map((m) => tlapmJob(prover.tlapm, path.basename(m.rel, '.tla'), work, { cacheDir, fresh: flags.fresh, threads: c.proverThreads, stretch: c.proofStretch, timeoutMs })), c.jobs);
    out.push(`prove ${id}: tlapm ${prover.version}; ${mods.length} proof module${mods.length === 1 ? '' : 's'}; fingerprint cache ${relTo(spec.root, cacheDir)}/${flags.fresh ? ' (not read: --fresh)' : ''} (check and lock never use it)`);
    mods.forEach((m, k) => {
      const r = res[k] ?? { status: null, timedOut: false, output: '', error: 'not run', ms: 0 };
      const run = parseTlapm(r.output, r.status, r.timedOut, r.error, timeoutMs);
      const file = path.basename(m.rel);
      out.push(`module ${path.basename(m.rel, '.tla')}  (gen/${id}/${m.rel}; ${(r.ms / 1000).toFixed(1)} s)`);
      const theorems: unknown[] = [];
      if (run.error !== null) {
        errored++;
        out.push(`  ERROR  ${run.error}`);
        modulesJson.push({ module: m.rel, error: run.error, theorems });
        return;
      }
      const v = verdicts(structureOf(m), run);
      for (const t of v.theorems) {
        total++;
        const why = unprovedWhy(t);
        if (why !== null) unproved++;
        const label = `${t.theorem.name ?? `(unnamed ${t.theorem.keyword})`}${t.theorem.proves !== null ? ` [proves ${t.theorem.proves.ids.join(', ')}]` : ''} (line ${t.theorem.line})`;
        out.push(`  ${(why === null ? 'proved' : 'NOT PROVED').padEnd(12)}${label}: ${t.proved} proved, ${t.trivial} trivial, ${t.failed.length} failed${why !== null ? `; ${why}` : ''}`);
        for (const o of t.failed) out.push(...obligationLines(file, o, '      '));
        theorems.push({ theorem: t.theorem.name, line: t.theorem.line, proves: t.theorem.proves?.ids ?? [], proved: why === null, obligations: { proved: t.proved, trivial: t.trivial, failed: t.failed.length }, failed: t.failed, missing: t.missing, omitted: t.omitted });
      }
      for (const o of v.outside) out.push(...obligationLines(file, o, '      '));
      modulesJson.push({ module: m.rel, error: null, theorems });
    });
  } finally {
    fs.rmSync(work, { recursive: true, force: true });
  }
  for (const p of problems) out.push(`problem: ${p}`);
  out.push(`prove: ${total} theorem${total === 1 ? '' : 's'}, ${total - unproved} proved, ${unproved} not proved${errored > 0 ? `; ${errored} module${errored === 1 ? '' : 's'} could not be checked` : ''}${problems.length > 0 ? `; ${problems.length} problem${problems.length === 1 ? '' : 's'}` : ''}`);
  const code = unproved + errored + problems.length > 0 ? 1 : 0;
  return { code, out, err: [], json: { unit: id, tlapm: prover.version, cache: relTo(spec.root, cacheDir), modules: modulesJson, problems, ok: code === 0 } };
}

// ---------------------------------------------------------------------------
// fetch-tools: the prover

const sha256 = (data: string | Buffer): string => createHash('sha256').update(data).digest('hex');

/** Whether some node of the project has a non-empty `proved:` (fetch-tools installs the prover then). */
export function projectHasProved(spec: Spec): boolean {
  return [...spec.nodes.values()].some((n) => provedOf(n).length > 0);
}

/** Whether a node file under spec/nodes/ of `root` says `proved: [<something>]` (doctor reads it without loading the spec). */
export function nodesHaveProved(root: string): boolean {
  const walk = (d: string): boolean => {
    if (!fs.existsSync(d)) return false;
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory() ? walk(p) : e.name.endsWith('.md') && /^---\n[\s\S]*?^proved:\s*\[\s*[A-Za-z]/m.test(fs.readFileSync(p, 'utf8').split(/\n---\s*\n/)[0] + '\n')) return true;
    }
    return false;
  };
  return walk(path.join(root, 'spec', 'nodes'));
}

/**
 * Install the tlapm build the project accepts (proverArchive: tla.tlapmUrl and tla.tlapmSha256, or
 * the tool's default) into <root>/.tools/tlapm-<sha256 prefix>/: download the archive, check its
 * sha256 before anything is written, unpack it with the system's `tar`, and remove the builds of
 * other archives. tla.tlapm (a tlapm the project installed) wins: nothing is fetched. Test hooks:
 * `extra.tlapmDownload` replaces the download (a small local archive stands in for the 58 MB one);
 * `extra.tlapmPlatform` replaces this machine's platform.
 */
export async function fetchProver(ctx: CommandContext, extra: Record<string, unknown>, download: (url: string) => Promise<Buffer | { error: string }>, settings: ProverSettings, configErrors: string[] = []): Promise<{ code: number; out: string[]; err: string[]; json: Record<string, unknown> }> {
  const hook = extra['tlapmDownload'];
  const get = typeof hook === 'function' ? (hook as (url: string) => Promise<Buffer | { error: string }>) : download; // narrow: the test hook has download's type
  const platform = typeof extra['tlapmPlatform'] === 'string' ? extra['tlapmPlatform'] : `${process.platform}-${process.arch}`;
  const tlaKeys = 'under "tla" in spec/config.json';
  if (settings.tlapm !== null) {
    const configured = settings.tlapm;
    const v = fs.existsSync(configured) ? tlapmVersion(configured) : null;
    const json: Record<string, unknown> = { source: 'tlapm', action: v === null ? 'failed' : 'configured', tlapm: v, path: configured };
    if (v === null) return { code: 1, out: [], err: [`fetch-tools: tla.tlapm in spec/config.json names ${configured}, which ${fs.existsSync(configured) ? 'does not run (tlapm --version failed)' : 'does not exist'}`], json };
    return { code: 0, out: [`tlapm ${v}: tla.tlapm in spec/config.json (${configured}); nothing to fetch`], err: [], json };
  }
  if (configErrors.length > 0 || (settings.tlapmUrl !== null && settings.tlapmSha256 === null)) {
    const why = configErrors.length > 0 ? configErrors.join('; ') : 'tla.tlapmUrl: needs tla.tlapmSha256, the sha256 of the archive at that address';
    return { code: 1, out: [], err: [`fetch-tools: spec/config.json: ${why}; the proof system was not fetched`], json: { action: 'failed', error: why } };
  }
  const { url, sha256: want, source } = proverArchive(settings);
  const dest = tlapmDir(ctx.root, want);
  const rel = relTo(ctx.root, dest);
  const json: Record<string, unknown> = { source, release: source === 'url' ? null : TLAPM_DEFAULT.release, url, sha256: want, dir: rel };
  const yourself = `install tlapm yourself and set "tlapm" ${tlaKeys} to the path of its tlapm executable`;
  if (source !== 'url' && platform !== TLAPM_DEFAULT.platform) {
    json['action'] = 'failed';
    return { code: 1, out: [], err: [`fetch-tools: the ${TLAPM_DEFAULT.release} archive of the proof system (tlapm) is for ${TLAPM_DEFAULT.platform}, not ${platform}: set "tlapmUrl" and "tlapmSha256" ${tlaKeys} to an archive for ${platform} (top directory ${TLAPM_DEFAULT.top}/), or ${yourself}`], json };
  }
  const exe = path.join(dest, 'bin', 'tlapm');
  const marker = path.join(dest, TLAPM_MARKER);
  if (fs.existsSync(exe) && fs.existsSync(marker) && fs.readFileSync(marker, 'utf8').trim() === want) {
    const v = tlapmVersion(exe);
    json['action'] = 'current';
    json['tlapm'] = v;
    return { code: 0, out: [`tlapm ${v ?? '(its tlapm --version failed)'} already present: ${rel}/ (archive sha256 ${want.slice(0, 12)}…, ${proverSourceText(source)})`], err: [], json };
  }
  ctx.progress(`downloading ${url}`);
  const data = await get(url);
  if (!Buffer.isBuffer(data)) {
    json['action'] = 'failed';
    return { code: 1, out: [], err: [`fetch-tools: download of ${url} failed: ${data.error}; nothing written`], json };
  }
  const got = sha256(data);
  if (got !== want) {
    json['action'] = 'failed';
    json['got'] = got;
    const expected = source === 'default' ? "the tool's default for that address" : 'tla.tlapmSha256 in spec/config.json';
    const what = source === 'url'
      ? `That address is tla.tlapmUrl in spec/config.json: the archive there is not the one the project accepted.`
      : `That address is a rolling pre-release of tlapm (${TLAPM_DEFAULT.release}): upstream replaces the file there without notice, so any hash expected of it goes stale.`;
    return {
      code: 1,
      out: [],
      err: [
        `fetch-tools: ${url} has sha256 ${got}, not ${want} (${expected}); nothing written.`,
        `  ${what} The ways out, ${tlaKeys}:`,
        `  (a) keep a copy of an archive you trust somewhere you control and set "tlapmUrl" (its https address) and "tlapmSha256" (its sha256): the durable way; a hash alone will go stale again`,
        `  (b) to accept the build now at ${source === 'url' ? 'that' : 'the default'} address, once you have decided to trust it: set "tlapmSha256" to ${got}`,
        `  (c) ${yourself}`,
      ],
      json,
    };
  }
  const tools = path.dirname(dest);
  fs.mkdirSync(tools, { recursive: true });
  const tmp = path.join(tools, `.tlapm-${process.pid}`);
  fs.rmSync(tmp, { recursive: true, force: true });
  fs.mkdirSync(tmp);
  try {
    const archive = path.join(tmp, 'archive.tar.gz');
    fs.writeFileSync(archive, data);
    const x = spawnSync('tar', ['-xzf', archive, '-C', tmp], { encoding: 'utf8', timeout: 10 * 60 * 1000 });
    const unpacked = path.join(tmp, TLAPM_DEFAULT.top);
    if (x.error || x.status !== 0 || !fs.existsSync(path.join(unpacked, 'bin', 'tlapm'))) {
      json['action'] = 'failed';
      const why = x.error ? `tar could not run (${x.error.message})` : x.status !== 0 ? `tar failed: ${firstLine((x.stderr ?? '').trim(), 200)}` : `the archive has no ${TLAPM_DEFAULT.top}/bin/tlapm`;
      return { code: 1, out: [], err: [`fetch-tools: unpacking ${url} failed: ${why}; .tools/ is unchanged`], json };
    }
    fs.writeFileSync(path.join(unpacked, TLAPM_MARKER), `${want}\n`);
    fs.rmSync(dest, { recursive: true, force: true });
    fs.renameSync(unpacked, dest);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
  // One build at a time: the builds of other archives go (a link, as tests make, is unlinked only).
  const removed = otherBuilds(ctx.root, want);
  for (const d of removed) {
    if (fs.lstatSync(d).isSymbolicLink()) fs.unlinkSync(d);
    else fs.rmSync(d, { recursive: true, force: true });
  }
  const v = tlapmVersion(exe);
  json['action'] = removed.length > 0 ? 'replaced' : 'fetched';
  json['tlapm'] = v;
  json['removed'] = removed.map((d) => relTo(ctx.root, d));
  const gone = removed.length > 0 ? `; removed the build${removed.length === 1 ? '' : 's'} it replaces: ${removed.map((d) => `${relTo(ctx.root, d)}/`).join(', ')}` : '';
  return { code: 0, out: [`fetched tlapm ${v ?? '(its tlapm --version failed)'} into ${rel}/ (archive sha256 ${want.slice(0, 12)}…, ${proverSourceText(source)})${gone}`], err: [], json };
}

/** The `proved:` guarantees a node of another target may not name, and the checked-only rule (validateNode). */
export function validateProved(n: BehaviourNode, report: (message: string) => void): void {
  const co = new Set(checkedOnlyOf(n));
  for (const x of provedOf(n)) {
    if (!co.has(x)) report(`'proved' names '${x}', which is not in checked-only: a guarantee proved by a theorem is also checked by TLC within bounds, so it is listed in checked-only`);
  }
}

/** The imports a proof module may make besides the unit's and its dependencies' modules. */
export const proofImportAllowed = (name: string): boolean => STANDARD_MODULES.includes(name) || PROOF_LIBRARY_MODULES.includes(name);

// ---------------------------------------------------------------------------
// Restrictions: the requirements that narrow where the proved guarantees hold (TLA-10)
//
// A restriction is a requirement of the node, listed in `restrictions:`. It is signed off by a
// decision record that affects it (status `decided`: the owner ruled; `needs-owner`, `open` or
// `convention`: awaiting the owner). Its broader failure is a cfg with `\* without: <ID>` and an
// expected violation: a run where the restriction does not hold and a guarantee is violated.

/** A node's `restrictions:`. */
export const restrictionsOf = (n: BehaviourNode): string[] => (n.keys.get('restrictions') as string[] | undefined) ?? []; // narrow: tlaReadNodeKeys sets a string[]

/** `restrictions` names requirements of the node, outside `proved`, and only with `proved`. */
export function validateRestrictions(n: BehaviourNode, report: (message: string) => void): void {
  const rs = restrictionsOf(n);
  if (rs.length === 0) return;
  const own = new Set(n.requirements.map((r) => r.id));
  const proved = new Set(provedOf(n));
  if (proved.size === 0) report("'restrictions' is set, but 'proved' is empty: a restriction narrows where a proved guarantee holds");
  for (const x of rs) {
    if (!own.has(x)) report(`'restrictions' names '${x}', which is not a requirement of this node`);
    else if (proved.has(x)) report(`'restrictions' names '${x}', which is in proved: a restriction narrows a guarantee; it is not one`);
  }
}

export interface RestrictionInfo {
  id: string;
  /** The first sentence of its requirement. */
  sentence: string;
  /** The decision records that stand and affect it. */
  decisions: { id: string; status: string; file: string }[];
  /** Signed off: some decision affecting it is `decided`. */
  signed: boolean;
  /** Its broader failures: cfgs with `\* without:` naming it, and the traces of their expected violations. */
  witnesses: { cfg: string; bound: string | null; traces: string[] }[];
}

const firstSentence = (text: string): string => {
  const t = text.replace(/\s+/g, ' ').trim();
  const m = /^(.*?[.!?])(?:\s|$)/.exec(t);
  return m?.[1] ?? t;
};

/** Each restriction of a unit's node: its requirement, its sign-off, its broader failures. */
export function restrictionsInfo(spec: Spec, id: string, info: TlaUnitInfo): RestrictionInfo[] {
  const node = spec.nodes.get(id);
  if (node === undefined) return [];
  const standing = [...spec.decisions.values()].filter((d) => d.status !== 'superseded' && d.status !== 'withdrawn').sort((a, b) => cmp(a.id, b.id));
  return restrictionsOf(node).map((r): RestrictionInfo => {
    const decisions = standing.filter((d) => d.affects.includes(r)).map((d) => ({ id: d.id, status: d.status, file: d.file }));
    const witnesses = info.cfgs
      .filter((c) => c.without.some((w) => w.ids.includes(r)) && c.expects.some((e) => e.kind === 'violation'))
      .map((c) => ({
        cfg: c.stem,
        bound: c.bound,
        traces: c.expects.flatMap((e) => (e.kind === 'violation' && fs.existsSync(path.join(info.dir, 'traces', `${c.stem}.${e.name}.json`)) ? [`traces/${c.stem}.${e.name}.json`] : [])),
      }));
    return { id: r, sentence: firstSentence(spec.requirements.get(r)?.text ?? ''), decisions, signed: decisions.some((d) => d.status === 'decided'), witnesses };
  });
}

/** What `status` notes under a tla node with restrictions not signed off. */
export function restrictionNotes(spec: Spec, n: BehaviourNode): string[] {
  if (provedOf(n).length === 0 || restrictionsOf(n).length === 0) return [];
  const standing = [...spec.decisions.values()].filter((d) => d.status !== 'superseded' && d.status !== 'withdrawn');
  return restrictionsOf(n).flatMap((r) => {
    const ds = standing.filter((d) => d.affects.includes(r));
    if (ds.some((d) => d.status === 'decided')) return [];
    return [ds.length === 0 ? `restriction ${r} of the proofs has no decision record: not signed off` : `restriction ${r} of the proofs awaits the owner's sign-off (${ds.map((d) => `${d.id}: ${d.status}`).join(', ')})`];
  });
}

/** The warnings of a unit's restrictions: not signed off, or no broader failure recorded. `check` prints them, and `lock`. */
export function restrictionMessages(spec: Spec, id: string, info: TlaUnitInfo): { file: string; line: number; message: string }[] {
  const node = spec.nodes.get(id);
  if (node === undefined || provedOf(node).length === 0) return [];
  const out: { file: string; line: number; message: string }[] = [];
  for (const x of restrictionsInfo(spec, id, info)) {
    const req = spec.requirements.get(x.id);
    const file = req?.file ?? node.file;
    const line = req?.line ?? 0;
    if (!x.signed && x.decisions.length > 0) out.push({ file, line, message: `restriction ${x.id} of the proved guarantees awaits the owner's sign-off (${x.decisions.map((d) => `${d.id}: ${d.status}`).join(', ')})` });
    if (x.witnesses.length === 0) out.push({ file, line, message: `no broader failure recorded for ${x.id}: the restriction is not shown to be needed (add a cfg with '\\* without: ${x.id}' and an expected violation)` });
  }
  return out;
}

export const restrictionWarnings = (spec: Spec, id: string, info: TlaUnitInfo): { file: string; line: number; message: string }[] => restrictionMessages(spec, id, info);

/** The lines a citation reaches: its own line (at the end of the code) and the definition or ASSUME below a block of whole comment lines. */
function citedLines(text: string, citations: { line: number }[]): Map<number, number[]> {
  const comments = lineComments(text);
  const out = new Map<number, number[]>();
  for (const c of citations) {
    const lines = [c.line];
    let below = c.line + 1;
    while (comments.get(below)?.whole === true) below++;
    if (comments.get(c.line)?.whole === true) lines.push(below);
    out.set(c.line, lines);
  }
  return out;
}

/** TLA-10: restrictions, in a unit with proofs or `proved`. */
export function restrictionFindings(spec: Spec, id: string, info: TlaUnitInfo, add: (req: string, file: string, line: number, message: string) => void): void {
  const node = spec.nodes.get(id);
  if (node === undefined) return;
  const g = (rel: string): string => `gen/${id}/${rel}`;
  const rs = new Set(restrictionsOf(node));
  const withProofs = info.proofs.length > 0 || provedOf(node).length > 0;
  // a. Every module-level ASSUME of the model cites a restriction.
  if (withProofs) {
    for (const m of info.model) {
      const text = fs.readFileSync(m.abs, 'utf8');
      const reach = citedLines(text, m.citations);
      for (const a of structureOf(m).assumes) {
        const cites = m.citations.filter((c) => c.kind === 'req' && (reach.get(c.line) ?? []).includes(a.line)).flatMap((c) => c.ids);
        if (!cites.some((x) => rs.has(x))) {
          add('TLA-10', g(m.rel), a.line, `module-level ${a.keyword} in the model${cites.length > 0 ? ` cites ${cites.join(', ')}, none of them` : ' cites no requirement'} in the node's restrictions: an assumption about the constants narrows every proof, so it is a restriction, listed in restrictions and signed off in a decision record`);
        }
      }
    }
  }
  // b. Every restriction is affected by a decision record that stands.
  for (const x of restrictionsInfo(spec, id, info)) {
    if (x.decisions.length === 0) {
      const req = spec.requirements.get(x.id);
      add('TLA-10', req?.file ?? node.file, req?.line ?? 0, `restriction ${x.id} is in no decision record's affects: write one (status: needs-owner until the owner rules), so that the restriction is signed off, not assumed`);
    }
  }
  // c. `\* without:` names restrictions, on a cfg that expects a violation.
  for (const c of info.cfgs) {
    for (const w of c.without) {
      for (const x of w.ids) if (!rs.has(x)) add('TLA-10', g(c.rel), w.line, `\\* without: ${x}, which is not in the node's restrictions`);
      if (!c.expects.some((e) => e.kind === 'violation')) add('TLA-10', g(c.rel), w.line, `\\* without: on a cfg that expects no violation: a broader failure is a run where the restriction does not hold and a guarantee is violated ('\\* expect: violation <Property>')`);
    }
  }
}

/** What `lock` warns about a unit's restrictions (never refused: the sign-off is the owner's). */
export function tlaLockWarnings(spec: Spec, id: string): string[] {
  const node = spec.nodes.get(id);
  if (node === undefined || provedOf(node).length === 0 || !fs.existsSync(unitDirOf(spec.root, id))) return [];
  const info = readTlaUnit(spec, id);
  // A restriction with no decision record at all is a TLA-10 finding: check fails and lock is refused before this.
  return restrictionMessages(spec, id, info).map((m) => `${id}: ${m.message}`);
}
