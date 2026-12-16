// The tla target: units that are TLA+ models, checked with TLC.
//
// Layout of a tla unit gen/<id>/:
//   *.tla                 the model (constants, variables, Init, Next, actions), from the node
//   check/*.tla           property modules: EXTEND or INSTANCE the model, define the checked properties
//   check/<Module>[.<variant>].cfg
//                         TLC configurations; <Module> names the property module the cfg runs
//   proofs/*.tla    proof modules (optional): theorems checked by tlapm (proofs.ts)
//   traces/<cfg>.<Property>.json, .svg
//                         evidence written by the tool: counterexamples and their space-time diagrams
//
// Comment conventions (TLA+ line comments):
//   \* req: ID, ID          on a definition of the model: it exists because of those requirements
//   \* req-none: ID — why   in the model: a requirement that needs no definition of its own
//   \* check: ID, ID        the comment line above a property definition in check/: what it verifies
//   \* bound: <text>        in a cfg: the bounds the model is checked within (echoed in every report)
//   \* expect: violation P  in a cfg: TLC is expected to find a counterexample to P (a reachability witness)
//   \* expect: deadlock     in a cfg: TLC is expected to reach a deadlock
//   \* check: ID, ID        in a cfg: the IDs its deadlock check verifies
//   \* proves: ID, ID       in proofs/: right above `THEOREM <Name> ==`, the guarantees it proves
//
// The checks of a unit are its (cfg, property) pairs, named `<cfg>: <Property>`, plus
// `<cfg>: deadlock` where the cfg checks for deadlock (`\* expect: deadlock` or CHECK_DEADLOCK
// TRUE; otherwise deadlock is not checked, unlike TLC's default), plus `proof <Module>: <Theorem>`
// for each theorem cited with `\* proves:`. A model is checked within the bounds its cfgs set, and
// only there; a proved theorem holds for all values of the constants that satisfy the model's
// assumptions.

import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { renderSpaceTime } from './spacetime.ts';
import type { BatchJob, BatchResult, BehaviourNode, CheckResult, ChecksRun, Citation, ClassifiedFailure, CommandContext, FileAnalysis, Finding, RunResult, Spec, TestRun } from '../../workflow/tools/target-api.ts';
import { cmp, firstLine, isPlainObject, listFiles, ownName, parseFlowMapping, relTo, runSupervisedBatch, unitDirOf, unitFiles } from './host.ts';
import { fetchProver, proverSettings, type ProverSettings, proofCheckSite, proofChecksOf, proofFindings, proofImportAllowed, projectHasProved, provedOf, restrictionNotes, restrictionsInfo, restrictionsOf, restrictionWarnings, runProofChecks, structureOf, validateProved, validateRestrictions, type ProofRun, type RestrictionInfo } from './proofs.ts';

/** A node's `models:` (read by tlaReadNodeKeys on every node). */
export const modelsOf = (n: BehaviourNode): string[] => (n.keys.get('models') as string[] | undefined) ?? []; // narrow: tlaReadNodeKeys sets a string[]
/** A node's `checked-only:`. */
export const checkedOnlyOf = (n: BehaviourNode): string[] => (n.keys.get('checked-only') as string[] | undefined) ?? []; // narrow: tlaReadNodeKeys sets a string[]
/** A node's `diagram:`, or the default. */
export const diagramOf_ = (n: BehaviourNode | undefined): { history: string; processes: string[]; flowFromLabel: string | null } =>
  (n?.keys.get('diagram') as { history: string; processes: string[]; flowFromLabel: string | null } | undefined) ?? { history: 'history', processes: [], flowFromLabel: null }; // narrow: tlaReadNodeKeys sets this shape
/** Whether a node is of this target (by the name the project's config gives it). */
const isModel = (n: { target: string }): boolean => n.target === ownName();
/** The project's settings of this target (spec/config.json under its name), or the defaults. */
export const tlaConfigOf = (spec: Spec): TlaConfig => (spec.targetConfig.get(ownName()) as TlaConfig | undefined) ?? DEFAULT_TLA_CONFIG; // narrow: tlaLoadConfig returns a TlaConfig

/** A tla unit's run in its own shape (its tests read it): the record, and the failing checks classified. */
export interface TlaRun {
  tests: TestRun;
  failures: ClassifiedFailure[];
}

// ---------------------------------------------------------------------------
// Node keys: models, checked-only, diagram

/** The number of capture groups of a regular expression source, or why it does not compile. */
function regexGroups(src: string): number | string {
  try {
    return (new RegExp(`${src}|`).exec('')?.length ?? 1) - 1;
  } catch (e) {
    return e instanceof Error ? e.message : String(e);
  }
}

/** The frontmatter keys only a tla node takes. */
export const TLA_NODE_KEYS = {
  models: { kind: 'nodes', help: 'the code units whose behaviour this model abstracts (informational)' },
  'checked-only': { kind: 'requirements', help: 'requirement IDs the model does not cite: guarantees its checks verify' },
  diagram: { kind: 'mapping', help: '{ history, processes, flowFromLabel }: how space-time diagrams are drawn' },
  proved: { kind: 'requirements', help: 'checked-only IDs that a theorem of proofs/ must also prove (TLAPS), for all values of the constants' },
  restrictions: { kind: 'requirements', help: 'requirement IDs that narrow where the proved guarantees hold, each signed off in a decision record' },
} as const;

/** Read `models:`, `checked-only:`, `proved:` and `diagram:` from a node's frontmatter (any node's; on another target's they are then refused). */
export function tlaReadNodeKeys(fm: ReadonlyMap<string, string | string[]>, report: (message: string) => void): Map<string, unknown> {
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
  const models = listKey('models');
  const checkedOnly = listKey('checked-only');
  const proved = listKey('proved');
  const restrictions = listKey('restrictions');
  const diagram = { history: 'history', processes: [] as string[], flowFromLabel: null as string | null };
  const diagramV = fm.get('diagram');
  if (diagramV !== undefined) {
    const r = typeof diagramV === 'string' ? parseFlowMapping(diagramV) : { error: 'must be a mapping, e.g. { history: hist }' };
    if ('error' in r) report(`'diagram' ${r.error}`);
    else {
      for (const [k, v] of r.map) {
        if (k === 'history' && typeof v === 'string' && /^[A-Za-z_][A-Za-z0-9_]*$/.test(v)) diagram.history = v;
        else if (k === 'processes' && Array.isArray(v)) diagram.processes = v;
        else if (k === 'flowFromLabel' && typeof v === 'string') {
          const groups = regexGroups(v);
          if (typeof groups === 'string') report(`'diagram' flowFromLabel is not a valid regular expression: ${groups}`);
          else if (groups !== 1) report(`'diagram' flowFromLabel must have exactly one capture group, the flow (it has ${groups})`);
          else diagram.flowFromLabel = v;
        } else if (k === 'flowFromLabel') report(`'diagram' flowFromLabel must be a quoted regular expression (got ${JSON.stringify(v)})`);
        else if (k === 'history') report(`'diagram' history must be a TLA+ variable name (got ${JSON.stringify(v)})`);
        else if (k === 'processes') report("'diagram' processes must be a list, e.g. [a, b]");
        else report(`'diagram' has unknown key '${k}' (expected history, processes, flowFromLabel)`);
      }
    }
  }
  return new Map<string, unknown>([['models', models], ['checked-only', checkedOnly], ['proved', proved], ['restrictions', restrictions], ['diagram', diagram]]);
}

/** `models` names code units, `checked-only` the node's own requirements, `proved` IDs of `checked-only` (checked on every node, as `models` is read on every node). */
export function tlaValidateNode(n: BehaviourNode, spec: Spec, report: (message: string) => void): void {
  for (const m of modelsOf(n)) {
    const mn = spec.nodes.get(m);
    if (!mn) report(`'models' names '${m}', which is not a behaviour node`);
    else if (isModel(mn)) report(`'models' names '${m}', a tla unit: a model abstracts the behaviour of code units`);
  }
  const own = new Set(n.requirements.map((r) => r.id));
  for (const x of checkedOnlyOf(n)) {
    if (!own.has(x)) report(`'checked-only' names '${x}', which is not a requirement of this node`);
  }
  validateProved(n, report);
  validateRestrictions(n, report);
}

/** A model and code are linked through the spec, never by a dependency: in either direction. */
export function tlaDependencyError(dependant: BehaviourNode, dependency: BehaviourNode): string | null {
  if (isModel(dependant)) return `depends on '${dependency.id}', a ${dependency.target} unit: a tla unit may depend on tla units only (a model and code are linked through the spec)`;
  if (isModel(dependency)) return `depends on '${dependency.id}', a tla unit: a ${dependant.target} unit may not depend on a model (they are linked through the spec)`;
  return null;
}

/** The tla units whose `models` name `id`. */
export function modelledBy(spec: Spec, id: string): string[] {
  return [...spec.nodes.values()].filter((n) => isModel(n) && modelsOf(n).includes(id)).map((n) => n.id).sort(cmp);
}

/** Status notes: what a model abstracts and what it proves (on the target note of a tla node), and which models abstract a unit. */
export function tlaStatusNotes(n: BehaviourNode, spec: Spec): { target?: string; notes: string[] } {
  const by = modelledBy(spec, n.id);
  const target = [...(modelsOf(n).length > 0 ? [`models ${modelsOf(n).join(', ')}`] : []), ...(provedOf(n).length > 0 ? [`proves ${provedOf(n).join(', ')}`] : [])].join('; ');
  return { ...(isModel(n) && target !== '' ? { target } : {}), notes: [...(by.length > 0 ? [`modelled by ${by.join(', ')} (target tla)`] : []), ...(isModel(n) ? restrictionNotes(spec, n) : [])] };
}

/** `trace` notes under a requirement of a tla node: checked-only, and proved. */
export function tlaTraceNotes(n: BehaviourNode, id: string): string[] {
  const out: string[] = [];
  if (checkedOnlyOf(n).includes(id)) out.push("checked-only: a guarantee the model's checks verify; the model does not cite it");
  if (restrictionsOf(n).includes(id)) out.push('restriction: narrows where the proved guarantees hold; signed off (or not) in the decision records that affect it');
  if (provedOf(n).includes(id)) out.push('proved: a theorem of proofs/ proves it for all values of the constants that satisfy the model\'s assumptions; TLC also checks it within bounds');
  return out;
}

// ---------------------------------------------------------------------------
// The pinned tools and the project's configuration

/** The TLA+ tools the tool downloads (fetch-tools) and runs: a released tla2tools.jar, pinned by URL and sha256. */
export const TLA_TOOLS = {
  release: 'v1.7.4',
  /** The TLC version that release reports. */
  tlc: '2.19',
  url: 'https://github.com/tlaplus/tlaplus/releases/download/v1.7.4/tla2tools.jar',
  sha256: '936a262061c914694dfd669a543be24573c45d5aa0ff20a8b96b23d01e050e88',
  /** Under <root>/.tools/. */
  file: 'tla2tools-v1.7.4.jar',
};

/** How tla units are checked; a project overrides any key in spec/config.json under "tla". */
export interface TlaConfig {
  /** tla2tools.jar; null: <root>/.tools/<TLA_TOOLS.file>, written by fetch-tools. Relative paths are relative to the project root. */
  jar: string | null;
  /** The java executable. */
  java: string;
  /** JVM options before -cp. */
  javaOptions: string[];
  /** TLC -workers. 1 keeps the counterexamples TLC finds deterministic. */
  workers: number;
  /** How many TLC (or SANY) processes run at once. */
  jobs: number;
  /** How long one TLC run may take before its process group is killed (its checks are then errored). */
  timeoutSeconds: number;
  /** The tlapm executable the project installed itself (it wins over tlapmUrl and tlapmSha256); null: the build fetch-tools installs under <root>/.tools/. */
  tlapm: string | null;
  /** Where fetch-tools downloads the tlapm archive from (https; top directory tlapm/); needs tlapmSha256. null: the tool's default address. */
  tlapmUrl: string | null;
  /** The sha256 of the tlapm archive the project accepts; null: the tool's default, which goes stale whenever upstream republishes. */
  tlapmSha256: string | null;
  /** tlapm --threads, per proof module. */
  proverThreads: number;
  /** How long tlapm may take on one proof module before its process group is killed (its proof checks are then errored). */
  proofTimeoutSeconds: number;
  /** tlapm --stretch: multiplies every backend's time limit (a slow machine can fail a proof that a fast one finds). */
  proofStretch: number;
}

export const DEFAULT_TLA_CONFIG: TlaConfig = {
  jar: null,
  java: 'java',
  javaOptions: ['-XX:+UseParallelGC'],
  workers: 1,
  jobs: Math.max(1, Math.min(4, os.availableParallelism() - 1)),
  timeoutSeconds: 600,
  tlapm: null,
  tlapmUrl: null,
  tlapmSha256: null,
  proverThreads: 1,
  proofTimeoutSeconds: 3600,
  proofStretch: 1,
};

const TLA_KEYS = ['jar', 'java', 'javaOptions', 'workers', 'jobs', 'timeoutSeconds', 'tlapm', 'tlapmUrl', 'tlapmSha256', 'proverThreads', 'proofTimeoutSeconds', 'proofStretch'];

/** spec/config.json "tla" (`raw`; undefined when absent) over the defaults; JSON syntax errors are the core's to report. */
export function tlaLoadConfig(raw: unknown, root: string): { config: TlaConfig; errors: string[] } {
  const out: TlaConfig = { ...DEFAULT_TLA_CONFIG, javaOptions: [...DEFAULT_TLA_CONFIG.javaOptions] };
  const errors: string[] = [];
  if (raw === undefined) return { config: out, errors };
  if (!isPlainObject(raw)) return { config: out, errors: ["'tla' must be an object"] };
  for (const [k, x] of Object.entries(raw)) {
    const err = (message: string): void => {
      errors.push(`tla.${k}: ${message}`);
    };
    if (k === 'jar' || k === 'java' || k === 'tlapm') {
      if (typeof x !== 'string' || x.trim() === '') err(`must be a non-empty string (got ${JSON.stringify(x)})`);
      else if (k === 'jar') out.jar = path.resolve(root, x);
      else if (k === 'tlapm') out.tlapm = path.resolve(root, x);
      else out.java = x;
    } else if (k === 'tlapmUrl') {
      let ok = false;
      try {
        ok = typeof x === 'string' && new URL(x).protocol === 'https:';
      } catch {
        // not a URL
      }
      if (!ok) err(`must be the https:// address of a tlapm archive (.tar.gz, top directory tlapm/) (got ${JSON.stringify(x)})`);
      else out.tlapmUrl = String(x);
    } else if (k === 'tlapmSha256') {
      if (typeof x !== 'string' || !/^[0-9a-fA-F]{64}$/.test(x)) err(`must be the sha256 of a tlapm archive: 64 hexadecimal digits (got ${JSON.stringify(x)})`);
      else out.tlapmSha256 = x.toLowerCase();
    } else if (k === 'javaOptions') {
      if (!Array.isArray(x) || !x.every((o) => typeof o === 'string' && o.startsWith('-'))) err(`must be a list of JVM options, each starting with '-' (got ${JSON.stringify(x)})`);
      else out.javaOptions = x.map(String);
    } else if (k === 'workers' || k === 'jobs' || k === 'timeoutSeconds' || k === 'proverThreads' || k === 'proofTimeoutSeconds') {
      if (typeof x !== 'number' || !Number.isInteger(x) || x < 1) err(`must be an integer >= 1 (got ${JSON.stringify(x)})`);
      else out[k] = x;
    } else if (k === 'proofStretch') {
      if (typeof x !== 'number' || !Number.isFinite(x) || x <= 0) err(`must be a number > 0 (got ${JSON.stringify(x)})`);
      else out.proofStretch = x;
    } else err(`unknown key (expected ${TLA_KEYS.join(', ')})`);
  }
  // A project that downloads the archive from its own address names the archive's hash too.
  if (out.tlapmUrl !== null && out.tlapmSha256 === null && !('tlapmSha256' in raw)) errors.push('tla.tlapmUrl: needs tla.tlapmSha256, the sha256 of the archive at that address (a project that keeps its own copy of the archive names both)');
  return { config: out, errors };
}

const sha256 = (data: string | Buffer): string => createHash('sha256').update(data).digest('hex');

/** The jar fetch-tools writes for this project. */
export const defaultJarPath = (root: string): string => path.join(root, '.tools', TLA_TOOLS.file);

const javaChecked = new Map<string, string | null>();
const jarChecked = new Map<string, { mtimeMs: number; ok: boolean }>();

/** Java's version line, or null when `java` cannot be run. */
export function javaVersion(java: string): string | null {
  const hit = javaChecked.get(java);
  if (hit !== undefined) return hit;
  const r = spawnSync(java, ['-version'], { encoding: 'utf8', timeout: 60 * 1000 });
  const v = r.error || r.status !== 0 ? null : (`${r.stderr ?? ''}${r.stdout ?? ''}`.split('\n').find((l) => /version/.test(l) && !/^Picked up/.test(l)) ?? 'java').trim();
  javaChecked.set(java, v);
  return v;
}

/** The java and jar a tla unit's checks run with, or why they cannot run (naming fetch-tools). */
export function resolveTools(spec: Spec): { java: string; jar: string; javaOptions: string[] } | { error: string } {
  const c = tlaConfigOf(spec);
  const jar = c.jar ?? defaultJarPath(spec.root);
  const shown = relTo(spec.root, jar).startsWith('..') ? jar : relTo(spec.root, jar);
  if (!fs.existsSync(jar)) {
    return { error: `TLC is not installed: no ${shown}${c.jar === null ? '' : ' (tla.jar in spec/config.json)'}; run: specgraph --root <project> fetch-tools` };
  }
  if (c.jar === null) {
    const st = fs.statSync(jar);
    const hit = jarChecked.get(jar);
    const ok = hit !== undefined && hit.mtimeMs === st.mtimeMs ? hit.ok : sha256(fs.readFileSync(jar)) === TLA_TOOLS.sha256;
    jarChecked.set(jar, { mtimeMs: st.mtimeMs, ok });
    if (!ok) return { error: `${shown} is not the pinned tla2tools.jar ${TLA_TOOLS.release} (its sha256 differs); run fetch-tools again` };
  }
  if (javaVersion(c.java) === null) {
    return { error: `Java was not found (tried '${c.java}'): TLC needs a Java runtime (11 or later); install one or set tla.java in spec/config.json (the TLA+ tools themselves come from fetch-tools)` };
  }
  return { java: c.java, jar, javaOptions: c.javaOptions };
}

/** Download `url` (https, or file:// for a local copy); curl is the fallback when fetch cannot reach it. */
async function download(url: string): Promise<Buffer | { error: string }> {
  if (url.startsWith('file://')) {
    try {
      return fs.readFileSync(new URL(url));
    } catch (e) {
      return { error: e instanceof Error ? e.message : String(e) };
    }
  }
  let why = '';
  try {
    const r = await fetch(url, { redirect: 'follow' });
    if (r.ok) return Buffer.from(await r.arrayBuffer());
    why = `HTTP ${r.status}`;
  } catch (e) {
    why = e instanceof Error ? (e.cause instanceof Error ? e.cause.message : e.message) : String(e);
  }
  const c = spawnSync('curl', ['-fsSL', '--max-time', '300', url], { maxBuffer: 256 * 1024 * 1024 });
  if (!c.error && c.status === 0 && c.stdout.length > 0) return c.stdout;
  return { error: `${why}${c.error ? '; curl is not available' : `; curl: ${firstLine(c.stderr.toString().trim(), 200)}`}` };
}

/**
 * `fetch-tools`: download the pinned tla2tools.jar into <root>/.tools/, verified by its sha256;
 * nothing is written unless the hash matches. Already present and matching: nothing to do.
 * `extra.tlaToolsUrl` / `extra.tlaToolsSha256` replace the pin (tests use a local copy). Then, when
 * a node of the project has a non-empty `proved:` or with `--prover`, the proof system (proofs.ts:
 * fetchProver, the archive tla.tlapmUrl / tla.tlapmSha256 name, else the tool's default).
 */
export async function fetchToolsCommand(ctx: CommandContext, extra: Record<string, unknown> = {}, spec: (() => Spec) | null = null): Promise<RunResult> {
  const prover = ctx.args.includes('--prover');
  if (ctx.args.some((a) => a !== '--prover')) return { code: 2, stdout: '', stderr: 'usage: specgraph fetch-tools [--prover]\n' };
  const jar = await fetchJar(ctx, extra);
  let wantProver = prover;
  let settings: ProverSettings = proverSettings(DEFAULT_TLA_CONFIG);
  let configErrors: string[] = [];
  if (spec !== null) {
    const sp = spec();
    wantProver ||= projectHasProved(sp);
    settings = proverSettings(tlaConfigOf(sp));
    // An invalid prover setting is not ignored for the default: fetch-tools refuses to guess.
    configErrors = sp.errors.map((e) => e.message).filter((m) => /^tla\.tlapm(?:Url|Sha256)?:/.test(m));
  }
  if (!wantProver || jar.code !== 0) return jar;
  const p = await fetchProver(ctx, extra, download, settings, configErrors);
  if (ctx.json) {
    const j = JSON.parse(jar.stdout) as Record<string, unknown>; // narrow: fetchJar wrote this object
    return { code: p.code, stdout: JSON.stringify({ ...j, prover: p.json }, null, 2) + '\n', stderr: p.err.length > 0 ? p.err.join('\n') + '\n' : '' };
  }
  return { code: p.code, stdout: jar.stdout + (p.out.length > 0 ? p.out.join('\n') + '\n' : ''), stderr: p.err.length > 0 ? p.err.join('\n') + '\n' : '' };
}

/** The jar part of fetch-tools. */
async function fetchJar(ctx: CommandContext, extra: Record<string, unknown>): Promise<RunResult> {
  const url = typeof extra['tlaToolsUrl'] === 'string' ? extra['tlaToolsUrl'] : TLA_TOOLS.url;
  const want = typeof extra['tlaToolsSha256'] === 'string' ? extra['tlaToolsSha256'] : TLA_TOOLS.sha256;
  const dest = defaultJarPath(ctx.root);
  const rel = relTo(ctx.root, dest);
  const out: string[] = [];
  const json: Record<string, unknown> = { release: TLA_TOOLS.release, tlc: TLA_TOOLS.tlc, url, sha256: want, jar: rel };
  const finish = (code: number, stderr = ''): RunResult => {
    const java = javaVersion('java');
    json['java'] = java;
    if (!ctx.json && java === null) out.push("warning: Java was not found ('java'): TLC needs a Java runtime (11 or later) to run");
    return { code, stdout: ctx.json ? JSON.stringify(json, null, 2) + '\n' : out.length > 0 ? out.join('\n') + '\n' : '', stderr };
  };
  if (fs.existsSync(dest) && sha256(fs.readFileSync(dest)) === want) {
    json['action'] = 'current';
    out.push(`tla2tools.jar ${TLA_TOOLS.release} (TLC ${TLA_TOOLS.tlc}) already present: ${rel}`);
    return finish(0);
  }
  const had = fs.existsSync(dest);
  ctx.progress(`downloading ${url}`);
  const data = await download(url);
  if (!Buffer.isBuffer(data)) {
    json['action'] = 'failed';
    return finish(1, `fetch-tools: download of ${url} failed: ${data.error}; ${rel} is unchanged\n`);
  }
  const got = sha256(data);
  if (got !== want) {
    json['action'] = 'failed';
    return finish(1, `fetch-tools: ${url} has sha256 ${got}, not the pinned ${want}; nothing written\n`);
  }
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  const tmp = `${dest}.part-${process.pid}`;
  fs.writeFileSync(tmp, data);
  fs.renameSync(tmp, dest);
  json['action'] = had ? 'replaced' : 'fetched';
  out.push(`${had ? 'replaced' : 'fetched'} tla2tools.jar ${TLA_TOOLS.release} (TLC ${TLA_TOOLS.tlc}, sha256 ${want.slice(0, 12)}…) into ${rel}`);
  return finish(0);
}

// ---------------------------------------------------------------------------
// Reading TLA+ modules and TLC configurations

const ID_SRC = '[A-Z][A-Z0-9]*(?:-[A-Z0-9]+)+';
const ID_LIST_RE = new RegExp(`^(${ID_SRC}(?:\\s*,\\s*${ID_SRC})*)(.*)$`);

function parseIds(s: string): { ids: string[]; rest: string } {
  const m = ID_LIST_RE.exec(s.trim());
  if (!m) return { ids: [], rest: s.trim() };
  return { ids: (m[1] ?? '').split(/\s*,\s*/), rest: (m[2] ?? '').trim() };
}

/** The standard modules tla2tools.jar ships; a module may EXTEND or INSTANCE these freely. */
export const STANDARD_MODULES = ['Bags', 'FiniteSets', 'Integers', 'Naturals', 'Randomization', 'RealTime', 'Reals', 'Sequences', 'TLC', 'Toolbox'];

/** Operators with side effects or run-time assertions that a model must not use (TLA-5). */
export const SIDE_EFFECT_OPERATORS = ['Print', 'PrintT', 'Assert', 'TLCSet'];

/**
 * TLA+ source with comments (`\*` to the end of the line, nested `(* ... *)`) and the contents of
 * string literals replaced by spaces: line and column positions are kept.
 */
export function stripTla(text: string): string {
  return scanTla(text, null);
}

/** A `\*` comment that is really one (not inside a block comment or a string), with its text after `\*`. */
export interface LineComment {
  /** 1-based. */
  line: number;
  text: string;
  /** Nothing but blanks before it on its line. */
  whole: boolean;
}

/** The `\*` comments of TLA+ or cfg text, by line: what the tool's comment conventions are read from. */
export function lineComments(text: string): Map<number, LineComment> {
  const out = new Map<number, LineComment>();
  scanTla(text, out);
  return out;
}

function scanTla(text: string, comments: Map<number, LineComment> | null): string {
  const out: string[] = [];
  let depth = 0;
  const found: { from: number; to: number }[] = [];
  for (let i = 0; i < text.length; i++) {
    const c = text[i] ?? '';
    const n = text[i + 1] ?? '';
    if (depth > 0) {
      if (c === '(' && n === '*') {
        depth++;
        out.push('  ');
        i++;
      } else if (c === '*' && n === ')') {
        depth--;
        out.push('  ');
        i++;
      } else out.push(c === '\n' ? '\n' : ' ');
      continue;
    }
    if (c === '(' && n === '*') {
      depth = 1;
      out.push('  ');
      i++;
    } else if (c === '\\' && n === '*') {
      const from = i;
      while (i < text.length && text[i] !== '\n') {
        out.push(' ');
        i++;
      }
      found.push({ from, to: i });
      if (i < text.length) out.push('\n');
    } else if (c === '"') {
      out.push('"');
      i++;
      while (i < text.length && text[i] !== '"' && text[i] !== '\n') {
        if (text[i] === '\\' && text[i + 1] !== undefined && text[i + 1] !== '\n') {
          out.push(' ');
          i++;
        }
        out.push(' ');
        i++;
      }
      if (i < text.length) out.push(text[i] === '"' ? '"' : '\n');
    } else out.push(c);
  }
  const stripped = out.join('');
  if (comments !== null) {
    let line = 1;
    let at = 0;
    for (const { from, to } of found) {
      for (; at < from; at++) if (text[at] === '\n') line++;
      const start = stripped.lastIndexOf('\n', from - 1) + 1;
      comments.set(line, { line, text: text.slice(from + 2, to).replace(/\r$/, ''), whole: stripped.slice(start, from).trim() === '' });
    }
  }
  return stripped;
}

interface Token {
  text: string;
  line: number;
}

/** Identifiers (and the keywords among them) of comment-stripped TLA+ or cfg text, with their lines. */
function identifiers(stripped: string): Token[] {
  const out: Token[] = [];
  stripped.split('\n').forEach((l, i) => {
    for (const m of l.matchAll(/[A-Za-z_][A-Za-z0-9_]*/g)) {
      const at = m.index;
      const before = at > 0 ? (l[at - 1] ?? '') : '';
      // `\in`, `\cup`, ... are operators, not identifiers; a digit before means a number like 1e3.
      if (before === '\\' || /[0-9]/.test(before)) continue;
      out.push({ text: m[0], line: i + 1 });
    }
  });
  return out;
}

export interface TlaDefinition {
  name: string;
  line: number;
  /** The `\* check:` line in the comment block right above it, if any. */
  check: { ids: string[]; line: number } | null;
}

export interface TlaModule {
  /** Unit-relative path. */
  rel: string;
  abs: string;
  /** From the `---- MODULE <name> ----` line; null when there is none. */
  name: string | null;
  nameLine: number;
  inCheck: boolean;
  defs: TlaDefinition[];
  /** EXTENDS and INSTANCE targets. */
  imports: { name: string; line: number; how: 'EXTENDS' | 'INSTANCE' }[];
  citations: Citation[];
  /** Malformed `\* req:`, `\* req-none:` or `\* check:` comments, and other findings of the file itself. */
  problems: { req: string; line: number; message: string }[];
  sideEffects: { op: string; line: number }[];
  /** Lines carrying a `\* check:` comment. */
  checkLines: number[];
}

const DEF_RE = /^(?:LOCAL\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*(?:\([^)]*\))?\s*==/;

export function readTlaModule(abs: string, rel: string, inCheck: boolean): TlaModule {
  const text = fs.readFileSync(abs, 'utf8');
  const raw = text.split(/\r?\n/);
  const stripped = stripTla(text);
  const code = stripped.split('\n');
  // The comment conventions are read from real `\*` comments only: not from inside a block
  // comment (commented-out code) or a string literal.
  const comments = lineComments(text);
  const mod: TlaModule = { abs, rel, name: null, nameLine: 1, inCheck, defs: [], imports: [], citations: [], problems: [], sideEffects: [], checkLines: [] };
  for (let i = 0; i < code.length; i++) {
    const m = /^\s*-{4,}\s*MODULE\s+([A-Za-z0-9_]+)\s*-{4,}/.exec(code[i] ?? '');
    if (m) {
      mod.name = m[1] ?? null;
      mod.nameLine = i + 1;
      break;
    }
  }
  const isComment = (line: number): boolean => comments.get(line)?.whole === true;
  for (let i = 0; i < code.length; i++) {
    const m = DEF_RE.exec(code[i] ?? '');
    if (!m) continue;
    let check: TlaDefinition['check'] = null;
    for (let j = i - 1; j >= 0 && isComment(j + 1); j--) {
      const c = /^\s*check:\s*(.*)$/.exec(comments.get(j + 1)?.text ?? '');
      if (c) {
        check = { ids: parseIds(c[1] ?? '').ids, line: j + 1 };
        break;
      }
    }
    mod.defs.push({ name: m[1] ?? '', line: i + 1, check });
  }
  const toks = identifiers(stripped);
  for (let k = 0; k < toks.length; k++) {
    const t = toks[k];
    if (t === undefined) continue;
    // EXTENDS A, B, C (possibly across lines) is read below, from the text.
    if (t.text === 'INSTANCE') {
      const u = toks[k + 1];
      if (u !== undefined) mod.imports.push({ name: u.text, line: u.line, how: 'INSTANCE' });
    } else if (SIDE_EFFECT_OPERATORS.includes(t.text)) mod.sideEffects.push({ op: t.text, line: t.line });
  }
  for (const m of stripped.matchAll(/\bEXTENDS\b(\s*[A-Za-z0-9_]+(?:\s*,\s*[A-Za-z0-9_]+)*)/g)) {
    let at = m.index + 'EXTENDS'.length;
    for (const part of (m[1] ?? '').split(',')) {
      const name = part.trim();
      const off = at + part.indexOf(name);
      mod.imports.push({ name, line: lineAt(stripped, off), how: 'EXTENDS' });
      at += part.length + 1;
    }
  }
  mod.imports.sort((a, b) => a.line - b.line || cmp(a.name, b.name));
  for (const { line, text: comment } of comments.values()) {
    const l = raw[line - 1] ?? '';
    const none = /^\s*req-none:\s*(.*)$/.exec(comment);
    if (none) {
      const { ids, rest } = parseIds(none[1] ?? '');
      const reason = rest.replace(/^[\s—–:-]+/, '').trim();
      if (ids.length === 0) mod.problems.push({ req: 'TLA-7', line, message: `malformed \\* req-none: comment (expected '\\* req-none: <ID> — <why>'): ${l.trim()}` });
      else {
        if (reason === '') mod.problems.push({ req: 'TLA-7', line, message: `\\* req-none: ${ids.join(', ')} has no reason (expected '— <why>')` });
        mod.citations.push({ kind: 'req-none', ids, line, name: '', note: reason });
      }
      continue;
    }
    const req = /^\s*req:\s*(.*)$/.exec(comment);
    if (req) {
      const { ids } = parseIds(req[1] ?? '');
      if (ids.length === 0) mod.problems.push({ req: 'TLA-7', line, message: `malformed \\* req: comment: ${l.trim()}` });
      else mod.citations.push({ kind: 'req', ids, line, name: '', note: '' });
      continue;
    }
    const chk = /^\s*check:\s*(.*)$/.exec(comment);
    if (chk) {
      mod.checkLines.push(line);
      if (parseIds(chk[1] ?? '').ids.length === 0) mod.problems.push({ req: 'TLA-7', line, message: `malformed \\* check: comment: ${l.trim()}` });
    }
  }
  return mod;
}

/** The 1-based line of offset `off` in `text`. */
function lineAt(text: string, off: number): number {
  let n = 1;
  for (let i = 0; i < off && i < text.length; i++) if (text[i] === '\n') n++;
  return n;
}

const CFG_KEYWORDS = [
  'CONSTANT', 'CONSTANTS', 'INIT', 'NEXT', 'SPECIFICATION', 'INVARIANT', 'INVARIANTS', 'PROPERTY', 'PROPERTIES',
  'SYMMETRY', 'VIEW', 'CONSTRAINT', 'CONSTRAINTS', 'ACTION_CONSTRAINT', 'ACTION_CONSTRAINTS', 'CHECK_DEADLOCK', 'POSTCONDITION', 'ALIAS',
];

export interface TlaCfg {
  rel: string;
  abs: string;
  /** File name without .cfg: the cfg's name in check names and trace files. */
  stem: string;
  /** The property module it runs: the stem up to its first dot. */
  module: string;
  specification: { name: string; line: number } | null;
  init: { name: string; line: number } | null;
  next: { name: string; line: number } | null;
  invariants: { name: string; line: number }[];
  properties: { name: string; line: number }[];
  checkDeadlock: boolean | null;
  bound: string | null;
  expects: ({ kind: 'violation'; name: string; line: number } | { kind: 'deadlock'; line: number })[];
  /** `\* check:` IDs of the cfg itself: what its deadlock check verifies. */
  ids: string[];
  /** `\* without: <ID>, ...`: the restrictions (node `restrictions`) this cfg's run does not keep: its expected violation is their broader failure. */
  without: { ids: string[]; line: number }[];
  idsLine: number;
  problems: { req: string; line: number; message: string }[];
  /** The cfg text without comments, INVARIANT, PROPERTY and CHECK_DEADLOCK: what each TLC run's cfg starts from. */
  base: string;
}

export function readTlaCfg(abs: string, rel: string): TlaCfg {
  const text = fs.readFileSync(abs, 'utf8');
  const stem = path.basename(abs, '.cfg');
  const cfg: TlaCfg = {
    rel, abs, stem, module: stem.split('.')[0] ?? stem, specification: null, init: null, next: null, invariants: [], properties: [],
    checkDeadlock: null, bound: null, expects: [], ids: [], idsLine: 0, without: [], problems: [], base: '',
  };
  // Header lines: whole-line `\*` comments (not ones inside a block comment or a string).
  const raw = text.split(/\r?\n/);
  for (const { line, text: comment, whole } of lineComments(text).values()) {
    const l = raw[line - 1] ?? '';
    const h = whole ? /^\s*(bound|expect|check|without):\s*(.*?)\s*$/.exec(comment) : null;
    if (!h) continue;
    const v = h[2] ?? '';
    if (h[1] === 'bound') {
      if (v === '') cfg.problems.push({ req: 'TLA-4', line, message: '\\* bound: is empty: state the bounds the model is checked within' });
      else cfg.bound = cfg.bound === null ? v : `${cfg.bound}; ${v}`;
    } else if (h[1] === 'expect') {
      const m = /^violation\s+([A-Za-z_][A-Za-z0-9_]*)$/.exec(v);
      if (m) cfg.expects.push({ kind: 'violation', name: m[1] ?? '', line });
      else if (v === 'deadlock') cfg.expects.push({ kind: 'deadlock', line });
      else cfg.problems.push({ req: 'TLA-3', line, message: `unknown expectation '${v}' (expected '\\* expect: violation <Property>' or '\\* expect: deadlock')` });
    } else if (h[1] === 'without') {
      const { ids, rest } = parseIds(v);
      if (ids.length === 0 || rest !== '') cfg.problems.push({ req: 'TLA-10', line, message: `malformed \\* without: comment (expected '\\* without: <ID>, <ID>', the restrictions this run does not keep): ${l.trim()}` });
      else cfg.without.push({ ids, line });
    } else {
      const { ids } = parseIds(v);
      if (ids.length === 0) cfg.problems.push({ req: 'TLA-7', line, message: `malformed \\* check: comment: ${l.trim()}` });
      cfg.ids.push(...ids);
      cfg.idsLine = line;
    }
  }
  const stripped = stripTla(text);
  const lines = stripped.split('\n');
  // Sections: a keyword and the tokens up to the next keyword. INVARIANT, PROPERTY and CHECK_DEADLOCK
  // sections are cut out of `base`; each TLC run appends its own.
  const cut: { line: number; from: number; to: number }[] = [];
  const toks: { text: string; line: number; col: number }[] = [];
  lines.forEach((l, i) => {
    for (const m of l.matchAll(/[A-Za-z_][A-Za-z0-9_]*|\S/g)) toks.push({ text: m[0], line: i + 1, col: m.index });
  });
  for (let k = 0; k < toks.length; k++) {
    const t = toks[k];
    if (t === undefined || !CFG_KEYWORDS.includes(t.text)) continue;
    let j = k + 1;
    while (j < toks.length && !CFG_KEYWORDS.includes(toks[j]?.text ?? '')) j++;
    const body = toks.slice(k + 1, j);
    const names = body.filter((b) => /^[A-Za-z_]/.test(b.text));
    const kw = t.text;
    const one = (): { name: string; line: number } | null => {
      const n = names[0];
      if (n === undefined || names.length !== 1 || body.length !== 1) {
        cfg.problems.push({ req: 'TLA-3', line: t.line, message: `${kw} must name exactly one definition` });
        return n === undefined ? null : { name: n.text, line: n.line };
      }
      return { name: n.text, line: n.line };
    };
    if (kw === 'SPECIFICATION') cfg.specification = one();
    else if (kw === 'INIT') cfg.init = one();
    else if (kw === 'NEXT') cfg.next = one();
    else if (kw === 'INVARIANT' || kw === 'INVARIANTS') cfg.invariants.push(...names.map((n) => ({ name: n.text, line: n.line })));
    else if (kw === 'PROPERTY' || kw === 'PROPERTIES') cfg.properties.push(...names.map((n) => ({ name: n.text, line: n.line })));
    else if (kw === 'CHECK_DEADLOCK') {
      const v = body.map((b) => b.text).join(' ');
      if (v === 'TRUE' || v === 'FALSE') cfg.checkDeadlock = v === 'TRUE';
      else cfg.problems.push({ req: 'TLA-3', line: t.line, message: `CHECK_DEADLOCK must be TRUE or FALSE (got '${v}')` });
    }
    if (kw === 'INVARIANT' || kw === 'INVARIANTS' || kw === 'PROPERTY' || kw === 'PROPERTIES' || kw === 'CHECK_DEADLOCK') {
      const last = toks[j - 1] ?? t;
      cut.push({ line: t.line, from: t.col, to: last.line === t.line ? last.col + last.text.length : -1 });
      for (let x = t.line + 1; x <= last.line; x++) cut.push({ line: x, from: 0, to: x === last.line ? last.col + last.text.length : -1 });
    }
    k = j - 1;
  }
  // Comments stay blanked, but string literals (blanked by stripTla) get their text back: TLC
  // must see `CONSTANT Name = "value"` as written.
  const original = text.split('\n');
  const base = lines.map((l, i) => {
    const o = original[i] ?? '';
    let out = '';
    let inStr = false;
    for (let x = 0; x < l.length; x++) {
      const ch = l[x] ?? '';
      if (ch === '"') { inStr = !inStr; out += ch; } else out += inStr ? (o[x] ?? ch) : ch;
    }
    return out;
  });
  for (const c of cut) {
    const l = base[c.line - 1] ?? '';
    const to = c.to < 0 ? l.length : c.to;
    base[c.line - 1] = l.slice(0, c.from) + ' '.repeat(Math.max(0, to - c.from)) + l.slice(to);
  }
  cfg.base = base.map((l) => l.trimEnd()).join('\n').replace(/\n{3,}/g, '\n\n').trim() + '\n';
  return cfg;
}

/** One check of a tla unit: a property of a cfg, or a cfg's deadlock check. */
export interface TlaCheck {
  /** `<cfg>: <Property>` or `<cfg>: deadlock`. */
  name: string;
  cfg: TlaCfg;
  /** The property, or null for the deadlock check. */
  property: string | null;
  kind: 'invariant' | 'property' | 'deadlock';
  /** The run passes iff TLC finds a counterexample (a violation, or a deadlock). */
  expectViolation: boolean;
  ids: string[];
  /** Where it is cited: the property definition's line in check/, or the cfg line. Unit-relative. */
  file: string;
  line: number;
}

export interface TlaUnitInfo {
  id: string;
  dir: string;
  /** Top-level modules: the model. */
  model: TlaModule[];
  /** check/*.tla: the property modules. */
  checks: TlaModule[];
  /** proofs/*.tla: the proof modules. */
  proofs: TlaModule[];
  cfgs: TlaCfg[];
  /** Unit files that are neither (unit-relative). */
  other: string[];
  /** Model modules of the units this one depends on, transitively, with the unit each belongs to. */
  depModel: { unit: string; mod: TlaModule }[];
  /** The checks, in cfg order, properties in the order the cfg lists them, the deadlock check last. */
  list: TlaCheck[];
}

/** Read a tla unit's modules and cfgs, and the model modules of the units it depends on. */
export function readTlaUnit(spec: Spec, id: string): TlaUnitInfo {
  const dir = unitDirOf(spec.root, id);
  const info: TlaUnitInfo = { id, dir, model: [], checks: [], proofs: [], cfgs: [], other: [], depModel: [], list: [] };
  for (const [rel, abs] of [...unitFiles(spec.root, id)].sort((a, b) => cmp(a[0], b[0]))) {
    if (/^[^/]+\.tla$/.test(rel)) info.model.push(readTlaModule(abs, rel, false));
    else if (/^check\/[^/]+\.tla$/.test(rel)) info.checks.push(readTlaModule(abs, rel, true));
    else if (/^check\/[^/]+\.cfg$/.test(rel)) info.cfgs.push(readTlaCfg(abs, rel));
    else if (/^proofs\/[^/]+\.tla$/.test(rel)) info.proofs.push(readTlaModule(abs, rel, false));
    else info.other.push(rel);
  }
  const seen = new Set<string>([id]);
  const walk = (u: string): void => {
    for (const d of spec.nodes.get(u)?.depends ?? []) {
      if (seen.has(d)) continue;
      seen.add(d);
      for (const [rel, abs] of [...unitFiles(spec.root, d)].sort((a, b) => cmp(a[0], b[0]))) {
        if (/^[^/]+\.tla$/.test(rel)) info.depModel.push({ unit: d, mod: readTlaModule(abs, rel, false) });
      }
      walk(d);
    }
  };
  walk(id);
  const findDef = (cfg: TlaCfg, name: string): { mod: TlaModule; def: TlaDefinition } | null => {
    const order = [...info.checks.filter((m) => m.name === cfg.module), ...info.checks.filter((m) => m.name !== cfg.module)];
    for (const mod of order) for (const def of mod.defs) if (def.name === name) return { mod, def };
    return null;
  };
  for (const cfg of info.cfgs) {
    const expected = new Set(cfg.expects.flatMap((e) => (e.kind === 'violation' ? [e.name] : [])));
    for (const [kind, entries] of [['invariant', cfg.invariants], ['property', cfg.properties]] as const) {
      for (const p of entries) {
        const hit = findDef(cfg, p.name);
        info.list.push({
          name: `${cfg.stem}: ${p.name}`,
          cfg,
          property: p.name,
          kind,
          expectViolation: expected.has(p.name),
          ids: hit?.def.check?.ids ?? [],
          file: hit ? hit.mod.rel : cfg.rel,
          line: hit ? hit.def.line : p.line,
        });
      }
    }
    const expectDeadlock = cfg.expects.some((e) => e.kind === 'deadlock');
    if (expectDeadlock || cfg.checkDeadlock === true) {
      const at = cfg.expects.find((e) => e.kind === 'deadlock')?.line ?? 1;
      info.list.push({ name: `${cfg.stem}: deadlock`, cfg, property: null, kind: 'deadlock', expectViolation: expectDeadlock, ids: cfg.ids, file: cfg.rel, line: cfg.idsLine > 0 ? cfg.idsLine : at });
    }
  }
  return info;
}

// ---------------------------------------------------------------------------
// Traceability (analyze) and the TLA-n constraint checks

/** The requirement IDs of the tla constraint this target mechanises, and how. */
export const MECHANISED_TLA: Record<string, string> = {
  'TLA-1': 'unit layout and MODULE names',
  'TLA-2': 'model modules vs check/ and proofs/: imports, \\* check: and \\* proves: comments, properties named in cfgs',
  'TLA-3': 'cfg SPECIFICATION / INIT+NEXT, properties, expectations',
  'TLA-4': 'cfg \\* bound: lines',
  'TLA-5': 'scan of the model for Print, PrintT, Assert, TLCSet',
  'TLA-6': 'EXTENDS and INSTANCE targets',
  'TLA-7': '\\* req:, \\* req-none:, \\* check: and checked-only',
  'TLA-8': 'module-level ASSUME, ASSUMPTION and AXIOM outside the model, OMITTED in proofs/, RECURSIVE in a module a proof module reaches',
  'TLA-9': '\\* proves: against proved, and the names in each cited theorem\'s statement against the \\* check: lines of the properties the cfgs check',
  'TLA-10': 'the model\'s module-level ASSUMEs against restrictions, restrictions against the affects of standing decision records, \\* without: lines in cfgs',
};

/** FileAnalysis records for a tla unit: the model's req comments, and one test citation per check at its property (or cfg) line. */
export function analyzeTlaUnit(spec: Spec, id: string): FileAnalysis[] {
  if (!fs.existsSync(unitDirOf(spec.root, id))) return [];
  const info = readTlaUnit(spec, id);
  const files = new Map<string, FileAnalysis>();
  const fileOf = (rel: string, inCheck: boolean): FileAnalysis => {
    let fa = files.get(rel);
    if (!fa) {
      fa = { abs: path.join(info.dir, rel), rel: `gen/${id}/${rel}`, inCheck, isTest: inCheck, imports: [], findings: [], citations: [], warnings: [] };
      files.set(rel, fa);
    }
    return fa;
  };
  for (const m of [...info.model, ...info.checks, ...info.proofs]) {
    const fa = fileOf(m.rel, m.inCheck);
    for (const c of m.citations) fa.citations.push(c);
  }
  for (const cfg of info.cfgs) fileOf(cfg.rel, true);
  for (const c of info.list) fileOf(c.file, true).citations.push({ kind: 'test', ids: c.ids, line: c.line, name: c.name, note: '' });
  // A proof check: the proof module (implementation) cites the IDs it proves; the check itself is
  // placed at the definition of the property it proves, in check/ (at the theorem when it has none).
  for (const p of proofChecksOf(info)) {
    fileOf(p.module.rel, false).citations.push({ kind: 'req', ids: p.ids, line: p.theorem.proves?.line ?? p.theorem.line, name: '', note: `proves (theorem ${p.theorem.name ?? ''})` });
    const at = proofCheckSite(info, p);
    fileOf(at.rel, at.inCheck).citations.push({ kind: 'test', ids: p.ids, line: at.line, name: p.name, note: '' });
  }
  const out = [...files.values()].sort((a, b) => cmp(a.rel, b.rel));
  for (const fa of out) fa.citations.sort((a, b) => a.line - b.line || cmp(a.name, b.name));
  return out;
}

/** The findings of the TLA-n checks for one unit, by requirement ID, and the warnings. */
export function tlaFindings(spec: Spec, id: string, info: TlaUnitInfo = readTlaUnit(spec, id)): { findings: Map<string, Finding[]>; warnings: Finding[] } {
  const node = spec.nodes.get(id);
  const findings = new Map<string, Finding[]>();
  const warnings: Finding[] = [];
  const g = (rel: string): string => `gen/${id}/${rel}`;
  const add = (req: string, file: string, line: number, message: string): void => {
    findings.set(req, [...(findings.get(req) ?? []), { file, line, message }]);
  };
  const modelNames = new Set(info.model.map((m) => m.name ?? ''));
  const checkNames = new Set(info.checks.map((m) => m.name ?? ''));
  const proofNames = new Set(info.proofs.map((m) => m.name ?? ''));
  const depNames = new Map<string, string>();
  for (const d of info.depModel) if (d.mod.name !== null) depNames.set(d.mod.name, d.unit);
  const directDeps = new Set(node?.depends ?? []);

  // TLA-1: layout, and MODULE names.
  if (info.model.length === 0) add('TLA-1', g(''), 0, 'no model: a tla unit has its model as *.tla at the top level of gen/<id>/');
  for (const rel of info.other) {
    const why = rel.endsWith('.cfg') ? `a cfg belongs in check/ (${rel.startsWith('check/') ? 'not in a subdirectory of it' : rel.startsWith('proofs/') ? 'not in proofs/' : 'the model carries no configuration'})` : 'a tla unit holds only *.tla at its top level, check/*.tla, check/*.cfg and proofs/*.tla (and the tool\'s traces/)';
    add('TLA-1', g(rel), 0, why);
  }
  const allNames = new Map<string, string>();
  for (const m of [...info.model, ...info.checks, ...info.proofs]) {
    const stem = path.basename(m.rel, '.tla');
    if (m.name === null) add('TLA-1', g(m.rel), 1, 'no ---- MODULE <name> ---- line');
    else if (m.name !== stem) add('TLA-1', g(m.rel), m.nameLine, `MODULE ${m.name} is in ${path.basename(m.rel)}: the module name must equal the file name (${stem})`);
    const prev = allNames.get(stem);
    if (prev !== undefined) add('TLA-1', g(m.rel), 1, `module ${stem} is also ${prev}: module names are unique within a unit`);
    allNames.set(stem, g(m.rel));
    const dep = depNames.get(stem);
    if (dep !== undefined) add('TLA-6', g(m.rel), 1, `module ${stem} is also a model module of ${dep}: module names are unique across a unit and its dependencies`);
  }

  // TLA-2: the model is independent of its checks.
  for (const m of info.model) {
    for (const l of m.checkLines) add('TLA-2', g(m.rel), l, '\\* check: in the model: properties are declared in check/, not by the model');
    for (const imp of m.imports) if (checkNames.has(imp.name)) add('TLA-2', g(m.rel), imp.line, `${imp.how} ${imp.name}, a module of check/: the model imports nothing from its checks`);
    for (const imp of m.imports) if (proofNames.has(imp.name)) add('TLA-2', g(m.rel), imp.line, `${imp.how} ${imp.name}, a proof module of proofs/: the model imports nothing from its checks or proofs`);
    for (const p of structureOf(m).provesLines) add('TLA-2', g(m.rel), p.line, '\\* proves: in the model: theorems that prove a guarantee are in proofs/, not in the model');
  }
  const checkDefs = new Set(info.checks.flatMap((m) => m.defs.map((d) => d.name)));
  const modelDefs = new Map<string, string>();
  for (const m of [...info.model, ...info.depModel.map((d) => d.mod)]) for (const d of m.defs) if (!modelDefs.has(d.name)) modelDefs.set(d.name, m.name ?? m.rel);
  for (const cfg of info.cfgs) {
    for (const p of [...cfg.invariants, ...cfg.properties]) {
      if (!checkDefs.has(p.name) && modelDefs.has(p.name)) add('TLA-2', g(cfg.rel), p.line, `${p.name} is defined in the model (${modelDefs.get(p.name) ?? ''}): a checked property is defined in check/, from the node's Contract`);
    }
  }

  // TLA-3: what each cfg runs.
  for (const cfg of info.cfgs) {
    for (const p of cfg.problems) add(p.req, g(cfg.rel), p.line, p.message);
    if (!checkNames.has(cfg.module)) add('TLA-3', g(cfg.rel), 1, `runs module ${cfg.module} (the cfg name up to its first dot), which is not a module of check/`);
    const fromModel = (x: { name: string; line: number } | null, what: string): void => {
      if (x === null) return;
      if (!modelDefs.has(x.name)) add('TLA-3', g(cfg.rel), x.line, `${what} ${x.name} is not defined by the model${checkDefs.has(x.name) ? ' (it is defined in check/; the behaviour checked is the model\'s)' : ''}`);
    };
    if (cfg.specification !== null && (cfg.init !== null || cfg.next !== null)) add('TLA-3', g(cfg.rel), cfg.specification.line, 'names both SPECIFICATION and INIT/NEXT');
    else if (cfg.specification === null && (cfg.init === null || cfg.next === null)) add('TLA-3', g(cfg.rel), 1, 'names neither SPECIFICATION nor both INIT and NEXT');
    fromModel(cfg.specification, 'SPECIFICATION');
    fromModel(cfg.init, 'INIT');
    fromModel(cfg.next, 'NEXT');
    if (cfg.invariants.length + cfg.properties.length === 0) add('TLA-3', g(cfg.rel), 1, 'names no INVARIANT or PROPERTY: a cfg checks at least one property');
    const listed = new Set([...cfg.invariants, ...cfg.properties].map((p) => p.name));
    for (const e of cfg.expects) {
      if (e.kind === 'violation' && !listed.has(e.name)) add('TLA-3', g(cfg.rel), e.line, `expects a violation of ${e.name}, which the cfg does not list as an INVARIANT or PROPERTY`);
      if (e.kind === 'deadlock' && cfg.checkDeadlock === false) add('TLA-3', g(cfg.rel), e.line, 'expects a deadlock, but says CHECK_DEADLOCK FALSE');
    }
    // TLA-4
    if (cfg.bound === null && !cfg.problems.some((p) => p.req === 'TLA-4')) add('TLA-4', g(cfg.rel), 1, 'no \\* bound: line: state the bounds the model is checked within (they are echoed in every report)');
  }

  // TLA-5: no side effects in the model.
  for (const m of info.model) for (const s of m.sideEffects) add('TLA-5', g(m.rel), s.line, `uses ${s.op}: the model has no side effects or run-time assertions (properties go in check/)`);

  // TLA-6: what modules may import.
  for (const m of [...info.model, ...info.checks, ...info.proofs]) {
    const isProof = info.proofs.includes(m);
    for (const imp of m.imports) {
      const n = imp.name;
      if (STANDARD_MODULES.includes(n) || modelNames.has(n)) continue;
      if (m.inCheck && checkNames.has(n)) continue;
      if (isProof && (checkNames.has(n) || proofNames.has(n) || proofImportAllowed(n))) continue;
      const du = depNames.get(n);
      if (du !== undefined && directDeps.has(du)) continue;
      if (!m.inCheck && !isProof && (checkNames.has(n) || proofNames.has(n))) continue; // reported under TLA-2
      if (m.inCheck && proofNames.has(n)) {
        add('TLA-6', g(m.rel), imp.line, `${imp.how} ${n}, a proof module: a property module does not depend on the proofs (they depend on it)`);
        continue;
      }
      add('TLA-6', g(m.rel), imp.line, du !== undefined
        ? `${imp.how} ${n}, a model module of ${du}, which is not in depends`
        : isProof
          ? `${imp.how} ${n}: not a standard or proof-library module (TLAPS, NaturalsInduction, SequenceTheorems, ...), a model module of this unit, a module of check/ or proofs/, or one of a unit in depends`
          : `${imp.how} ${n}: not a standard module, a model module of this unit, ${m.inCheck ? 'a module of check/, ' : ''}or one of a unit in depends`);
    }
  }

  // TLA-7: traceability.
  const cited = new Set<string>();
  for (const m of [...info.model, ...info.checks, ...info.proofs]) {
    for (const p of m.problems) add(p.req, g(m.rel), p.line, p.message);
    for (const c of m.citations) {
      for (const x of c.ids) if (!spec.requirements.has(x)) add('TLA-7', g(m.rel), c.line, `\\* ${c.kind}: cites ${x}, which does not exist in the spec`);
      if (m.inCheck) add('TLA-7', g(m.rel), c.line, `\\* ${c.kind}: in check/: checks cite what they verify with \\* check: above the property`);
      else if (info.proofs.includes(m)) add('TLA-7', g(m.rel), c.line, `\\* ${c.kind}: in proofs/: the model cites the rules; a proof module cites the guarantees it proves with \\* proves:`);
      else for (const x of c.ids) cited.add(x);
    }
  }
  const checkedOnly = new Set(node !== undefined ? checkedOnlyOf(node) : []);
  const verified = new Set<string>();
  for (const c of info.list) {
    for (const x of c.ids) {
      verified.add(x);
      if (!spec.requirements.has(x)) add('TLA-7', g(c.file), c.line, `${c.name} cites ${x}, which does not exist in the spec`);
    }
    if (c.kind !== 'deadlock' && c.ids.length === 0) {
      const defined = c.file !== c.cfg.rel;
      add('TLA-7', g(c.file), c.line, defined
        ? `${c.property ?? ''} (checked by ${c.cfg.stem}) has no \\* check: <IDs> comment line right above its definition`
        : `${c.property ?? ''} (named in ${c.cfg.stem}) is not defined in check/`);
    }
    if (c.kind === 'deadlock' && c.ids.length === 0) warnings.push({ file: g(c.cfg.rel), line: c.line, message: `${c.name} cites no requirement (add '\\* check: <IDs>' to the cfg)` });
  }
  for (const r of node?.requirements ?? []) {
    if (checkedOnly.has(r.id)) {
      if (cited.has(r.id)) add('TLA-7', r.file, r.line, `${r.id} is checked-only, yet the model cites it: a guarantee the checks verify is not built into the model`);
      if (!verified.has(r.id)) add('TLA-7', r.file, r.line, `${r.id} is checked-only, and no check cites it (\\* check: ${r.id} above a property named in a cfg)`);
    } else if (!cited.has(r.id)) add('TLA-7', r.file, r.line, `no \\* req: ${r.id} in the model (gen/${id}/*.tla) and no \\* req-none:, and it is not declared checked-only in the node`);
  }
  for (const m of info.proofs) for (const l of m.checkLines) add('TLA-7', g(m.rel), l, '\\* check: in proofs/: properties are defined, with \\* check:, in the property modules of check/; a proof module cites with \\* proves:');

  // TLA-8, TLA-9 and TLA-10: proofs and their restrictions.
  proofFindings(spec, id, info, add);
  for (const w of restrictionWarnings(spec, id, info)) warnings.push(w);
  return { findings, warnings };
}

// ---------------------------------------------------------------------------
// TLC output, values and traces

/** A TLA+ value as JSON: sets as { "$set": [sorted] }, functions and records as objects, sequences as arrays, model values as strings. */
export type TlaJson = null | boolean | number | string | TlaJson[] | { [k: string]: TlaJson };

/** One state of a trace: the action that led to it (null for the initial state) and the variables. */
export interface TlaState {
  action: string | null;
  vars: Record<string, TlaJson>;
  /** On the last element of a lasso: the (0-based) index of the state the behaviour returns to, whose variables it repeats. */
  backTo?: number;
}

const canon = (v: TlaJson): string => JSON.stringify(v);

/** The order of set elements: numbers numerically, then strings, then everything else by its JSON. */
export function compareTlaJson(a: TlaJson, b: TlaJson): number {
  const rank = (v: TlaJson): number => (typeof v === 'number' ? 0 : typeof v === 'string' ? 1 : typeof v === 'boolean' ? 2 : 3);
  const ra = rank(a);
  const rb = rank(b);
  if (ra !== rb) return ra - rb;
  if (typeof a === 'number' && typeof b === 'number') return a - b;
  if (typeof a === 'string' && typeof b === 'string') return cmp(a, b);
  return cmp(canon(a), canon(b));
}

/** The key a function's domain element becomes in a JSON object. */
const keyOf = (k: TlaJson): string => (typeof k === 'string' ? k : typeof k === 'number' ? String(k) : typeof k === 'boolean' ? (k ? 'TRUE' : 'FALSE') : canon(k));

/** Parse a value as TLC prints it: integers, strings, TRUE/FALSE, model values, <<...>>, {...}, a..b, [f |-> v], (k :> v @@ ...). */
export function parseTlcValue(text: string): TlaJson {
  let i = 0;
  const s = text;
  const ws = (): void => {
    while (i < s.length && /\s/.test(s[i] ?? '')) i++;
  };
  const fail = (what: string): never => {
    throw new Error(`cannot read TLC value at ${i}: ${what} in ${firstLine(s.replace(/\s+/g, ' '), 120)}`);
  };
  const eat = (t: string): boolean => {
    ws();
    if (s.startsWith(t, i)) {
      i += t.length;
      return true;
    }
    return false;
  };
  const expect = (t: string): void => {
    if (!eat(t)) fail(`expected '${t}'`);
  };
  const list = (close: string): TlaJson[] => {
    const out: TlaJson[] = [];
    ws();
    if (eat(close)) return out;
    for (;;) {
      out.push(value());
      if (eat(close)) return out;
      expect(',');
    }
  };
  const primary = (): TlaJson => {
    ws();
    const c = s[i] ?? '';
    if (s.startsWith('<<', i)) {
      i += 2;
      return list('>>');
    }
    if (c === '{') {
      i++;
      const xs = list('}');
      const uniq = new Map<string, TlaJson>();
      for (const x of xs) uniq.set(canon(x), x);
      return { $set: [...uniq.values()].sort(compareTlaJson) };
    }
    if (c === '[') {
      i++;
      const o: { [k: string]: TlaJson } = {};
      if (eat(']')) return o;
      for (;;) {
        ws();
        const m = /^[A-Za-z_][A-Za-z0-9_]*/.exec(s.slice(i));
        if (!m) fail('expected a record field');
        const k = m?.[0] ?? '';
        i += k.length;
        expect('|->');
        o[k] = value();
        if (eat(']')) return o;
        expect(',');
      }
    }
    if (c === '(') {
      i++;
      const o: { [k: string]: TlaJson } = {};
      for (;;) {
        const k = value();
        expect(':>');
        o[keyOf(k)] = value();
        if (eat(')')) return o;
        expect('@@');
      }
    }
    if (c === '"') {
      i++;
      let str = '';
      while (i < s.length && s[i] !== '"') {
        if (s[i] === '\\') {
          const e = s[i + 1] ?? '';
          str += e === 'n' ? '\n' : e === 't' ? '\t' : e === 'r' ? '\r' : e === 'f' ? '\f' : e;
          i += 2;
        } else str += s[i++] ?? '';
      }
      if (s[i] !== '"') fail('unterminated string');
      i++;
      return str;
    }
    const num = /^-?[0-9]+/.exec(s.slice(i));
    if (num) {
      i += num[0].length;
      const n = Number(num[0]);
      return Number.isSafeInteger(n) ? n : num[0];
    }
    const id = /^[A-Za-z_][A-Za-z0-9_]*/.exec(s.slice(i));
    if (id) {
      i += id[0].length;
      if (id[0] === 'TRUE') return true;
      if (id[0] === 'FALSE') return false;
      return id[0];
    }
    return fail('unexpected character');
  };
  const value = (): TlaJson => {
    const a = primary();
    if (eat('..')) {
      const b = primary();
      if (typeof a !== 'number' || typeof b !== 'number') fail('an interval needs integer bounds');
      const lo = Number(a);
      const hi = Number(b);
      if (hi - lo > 100000) fail('interval too large');
      const out: number[] = [];
      for (let x = lo; x <= hi; x++) out.push(x);
      return { $set: out };
    }
    return a;
  };
  const v = value();
  ws();
  if (i !== s.length) fail('trailing text');
  return v;
}

/** The variables of a state as TLC prints them: `/\ x = v` lines (or `x = v` for a single variable), values possibly spanning lines. */
export function parseTlcState(lines: string[]): Record<string, TlaJson> {
  const vars: Record<string, string> = {};
  let cur: string | null = null;
  for (const l of lines) {
    const m = /^(?:\/\\ )?([A-Za-z_][A-Za-z0-9_]*) = (.*)$/.exec(l);
    if (m && !/^\s/.test(l)) {
      cur = m[1] ?? '';
      vars[cur] = m[2] ?? '';
    } else if (cur !== null && l.trim() !== '') vars[cur] = `${vars[cur] ?? ''}\n${l}`;
  }
  const out: Record<string, TlaJson> = {};
  for (const [k, v] of Object.entries(vars).sort((a, b) => cmp(a[0], b[0]))) {
    try {
      out[k] = parseTlcValue(v);
    } catch {
      out[k] = { $text: v.trim() };
    }
  }
  return out;
}

interface TlcMessage {
  code: number;
  cls: number;
  body: string;
}

/** The messages of TLC's -tool output, and the lines outside any message. */
export function tlcMessages(output: string): { messages: TlcMessage[]; stray: string[] } {
  const messages: TlcMessage[] = [];
  const stray: string[] = [];
  let cur: { code: number; cls: number; lines: string[] } | null = null;
  for (const l of output.split(/\r?\n/)) {
    const start = /^@!@!@STARTMSG (\d+):(\d+) @!@!@$/.exec(l);
    if (start) {
      if (cur) messages.push({ code: cur.code, cls: cur.cls, body: cur.lines.join('\n').trim() });
      cur = { code: Number(start[1]), cls: Number(start[2]), lines: [] };
      continue;
    }
    if (/^@!@!@ENDMSG \d+ @!@!@$/.test(l)) {
      if (cur) messages.push({ code: cur.code, cls: cur.cls, body: cur.lines.join('\n').trim() });
      cur = null;
      continue;
    }
    if (cur) cur.lines.push(l);
    else if (!/^Picked up /.test(l)) stray.push(l);
  }
  if (cur) messages.push({ code: cur.code, cls: cur.cls, body: cur.lines.join('\n').trim() });
  return { messages, stray };
}

const ACTION_RE = /^<([A-Za-z_][A-Za-z0-9_]*)(?:\([^)]*\))?(?: line \d+.*)?>$/;

/** The trace of a TLC run's counterexample, from its state messages (2217 states, 2218 stuttering, 2122 back to state). */
export function tlcTrace(messages: TlcMessage[]): TlaState[] {
  const states: TlaState[] = [];
  for (const m of messages) {
    if (m.code !== 2217 && m.code !== 2218 && m.code !== 2122) continue;
    const lines = m.body.split('\n');
    const head = lines[0] ?? '';
    if (m.code === 2218) {
      const last = states[states.length - 1];
      if (last) states.push({ action: 'Stuttering', vars: last.vars, backTo: states.length - 1 });
      continue;
    }
    if (m.code === 2122) {
      const b = /^(\d+): Back to state: (.*)$/.exec(head);
      const k = Number(b?.[1] ?? '1') - 1;
      const a = ACTION_RE.exec((b?.[2] ?? '').trim());
      const to = states[k];
      if (to) states.push({ action: a?.[1] ?? (b?.[2] ?? '').trim(), vars: to.vars, backTo: k });
      continue;
    }
    const h = /^\d+: (.*)$/.exec(head);
    const label = (h?.[1] ?? '').trim();
    const action = label === '<Initial predicate>' ? null : (ACTION_RE.exec(label)?.[1] ?? label.replace(/^<|>$/g, ''));
    states.push({ action, vars: parseTlcState(lines.slice(1)) });
  }
  return states;
}

/** What one TLC run found. */
export interface TlcOutcome {
  kind: 'ok' | 'violation' | 'temporal' | 'deadlock' | 'error';
  /** The violated invariant or action property (kind violation). */
  name: string | null;
  trace: TlaState[];
  error: string;
  generated: number | null;
  distinct: number | null;
  depth: number | null;
  version: string;
}

/** Classify a TLC run from its -tool output. */
export function interpretTlc(output: string, status: number | null, timedOut: boolean, startError: string, timeoutMs: number): TlcOutcome {
  const { messages, stray } = tlcMessages(output);
  const res: TlcOutcome = { kind: 'ok', name: null, trace: [], error: '', generated: null, distinct: null, depth: null, version: '' };
  for (const m of messages) {
    if (m.code === 2199) {
      const s = /^(\d+) states generated, (\d+) distinct states found/.exec(m.body);
      if (s) {
        res.generated = Number(s[1]);
        res.distinct = Number(s[2]);
      }
    } else if (m.code === 2194) {
      const d = /depth of the complete state graph search is (\d+)/.exec(m.body);
      if (d) res.depth = Number(d[1]);
    } else if (m.code === 2262) res.version = (/^TLC2 Version (\S+)/.exec(m.body)?.[1] ?? '');
    else if (m.code === 2190 && res.generated === null) {
      const s = /: (\d+) distinct states? generated/.exec(m.body);
      if (s) res.distinct = Number(s[1]);
    }
  }
  if (startError !== '') return { ...res, kind: 'error', error: `could not start java: ${startError}` };
  if (timedOut) return { ...res, kind: 'error', error: `timed out after ${Math.round(timeoutMs / 1000)} s (TLC's process group was killed)` };
  // The first error message decides; a violation's own messages are not errors.
  for (let k = 0; k < messages.length; k++) {
    const m = messages[k];
    if (m === undefined || (m.cls !== 1 && m.cls !== 2)) continue;
    const named = /^(?:Invariant|Action property|Property) ([A-Za-z_][A-Za-z0-9_]*) is violated/.exec(m.body);
    if (named) {
      const trace = m.code === 2107 || /by the initial state/.test(m.body) ? [{ action: null, vars: parseTlcState(m.body.split('\n').slice(1)) }] : tlcTrace(messages.slice(k + 1));
      return { ...res, kind: 'violation', name: named[1] ?? '', trace };
    }
    if (m.code === 2116 || /^Temporal properties were violated/.test(m.body)) return { ...res, kind: 'temporal', trace: tlcTrace(messages.slice(k + 1)) };
    if (m.code === 2114 || /^Deadlock reached/.test(m.body)) return { ...res, kind: 'deadlock', trace: tlcTrace(messages.slice(k + 1)) };
    // Any other error: its text, or the text of the message after it (TLC's general error 1000 has none).
    const text = [m, ...messages.slice(k + 1, k + 3)].map((x) => x.body.split('\n').find((l) => l.trim() !== '') ?? '').find((x) => x !== '') ?? '';
    const sany = stray.filter((l) => l.trim() !== '' && !/^(Parsing file|Semantic processing of module)/.test(l)).slice(0, 6).join(' ').replace(/\s+/g, ' ').trim();
    return { ...res, kind: 'error', error: firstLine(`TLC: ${text || `error ${m.code}`}${m.code === 3002 && sany !== '' ? ` ${sany}` : ''}`, 300) };
  }
  if (status !== 0) {
    const tail = stray.filter((l) => l.trim() !== '').slice(-3).join(' ');
    return { ...res, kind: 'error', error: firstLine(`TLC exited with status ${String(status)}${tail !== '' ? `: ${tail}` : ''}`, 300) };
  }
  if (!messages.some((m) => m.code === 2193)) return { ...res, kind: 'error', error: 'TLC did not report that model checking completed' };
  return res;
}

/** The first error SANY reports for a module, or null when it parses. */
export function sanyError(output: string, status: number | null, timedOut: boolean, startError: string): string | null {
  if (startError !== '') return `could not start java: ${startError}`;
  if (timedOut) return 'SANY timed out';
  const lines = output.split(/\r?\n/).filter((l) => !/^Picked up /.test(l));
  const at = lines.findIndex((l) => /^\*\*\*Parse Error\*\*\*|^Semantic errors:|^Fatal errors|^Could not parse|^\*\*\* Errors:|Lexical error/.test(l));
  if (at < 0) return status === 0 ? null : `SANY exited with status ${String(status)}`;
  const rest = lines.slice(at).map((l) => l.trim()).filter((l) => l !== '' && !/^\*\*\* Errors: \d+$/.test(l) && l !== 'Semantic errors:' && l !== '***Parse Error***');
  const where = rest.find((l) => /^line \d+, col \d+/.test(l)) ?? '';
  const what = rest.find((l) => l !== where && !/^Residual stack trace/.test(l)) ?? '';
  return firstLine(`${what}${where !== '' && where !== what ? ` (${where})` : ''}`.trim() || 'SANY reported an error', 300);
}

// ---------------------------------------------------------------------------
// Running a unit's checks

/** The result of one check of a tla unit. */
export interface TlaCheckResult {
  name: string;
  /** The cfg's name; '' for a proof check. */
  cfg: string;
  property: string | null;
  kind: TlaCheck['kind'] | 'proof';
  expectViolation: boolean;
  ids: string[];
  file: string;
  line: number;
  /** pass; violated (an unexpected counterexample, or an expected one that TLC did not find); errored. */
  outcome: 'pass' | 'violated' | 'errored';
  /** What happened, one line. */
  detail: string;
  /** The counterexample found (expected or not), unit-relative; null when none. */
  trace: string | null;
  diagram: string | null;
  generated: number | null;
  distinct: number | null;
  depth: number | null;
  ms: number;
  bound: string | null;
  /** The file the check runs, unit-relative: its cfg, or its proof module. */
  source: string;
  /** A proof check's theorem, statement and obligations; null for a TLC check. */
  proof: { module: string; theorem: string; statement: string; proved: number | null; trivial: number | null; failed: number | null; lines: string[]; definitions: { name: string; file: string; line: number; text: string }[] } | null;
}

interface RunState {
  check: TlaCheck;
  result: TlaCheckResult | null;
  /** Run in a job of its own (a temporal property, once a run with several could not tell which one TLC refuted). */
  alone: boolean;
  traceData: TlaState[] | null;
}

/** Run a tla unit's checks: SANY on every module, then TLC on every cfg; write traces/ and its diagrams. */
export function runTlaChecks(spec: Spec, id: string): TlaRun {
  const { root } = spec;
  const info = readTlaUnit(spec, id);
  const files = info.cfgs.map((c) => `gen/${id}/${c.rel}`);
  const notRun = (message: string): TlaRun => ({ tests: { ok: false, files, tests: 0, pass: 0, fail: 0, output: message, message, runner: 'tlc' }, failures: [] });
  if (info.cfgs.length === 0) return notRun('no check/*.cfg files');
  const tools = resolveTools(spec);
  if ('error' in tools) return notRun(`could not run tests: ${tools.error}`);
  const c = tlaConfigOf(spec);
  const timeoutMs = c.timeoutSeconds * 1000;
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'specgraph-tla-'));
  try {
    // One flat directory: the dependencies' models, the model, the property modules.
    for (const m of [...info.depModel.map((d) => d.mod), ...info.model, ...info.checks, ...info.proofs]) fs.copyFileSync(m.abs, path.join(work, path.basename(m.rel)));
    // Each JVM gets a temporary directory of its own: TLC unpacks the standard modules into it, and
    // JVMs sharing one race on those files.
    let jvm = 0;
    const java = (cls: string, args: string[], cwd = work): BatchJob => {
      const tmp = path.join(work, `jvm-${++jvm}`);
      fs.mkdirSync(tmp);
      return { cwd, command: tools.java, args: [...tools.javaOptions, `-Djava.io.tmpdir=${tmp}`, '-cp', tools.jar, cls, ...args], timeoutMs };
    };
    // SANY on every module of the unit.
    const mods = [...info.model, ...info.checks];
    const parsed = runSupervisedBatch(mods.map((m) => java('tla2sany.SANY', [path.basename(m.rel)])), c.jobs);
    const parseError = new Map<string, string>();
    mods.forEach((m, k) => {
      const r = parsed[k];
      const e = r ? sanyError(r.output, r.status, r.timedOut, r.error) : 'not run';
      if (e !== null) parseError.set(path.basename(m.rel, '.tla'), `${m.rel} does not parse: ${e}`);
    });
    const modelError = info.model.map((m) => parseError.get(path.basename(m.rel, '.tla'))).find((x) => x !== undefined);
    const states: RunState[] = info.list.map((check) => ({ check, result: null, alone: false, traceData: null }));
    const settle = (st: RunState, outcome: TlaCheckResult['outcome'], detail: string, o: { r?: BatchResult; t?: TlcOutcome; trace?: TlaState[] } = {}): void => {
      st.result = {
        name: st.check.name,
        cfg: st.check.cfg.stem,
        property: st.check.property,
        kind: st.check.kind,
        expectViolation: st.check.expectViolation,
        ids: st.check.ids,
        file: `gen/${id}/${st.check.file}`,
        line: st.check.line,
        outcome,
        detail,
        trace: null,
        diagram: null,
        generated: o.t?.generated ?? null,
        distinct: o.t?.distinct ?? null,
        depth: o.t?.depth ?? (o.trace !== undefined && o.trace.length > 0 ? o.trace.filter((s) => s.backTo === undefined).length : null),
        ms: o.r?.ms ?? 0,
        bound: st.check.cfg.bound,
        source: st.check.cfg.rel,
        proof: null,
      };
      if (o.trace !== undefined && o.trace.length > 0) st.traceData = o.trace;
    };
    // Checks that cannot run: the model or their module does not parse, the cfg is unusable.
    for (const st of states) {
      const cfg = st.check.cfg;
      const why = modelError ?? parseError.get(cfg.module) ?? (!info.checks.some((m) => m.name === cfg.module) ? `module ${cfg.module} (the cfg name up to its first dot) is not in check/` : undefined);
      if (why !== undefined) settle(st, 'errored', why);
    }
    // Rounds of TLC runs: each run checks the cfg's properties still open; a violation settles one
    // property and the rest run again without it.
    let version = '';
    let jobNo = 0;
    for (let round = 0; round < 64; round++) {
      const jobs: { cfg: TlaCfg; members: RunState[]; deadlock: RunState | null; job: BatchJob }[] = [];
      for (const cfg of info.cfgs) {
        const open = states.filter((s) => s.check.cfg === cfg && s.result === null);
        if (open.length === 0) continue;
        const props = open.filter((s) => s.check.kind !== 'deadlock');
        const deadlock = open.find((s) => s.check.kind === 'deadlock') ?? null;
        const groups: RunState[][] = [];
        const alone = props.filter((s) => s.alone);
        const together = props.filter((s) => !s.alone);
        if (together.length > 0 || (deadlock !== null && alone.length === 0)) groups.push(together);
        for (const s of alone) groups.push([s]);
        groups.forEach((members, gi) => {
          const withDeadlock = gi === 0 ? deadlock : null;
          const name = `job-${++jobNo}`;
          const text = [
            cfg.base.trimEnd(),
            ...members.filter((m) => m.check.kind === 'invariant').map((m) => `INVARIANT ${m.check.property ?? ''}`),
            ...members.filter((m) => m.check.kind === 'property').map((m) => `PROPERTY ${m.check.property ?? ''}`),
            '',
          ].join('\n');
          fs.writeFileSync(path.join(work, `${name}.cfg`), text);
          const meta = path.join(work, `${name}.meta`);
          const args = ['-tool', '-config', `${name}.cfg`, '-workers', String(c.workers), '-metadir', meta, ...(withDeadlock === null ? ['-deadlock'] : []), cfg.module];
          jobs.push({ cfg, members, deadlock: withDeadlock, job: java('tlc2.TLC', args) });
        });
      }
      if (jobs.length === 0) break;
      const results = runSupervisedBatch(jobs.map((j) => j.job), c.jobs);
      jobs.forEach((j, k) => {
        const r = results[k] ?? { status: null, timedOut: false, output: '', error: 'not run', ms: 0 };
        const t = interpretTlc(r.output, r.status, r.timedOut, r.error, timeoutMs);
        if (t.version !== '') version = t.version;
        const all = [...j.members, ...(j.deadlock ? [j.deadlock] : [])];
        const holds = (st: RunState): void => {
          if (st.check.expectViolation) {
            settle(st, 'violated', st.check.kind === 'deadlock' ? 'expected a deadlock; TLC reached none within the bound' : `expected a counterexample to ${st.check.property ?? ''}; TLC found none within the bound`, { r, t });
          } else settle(st, 'pass', st.check.kind === 'deadlock' ? 'no deadlock' : 'holds', { r, t });
        };
        const refuted = (st: RunState): void => {
          if (st.check.expectViolation) settle(st, 'pass', st.check.kind === 'deadlock' ? 'expected deadlock reached' : 'expected violation found', { r, t, trace: t.trace });
          else settle(st, 'violated', st.check.kind === 'deadlock' ? 'deadlock reached' : 'violated', { r, t, trace: t.trace });
        };
        if (t.kind === 'error') for (const st of all) settle(st, 'errored', t.error, { r, t });
        else if (t.kind === 'ok') for (const st of all) holds(st);
        else if (t.kind === 'violation') {
          const hit = j.members.find((m) => m.check.property === t.name);
          if (hit) refuted(hit);
          else for (const st of all) settle(st, 'errored', `TLC reported a violation of ${t.name ?? '?'}, which this run did not check`, { r, t });
        } else if (t.kind === 'deadlock') {
          if (j.deadlock) refuted(j.deadlock);
          else for (const st of all) settle(st, 'errored', 'TLC reported a deadlock although deadlock checking was off', { r, t });
        } else {
          // A temporal property was refuted; TLC does not say which.
          const temporal = j.members.filter((m) => m.check.kind === 'property');
          const only = temporal.length === 1 ? temporal[0] : undefined;
          if (only) refuted(only);
          else if (temporal.length === 0) for (const st of all) settle(st, 'errored', 'TLC reported a temporal violation, but this run checked no PROPERTY', { r, t });
          else for (const m of temporal) m.alone = true;
        }
      });
    }
    for (const st of states) if (st.result === null) settle(st, 'errored', 'not settled after the maximum number of TLC runs');
    // Evidence: every counterexample found, expected or not, and its diagram.
    const node = spec.nodes.get(id);
    const tracesDir = path.join(info.dir, 'traces');
    const keep = new Set<string>();
    const writeIfChanged = (abs: string, content: string): void => {
      if (fs.existsSync(abs) && fs.readFileSync(abs, 'utf8') === content) return;
      fs.mkdirSync(path.dirname(abs), { recursive: true });
      fs.writeFileSync(abs, content);
    };
    for (const st of states) {
      if (st.traceData === null || st.result === null) continue;
      const base = `${st.check.cfg.stem}.${st.check.property ?? 'deadlock'}`;
      writeIfChanged(path.join(tracesDir, `${base}.json`), JSON.stringify(st.traceData, null, 2) + '\n');
      keep.add(`${base}.json`);
      st.result.trace = `traces/${base}.json`;
      const svg = diagramOf(id, st.check.cfg.stem, st.check.property ?? 'deadlock', st.traceData, diagramOf_(node), st.check.cfg.bound, st.check.expectViolation);
      if (typeof svg === 'string') {
        writeIfChanged(path.join(tracesDir, `${base}.svg`), svg);
        keep.add(`${base}.svg`);
        st.result.diagram = `traces/${base}.svg`;
      }
    }
    if (fs.existsSync(tracesDir)) {
      for (const f of fs.readdirSync(tracesDir)) if (/\.(json|svg)$/.test(f) && !keep.has(f)) fs.rmSync(path.join(tracesDir, f), { force: true });
      if (fs.readdirSync(tracesDir).length === 0) fs.rmSync(tracesDir, { recursive: true, force: true });
    }
    // Proofs: every proof module, from scratch, in the same directory.
    const proofs = runProofChecks(spec, id, info, work);
    const proofResults: TlaCheckResult[] = (proofs?.results ?? []).map((p) => ({
      name: p.check.name,
      cfg: '',
      property: p.check.theorem.name,
      kind: 'proof',
      expectViolation: false,
      ids: p.check.ids,
      file: `gen/${id}/${proofCheckSite(info, p.check).rel}`,
      line: proofCheckSite(info, p.check).line,
      outcome: p.outcome,
      detail: p.detail,
      trace: null,
      diagram: null,
      generated: null,
      distinct: null,
      depth: null,
      ms: p.ms,
      bound: null,
      source: proofCheckSite(info, p.check).rel,
      proof: { module: p.check.module.name ?? path.basename(p.check.module.rel, '.tla'), theorem: p.check.theorem.name ?? '', statement: p.check.theorem.statement, proved: p.proved, trivial: p.trivial, failed: p.failed, lines: p.lines, definitions: p.definitions },
    }));
    const restrictions = node !== undefined && provedOf(node).length > 0 ? restrictionsInfo(spec, id, info) : null;
    return assemble(id, files, [...states.flatMap((s) => (s.result ? [s.result] : [])), ...proofResults], version, proofs, restrictions);
  } finally {
    fs.rmSync(work, { recursive: true, force: true });
  }
}

/** The tla target's run of a unit's checks, as the core reads it: one result per check (a violation is an assertion failure). */
export function tlaChecksRun(spec: Spec, id: string): ChecksRun {
  const { tests } = runTlaChecks(spec, id);
  const details = tests.details;
  const results: CheckResult[] = [];
  for (const d of details ?? []) {
    const name = typeof d['name'] === 'string' ? d['name'] : '';
    const source = typeof d['source'] === 'string' ? d['source'] : '';
    const ids = Array.isArray(d['ids']) ? d['ids'].map(String).sort(cmp) : [];
    const detail = typeof d['detail'] === 'string' ? d['detail'] : '';
    const outcome = d['outcome'] === 'pass' ? 'pass' : d['outcome'] === 'violated' ? 'assertion' : 'errored';
    results.push({ name, file: `gen/${id}/${source}`, ids, outcome, error: outcome === 'errored' ? firstLine(detail, 200) : '' });
  }
  return {
    results,
    // A run that could not start has no per-check records.
    ok: details !== undefined,
    stopped: details === undefined ? tests.message : null,
    message: tests.message,
    files: tests.files,
    counts: { tests: tests.tests, pass: tests.pass, fail: tests.fail },
    output: tests.output,
    failed: tests.output.split('\n').filter((x) => /^\s*not ok /.test(x)).map((x) => x.trim()),
    ...(tests.report !== undefined ? { report: tests.report } : {}),
    ...(details !== undefined ? { details } : {}),
  };
}

const secs = (ms: number): string => `${(ms / 1000).toFixed(1)} s`;

/** The TestRun and classified failures of a tla unit's check results. */
function assemble(id: string, files: string[], results: TlaCheckResult[], version: string, proofs: ProofRun | null = null, restrictions: RestrictionInfo[] | null = null): TlaRun {
  const pass = results.filter((r) => r.outcome === 'pass').length;
  const errored = results.filter((r) => r.outcome === 'errored').length;
  const fail = results.length - pass;
  const tap: string[] = ['TAP version 13'];
  const report: string[] = [];
  let lastCfg = '';
  let proofHeader = false;
  results.forEach((r, k) => {
    tap.push(`${r.outcome === 'pass' ? 'ok' : 'not ok'} ${k + 1} - ${r.name}`);
    if (r.outcome !== 'pass') tap.push(`# ${r.outcome}: ${r.detail}`);
    const tag = r.outcome === 'pass' ? 'pass' : r.outcome === 'violated' ? 'FAIL' : 'ERROR';
    if (r.proof !== null) {
      // Proofs hold for all values of the constants that satisfy the model's assumptions, not within a bound.
      if (!proofHeader) {
        proofHeader = true;
        report.push(`proofs  (tlapm ${proofs?.version !== undefined && proofs.version !== '' ? proofs.version : 'not run'}): each holds for all values of the constants that satisfy the model's assumptions, not only within the cfgs' bounds`);
        const as = proofs?.assumptions ?? [];
        if (as.length === 0) report.push("  the model's assumptions: none (no module-level ASSUME): every value of the constants");
        else for (const a of as) report.push(`  the model's assumption: ${a.file}:${a.line}  ${firstLine(a.text, 160)}`);
      }
      const p = r.proof;
      const counts = p.proved !== null ? `; obligations ${p.proved} proved, ${p.trivial ?? 0} trivial, ${p.failed ?? 0} failed` : '';
      const under = restrictions === null || restrictions.length === 0 ? '; under no restriction' : `; under the unit's restrictions ${restrictions.map((x) => x.id).join(', ')}`;
      report.push(`  ${tag.padEnd(6)}${`${p.module}: ${p.theorem}`.padEnd(32)}${r.detail}${counts}${r.ms > 0 ? `; ${secs(r.ms)} (the module's run)` : ''}${under}`);
      report.push(`          statement: ${firstLine(p.statement, 300)}`);
      // S and P in full: a hypothesis of the guarantee lives in their definitions.
      for (const d of p.definitions) {
        report.push(`          ${d.name}, defined at ${d.file}:${d.line}:`);
        for (const l of d.text.split('\n')) report.push(`            ${l}`);
      }
      for (const l of p.lines) report.push(`          ${l}`);
      return;
    }
    if (r.cfg !== lastCfg) {
      report.push(`cfg ${r.cfg}  (bound: ${r.bound ?? 'not stated'})`);
      lastCfg = r.cfg;
    }
    const what = r.property ?? 'deadlock';
    const stats = r.generated !== null || r.distinct !== null ? `${r.generated ?? '?'} states, ${r.distinct ?? '?'} distinct, depth ${r.depth ?? '?'}, ${secs(r.ms)}` : r.ms > 0 ? secs(r.ms) : '';
    const exp = r.expectViolation ? (r.kind === 'deadlock' ? ' (expected)' : ' (expected violation)') : '';
    const ev = r.trace !== null ? `; ${r.trace}${r.diagram !== null ? ' (+ .svg)' : ''}` : '';
    report.push(`  ${tag.padEnd(6)}${`${what}${exp}`.padEnd(32)}${r.detail}${stats !== '' ? `; ${stats}` : ''}${ev}`);
  });
  if (restrictions !== null) {
    // Where the proved guarantees hold, signed off or not, with each restriction's broader failure.
    if (restrictions.length === 0) report.push('restrictions: none (the proved guarantees hold under the model\'s assumptions alone)');
    else report.push(`restrictions  (the proved guarantees hold only under these; which theorem uses which is not tracked)`);
    for (const x of restrictions) {
      report.push(`  ${x.id}  ${firstLine(x.sentence, 160)}`);
      if (x.decisions.length === 0) report.push('      no decision record affects it: not signed off');
      for (const d of x.decisions) report.push(`      ${d.status === 'decided' ? 'signed off' : `awaiting the owner's sign-off (${d.status})`}: decision ${d.id} (${d.file})`);
      if (x.witnesses.length === 0) report.push(`      no broader failure recorded for ${x.id}: the restriction is not shown to be needed`);
      for (const w of x.witnesses) report.push(`      broader failure: cfg ${w.cfg} (${w.bound ?? 'bound not stated'})${w.traces.length > 0 ? `; ${w.traces.join(', ')}` : '; no trace saved yet'}`);
    }
  }
  tap.push(`1..${results.length}`, `# tests ${results.length}`, `# pass ${pass}`, `# fail ${fail}`);
  const message = `${pass}/${results.length} checks passed, ${fail} failed${errored > 0 ? ` (${errored} errored)` : ''}${version !== '' ? `; TLC ${version}` : ''}${proofs !== null && proofs.version !== '' ? `; tlapm ${proofs.version}` : ''}`;
  const tests: TestRun = { ok: fail === 0, files, tests: results.length, pass, fail, output: tap.join('\n') + '\n', message, runner: 'tlc', report, details: results.map((r) => ({ ...r })) };
  const failures: ClassifiedFailure[] = results
    .filter((r) => r.outcome !== 'pass')
    .map((r) => ({ name: r.name, file: `gen/${id}/${r.source}`, ids: [...r.ids].sort(cmp), assertion: r.outcome === 'violated', error: r.outcome === 'errored' ? firstLine(r.detail, 200) : '' }))
    .sort((a, b) => cmp(a.file, b.file) || cmp(a.name, b.name));
  return { tests, failures };
}

// ---------------------------------------------------------------------------
// Diagrams

/**
 * The space-time diagram of a trace, from the history variable of its last state (the last one
 * that is not a lasso's return); a string saying why not when the trace has no usable history.
 */
export function diagramOf(unit: string, cfg: string, property: string, trace: TlaState[], diagram: { history: string; processes: string[]; flowFromLabel: string | null }, bound: string | null, expected: boolean): string | { error: string } {
  const last = [...trace].reverse().find((s) => s.backTo === undefined);
  if (last === undefined) return { error: 'the trace has no states' };
  if (!(diagram.history in last.vars)) return { error: `the trace has no variable '${diagram.history}' (the node's diagram: { history: <var> } names the history variable)` };
  const steps = trace.filter((s) => s.backTo === undefined).map((s) => ({ action: s.action, history: s.vars[diagram.history] ?? null }));
  const what = property === 'deadlock' ? (expected ? 'deadlock reached (expected)' : 'deadlock reached') : expected ? `${property}: counterexample found (expected: a reachability witness)` : `${property} violated`;
  const loop = trace[trace.length - 1]?.backTo;
  const notes = [`bound: ${bound ?? 'not stated'}`, ...(loop !== undefined ? [`the behaviour then returns to state ${loop + 1} and repeats`] : [])];
  return renderSpaceTime({ title: `${unit} · ${cfg} — ${what}`, notes, steps, processes: diagram.processes, flowFromLabel: diagram.flowFromLabel });
}

/**
 * `diagram <unit> [<trace.json>...] [--out <dir>]`: render traces of a tla unit (default: all of
 * gen/<unit>/traces/*.json) as SVG next to each trace, or into <dir>.
 */
export function diagramCommand(spec: Spec, id: string, files: string[], outDir: string | null, cwd: string): { code: number; out: string[]; err: string[]; json: unknown } {
  const node = spec.nodes.get(id);
  const out: string[] = [];
  const err: string[] = [];
  if (!node) return { code: 1, out, err: [`diagram: no behaviour node '${id}'`], json: { ok: false } };
  if (!isModel(node)) return { code: 2, out, err: [`diagram: ${id} has target ${node.target}; diagrams are drawn from the traces of a tla unit`], json: { ok: false } };
  const tracesDir = path.join(unitDirOf(spec.root, id), 'traces');
  // A trace named relative to the working directory, or else to the project root.
  const resolve = (f: string): string => [path.resolve(cwd, f), path.resolve(spec.root, f)].find((p) => fs.existsSync(p)) ?? path.resolve(cwd, f);
  const inputs = files.length > 0 ? files.map(resolve) : listFiles(tracesDir).filter((f) => f.endsWith('.json'));
  if (inputs.length === 0) return { code: 1, out, err: [`diagram: no traces in gen/${id}/traces/ (check ${id} writes one for each counterexample)`], json: { ok: false, written: [] } };
  const written: string[] = [];
  const cfgs = new Map<string, TlaCfg>();
  for (const abs of listFiles(path.join(unitDirOf(spec.root, id), 'check')).filter((f) => f.endsWith('.cfg'))) {
    const c = readTlaCfg(abs, relTo(unitDirOf(spec.root, id), abs));
    cfgs.set(c.stem, c);
  }
  for (const abs of inputs) {
    const shown = relTo(spec.root, abs).startsWith('..') ? abs : relTo(spec.root, abs);
    let trace: unknown;
    try {
      trace = JSON.parse(fs.readFileSync(abs, 'utf8'));
    } catch (e) {
      err.push(`diagram: ${shown}: ${e instanceof Error ? e.message : String(e)}`);
      continue;
    }
    const states = readTraceJson(trace);
    if (states === null) {
      err.push(`diagram: ${shown} is not a trace (an array of { action, vars })`);
      continue;
    }
    const base = path.basename(abs, '.json');
    const dot = base.lastIndexOf('.');
    const cfgName = dot > 0 ? base.slice(0, dot) : base;
    const prop = dot > 0 ? base.slice(dot + 1) : '?';
    const cfg = cfgs.get(cfgName);
    const expected = cfg !== undefined && (prop === 'deadlock' ? cfg.expects.some((e) => e.kind === 'deadlock') : cfg.expects.some((e) => e.kind === 'violation' && e.name === prop));
    const svg = diagramOf(id, cfgName, prop, states, diagramOf_(node), cfg?.bound ?? null, expected);
    if (typeof svg !== 'string') {
      err.push(`diagram: ${shown}: ${svg.error}`);
      continue;
    }
    const dest = path.join(outDir ?? path.dirname(abs), `${base}.svg`);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(dest, svg);
    const d = relTo(spec.root, dest).startsWith('..') ? dest : relTo(spec.root, dest);
    written.push(d);
    out.push(`wrote ${d}`);
  }
  const ok = err.length === 0;
  return { code: ok ? 0 : 1, out, err, json: { ok, written, errors: err } };
}

/** A trace file's content as states, or null when it is not one. */
export function readTraceJson(v: unknown): TlaState[] | null {
  if (!Array.isArray(v)) return null;
  const out: TlaState[] = [];
  for (const s of v) {
    if (!isPlainObject(s) || !isPlainObject(s['vars']) || (s['action'] !== null && typeof s['action'] !== 'string')) return null;
    // narrow: vars is a plain object of JSON values read from a trace file
    const st: TlaState = { action: s['action'] as string | null, vars: s['vars'] as Record<string, TlaJson> };
    if (typeof s['backTo'] === 'number') st.backTo = s['backTo'];
    out.push(st);
  }
  return out;
}
