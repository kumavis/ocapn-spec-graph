// Running Lean on a lean unit: elaborate its files in a temporary directory outside the project,
// audit every statement (is it proved, and on which axioms), replay the unit through the kernel,
// and turn that into one outcome per statement.
//
// How a statement's check is decided, all of it read from Lean:
//   - every file of the unit is elaborated by `lean` (no errors), each in dependency order, into
//     .olean files in the temporary directory;
//   - an audit file of the target's own imports the unit's modules and prints, for every
//     declaration of check/ and proofs/, its kind, the line of its name, whether its type is
//     `Prop`, its type when that is a single constant, and its axioms (Lean.collectAxioms, what
//     `#print axioms` prints);
//   - `leanchecker` replays every declaration of the unit's modules (and its dependencies' models)
//     through the kernel, so a declaration that entered the environment without the kernel's check
//     is found;
//   - a statement passes when some theorem of proofs/ has exactly that statement as its type and
//     depends on no axiom but propext, Classical.choice and Quot.sound (and the statement neither).

import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { randomBytes } from 'node:crypto';
import type { BatchJob, BatchResult, CheckResult, ChecksRun, CommandContext, RunResult, Spec } from '../../workflow/tools/target-api.ts';
import { cmp, firstLine, runSupervisedBatch } from './host.ts';
import { type LeanFile, type LeanUnitInfo, type Statement, checkName, executionFindings, isLean, statementNamed, firstSentence, leanConfigOf, moduleRoot, readLeanUnit, restrictionsOf, signOffText } from './lean.ts';
import { type Toolchain, resolveToolchain } from './tools.ts';

/** The axioms a proof may rest on: Lean's standard three. */
export const STANDARD_AXIOMS = ['propext', 'Classical.choice', 'Quot.sound'];

/** One message of Lean, its file mapped back to the project. */
export interface LeanMessage {
  file: string;
  line: number;
  column: number;
  severity: 'error' | 'warning' | 'information';
  text: string;
}

/** The elaboration of one module. */
export interface ModuleBuild {
  module: string;
  /** Project-relative path (gen/<unit>/...). */
  file: string;
  status: 'ok' | 'error' | 'skipped' | 'timeout';
  messages: LeanMessage[];
  /** Why it failed, one line. */
  detail: string;
}

/** What the audit says of one declaration. */
export interface AuditDecl {
  module: string;
  name: string;
  kind: string;
  line: number;
  isProp: boolean;
  typeConst: string;
  axioms: string[];
}

/** The outcome of one statement. */
export interface StatementResult {
  name: string;
  file: string;
  line: number;
  ids: string[];
  without: string[];
  outcome: 'pass' | 'not-proved' | 'errored';
  detail: string;
  theorem: string | null;
  axioms: string[] | null;
  source: string;
}

export interface LeanRun {
  /** Why nothing could be decided (no statements, no toolchain, LEAN-5); null when Lean ran. */
  stopped: string | null;
  version: string;
  builds: ModuleBuild[];
  audit: AuditDecl[] | null;
  /** The kernel replay: null when it did not run. */
  kernel: { ok: boolean; detail: string } | null;
  statements: StatementResult[];
}

/** A unit's files in a temporary source tree: <src>/<Root>/..., the dependencies' models beside it. */
interface Placed {
  file: LeanFile;
  /** Project-relative path. */
  shown: string;
  /** Relative to <src>. */
  src: string;
  imports: string[];
}

function place(info: LeanUnitInfo): Placed[] {
  const out: Placed[] = [];
  const put = (f: LeanFile, unit: string): void => {
    const src = `${f.module.split('.').join('/')}.lean`;
    out.push({ file: f, shown: `gen/${unit}/${f.rel}`, src, imports: f.imports.map((i) => i.name) });
  };
  for (const d of info.depModel) put(d.file, d.unit);
  for (const f of [...info.model, ...info.checks, ...info.proofs]) put(f, info.id);
  return out;
}

/** Lean's messages (`--json`, one per line; other lines kept as text), files mapped back. */
export function parseMessages(output: string, placed: Placed[]): LeanMessage[] {
  const bySrc = new Map(placed.map((p) => [p.src, p.shown]));
  const out: LeanMessage[] = [];
  const text: string[] = [];
  for (const l of output.split('\n')) {
    if (l.startsWith('{')) {
      try {
        const m = JSON.parse(l) as { fileName?: string; pos?: { line?: number; column?: number }; severity?: string; data?: string }; // narrow: lean --json messages
        const sev = m.severity === 'error' || m.severity === 'warning' ? m.severity : 'information';
        out.push({ file: bySrc.get(m.fileName ?? '') ?? m.fileName ?? '', line: m.pos?.line ?? 0, column: m.pos?.column ?? 0, severity: sev, text: m.data ?? '' });
        continue;
      } catch {
        // not a message: kept as text below
      }
    }
    if (l.trim() !== '') text.push(l);
  }
  if (text.length > 0) out.push({ file: '', line: 0, column: 0, severity: 'error', text: text.join('\n') });
  return out;
}

const envArgs = (tc: Toolchain, out: string): string[] => ['-i', `PATH=${path.join(tc.dir, 'bin')}:/usr/bin:/bin`, `LEAN_PATH=${out}`];

/** The audit file: imports the unit's modules and prints one line per declaration of check/ and proofs/. */
function auditSource(nonce: string, imports: string[], audited: string[]): string {
  return `import Lean
${imports.map((m) => `import ${m}`).join('\n')}
open Lean Elab Command

def specgraphAuditModules_${nonce} : List Name := [${audited.map((m) => `"${m}".toName`).join(', ')}]

#eval show CommandElabM Unit from do
  let env ← getEnv
  let names := env.header.moduleNames
  for i in [0:names.size] do
    let m := names[i]!
    if specgraphAuditModules_${nonce}.contains m then
      let md := env.header.moduleData[i]!
      for c in md.constants do
        let n := c.name
        if n.isInternal then continue
        let some r ← liftCoreM (findDeclarationRanges? n) | continue
        let ax ← liftCoreM (collectAxioms n)
        let kind := match c with
          | .thmInfo _ => "theorem" | .defnInfo _ => "def" | .axiomInfo _ => "axiom" | .opaqueInfo _ => "opaque" | _ => "other"
        let ty := c.type.consumeMData
        let tyConst := if ty.isConst then ty.constName!.toString else ""
        let j := Json.mkObj [("module", toJson m.toString), ("name", toJson n.toString), ("kind", toJson kind), ("line", toJson r.selectionRange.pos.line), ("isProp", toJson (ty == .sort .zero)), ("typeConst", toJson tyConst), ("axioms", toJson (ax.map (·.toString)))]
        IO.println s!"AUDIT-${nonce} {j.compress}"
`;
}

/** The modules `want` needs: itself and what it imports, transitively, among the placed files. */
function closure(placed: Placed[], want: Placed[]): Set<string> {
  const byMod = new Map(placed.map((p) => [p.file.module, p]));
  const out = new Set<string>();
  const walk = (p: Placed): void => {
    if (out.has(p.file.module)) return;
    out.add(p.file.module);
    for (const i of p.imports) {
      const q = byMod.get(i);
      if (q) walk(q);
    }
  };
  for (const p of want) walk(p);
  return out;
}

/**
 * Elaborate a lean unit (or, with `only`, the files it names and what they import) in a temporary
 * directory outside the project; with `audit`, then audit and replay it. Writes nothing in the project.
 */
export function runLean(spec: Spec, id: string, opts: { only?: string[]; audit: boolean }): LeanRun {
  const info = readLeanUnit(spec, id);
  const empty: LeanRun = { stopped: null, version: '', builds: [], audit: null, kernel: null, statements: [] };
  const gate = executionFindings(info, spec);
  if (gate.length > 0) return { ...empty, stopped: `not run (LEAN-5): ${gate[0]?.file ?? ''}:${gate[0]?.line ?? 0}: ${gate[0]?.message ?? ''}${gate.length > 1 ? ` (and ${gate.length - 1} more)` : ''}` };
  const tc = resolveToolchain(spec);
  if ('error' in tc) return { ...empty, stopped: `could not run Lean: ${tc.error}` };
  const c = leanConfigOf(spec);
  const timeoutMs = c.timeoutSeconds * 1000;
  const placed = place(info);
  const want = opts.only === undefined ? placed : placed.filter((p) => opts.only?.includes(p.shown) === true);
  const needed = closure(placed, want);
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'specgraph-lean-'));
  try {
    const src = path.join(work, 'src');
    const out = path.join(work, 'out');
    for (const p of placed) {
      fs.mkdirSync(path.dirname(path.join(src, p.src)), { recursive: true });
      fs.mkdirSync(path.dirname(path.join(out, p.src)), { recursive: true });
      fs.writeFileSync(path.join(src, p.src), p.file.raw);
    }
    const builds = new Map<string, ModuleBuild>();
    const byMod = new Map(placed.map((p) => [p.file.module, p]));
    const todo = placed.filter((p) => needed.has(p.file.module));
    // Waves: every module whose imports among the unit's are built, at most `jobs` at once.
    for (let round = 0; round < todo.length + 1; round++) {
      const open = todo.filter((p) => !builds.has(p.file.module));
      if (open.length === 0) break;
      const ready: Placed[] = [];
      for (const p of open) {
        const deps = p.imports.map((i) => byMod.get(i)).filter((q): q is Placed => q !== undefined);
        const bad = deps.find((q) => { const b = builds.get(q.file.module); return b !== undefined && b.status !== 'ok'; });
        if (bad !== undefined) builds.set(p.file.module, { module: p.file.module, file: p.shown, status: 'skipped', messages: [], detail: `not elaborated: it imports ${bad.shown}, which does not elaborate` });
        else if (deps.every((q) => builds.get(q.file.module)?.status === 'ok')) ready.push(p);
      }
      if (ready.length === 0) {
        for (const p of todo) if (!builds.has(p.file.module)) builds.set(p.file.module, { module: p.file.module, file: p.shown, status: 'skipped', messages: [], detail: 'not elaborated: its imports form a cycle' });
        break;
      }
      const jobs: BatchJob[] = ready.map((p) => ({ cwd: src, command: 'env', args: [...envArgs(tc, out), tc.lean, '--json', '-R', '.', '-o', path.join(out, p.src.replace(/\.lean$/, '.olean')), p.src], timeoutMs }));
      const results = runSupervisedBatch(jobs, c.jobs);
      ready.forEach((p, k) => {
        const r: BatchResult = results[k] ?? { status: null, timedOut: false, output: '', error: 'not run', ms: 0 };
        const messages = parseMessages(r.output, placed);
        const errors = messages.filter((m) => m.severity === 'error');
        const status = r.timedOut ? 'timeout' : r.error !== '' || r.status !== 0 || errors.length > 0 ? 'error' : 'ok';
        const first = errors[0];
        const detail = r.timedOut ? `${p.shown}: Lean timed out after ${c.timeoutSeconds} s` : r.error !== '' ? `could not start Lean: ${r.error}` : status === 'error' ? `${p.shown} does not elaborate: ${first !== undefined ? `${first.line > 0 ? `line ${first.line}: ` : ''}${firstLine(first.text.split('\n')[0] ?? '', 160)}` : `lean exited with ${String(r.status)}`}` : '';
        builds.set(p.file.module, { module: p.file.module, file: p.shown, status, messages, detail });
      });
    }
    const buildList = todo.map((p) => builds.get(p.file.module)).filter((b): b is ModuleBuild => b !== undefined);
    const run: LeanRun = { ...empty, version: tc.version, builds: buildList };
    // A model or statement file that does not elaborate leaves the checks themselves broken: every
    // statement is errored. A proof file that does not elaborate proves nothing, and the audit runs
    // over the files that did.
    const proofMods = new Set(info.proofs.map((f) => f.module));
    const brokenChecks = buildList.some((b) => b.status !== 'ok' && !proofMods.has(b.module));
    if (!opts.audit || brokenChecks) return finishStatements(run, info);
    // The audit and the kernel replay, side by side.
    const nonce = randomBytes(8).toString('hex');
    const built = new Set(buildList.filter((b) => b.status === 'ok').map((b) => b.module));
    const unitMods = [...info.model, ...info.checks, ...info.proofs].map((f) => f.module).filter((m) => built.has(m));
    const audited = [...info.checks, ...info.proofs].map((f) => f.module).filter((m) => built.has(m));
    const auditDir = path.join(work, 'audit');
    fs.mkdirSync(auditDir);
    fs.writeFileSync(path.join(auditDir, 'SpecgraphAudit.lean'), auditSource(nonce, unitMods, audited));
    const roots = [...new Set([info.root, ...info.depModel.map((d) => moduleRoot(d.unit))])].sort(cmp);
    const [auditR, kernelR] = runSupervisedBatch([
      { cwd: auditDir, command: 'env', args: [...envArgs(tc, out), tc.lean, 'SpecgraphAudit.lean'], timeoutMs },
      { cwd: work, command: 'env', args: [...envArgs(tc, out), tc.leanchecker, ...roots], timeoutMs },
    ], c.jobs);
    const decls: AuditDecl[] = [];
    for (const l of (auditR?.output ?? '').split('\n')) {
      if (!l.startsWith(`AUDIT-${nonce} `)) continue;
      try {
        decls.push(JSON.parse(l.slice(nonce.length + 7)) as AuditDecl); // narrow: the audit prints this shape
      } catch {
        // a broken line: the declaration is then missing, and its statement errored
      }
    }
    run.audit = auditR !== undefined && auditR.status === 0 && !auditR.timedOut ? decls : null;
    if (run.audit === null) run.kernel = { ok: false, detail: `the audit did not run: ${auditR?.timedOut === true ? 'timed out' : firstLine((auditR?.output ?? auditR?.error ?? '').trim().split('\n').pop() ?? '', 200)}` };
    const kOut = (kernelR?.output ?? '').trim();
    if (run.kernel === null) {
      run.kernel = kernelR !== undefined && kernelR.status === 0 && !kernelR.timedOut
        ? { ok: true, detail: 'every declaration replayed through the kernel' }
        : { ok: false, detail: `the kernel replay (leanchecker) rejected the unit: ${kernelR?.timedOut === true ? 'timed out' : firstLine(kOut.split('\n').filter((x) => x.trim() !== '').slice(0, 3).join(' '), 300) || (kernelR?.error ?? 'failed')}` };
    }
    return finishStatements(run, info);
  } finally {
    fs.rmSync(work, { recursive: true, force: true });
  }
}

/** One outcome per statement, from the builds, the audit and the kernel replay. */
function finishStatements(run: LeanRun, info: LeanUnitInfo): LeanRun {
  const proofMods = new Set(info.proofs.map((f) => f.module));
  const failed = run.builds.filter((b) => b.status !== 'ok' && !proofMods.has(b.module));
  const failedProofs = run.builds.filter((b) => b.status !== 'ok' && proofMods.has(b.module));
  /** The failing proof files whose theorems claim (by their written type) to prove a statement. */
  const claims = (st: Statement): ModuleBuild[] => failedProofs.filter((b) => info.theorems.some((t) => t.file.module === b.module && statementNamed(info, t.decl.signature) === st));
  for (const s of info.statements) {
    const base = { name: checkName(s), file: `gen/${info.id}/${s.file.rel}`, line: s.decl.line, ids: [...s.ids].sort(cmp), without: s.without, theorem: null, axioms: null, source: s.source };
    const set = (outcome: StatementResult['outcome'], detail: string, more: Partial<StatementResult> = {}): void => {
      run.statements.push({ ...base, outcome, detail, ...more });
    };
    if (failed.length > 0) {
      const own = failed.find((b) => b.module === s.file.module);
      const f = own ?? failed[0];
      set('errored', f !== undefined ? `${own === undefined ? 'the unit does not build: ' : ''}${f.detail}` : 'the unit does not build');
      continue;
    }
    if (run.audit === null || run.kernel === null) {
      set('errored', run.kernel?.detail ?? 'not audited');
      continue;
    }
    if (!run.kernel.ok) {
      set('errored', run.kernel.detail);
      continue;
    }
    const decl = run.audit.find((d) => d.module === s.file.module && d.line === s.decl.line && (d.name === s.decl.fullName || d.name.endsWith(`.${s.decl.name}`) || d.name === s.decl.name));
    if (decl === undefined) {
      set('errored', `Lean declares no ${s.decl.name} at ${base.file}:${s.decl.line}`);
      continue;
    }
    if (!decl.isProp) {
      set('errored', `${decl.name} is not a proposition: a statement is def <Name> : Prop := ...`);
      continue;
    }
    const badOwn = decl.axioms.filter((a) => !STANDARD_AXIOMS.includes(a));
    if (badOwn.length > 0) {
      set('not-proved', `not proved: the statement itself depends on ${badOwn.join(', ')}`, { axioms: decl.axioms });
      continue;
    }
    const proofMods = new Set(info.proofs.map((f) => f.module));
    const thms = run.audit.filter((d) => d.kind === 'theorem' && proofMods.has(d.module) && d.typeConst === decl.name).sort((a, b) => cmp(a.name, b.name));
    const broken = claims(s);
    const why = broken.length > 0 ? `; ${broken.map((b) => b.detail).join('; ')}` : '';
    if (thms.length === 0) {
      set('not-proved', broken.length > 0 ? `not proved${why}` : `not proved: no theorem of proofs/ has type exactly ${decl.name}`);
      continue;
    }
    const clean = thms.find((t) => t.axioms.every((a) => STANDARD_AXIOMS.includes(a)));
    if (clean !== undefined) {
      set('pass', `proved by ${clean.name}; axioms: ${clean.axioms.length > 0 ? clean.axioms.join(', ') : 'none'}`, { theorem: clean.name, axioms: clean.axioms });
      continue;
    }
    const t = thms[0];
    if (t !== undefined) {
      const bad = t.axioms.filter((a) => !STANDARD_AXIOMS.includes(a));
      set('not-proved', `not proved: ${t.name} depends on ${bad.join(', ')} (a proof may rest on ${STANDARD_AXIOMS.join(', ')} only)${why}`, { theorem: t.name, axioms: t.axioms });
    }
  }
  return run;
}

const TAG: Record<StatementResult['outcome'], string> = { pass: 'pass', 'not-proved': 'FAIL', errored: 'ERROR' };

/** The lines `check` prints under a lean unit's run: each statement with its outcome and source, and the restrictions. */
export function reportLines(spec: Spec, id: string, run: LeanRun): string[] {
  const out: string[] = [];
  for (const s of run.statements) {
    out.push(`${TAG[s.outcome].padEnd(6)}${s.name}  [${s.ids.join(', ')}]${s.without.length > 0 ? ` (without ${s.without.join(', ')})` : ''}  ${s.file}:${s.line}`);
    out.push(`        ${s.detail}`);
    for (const l of s.source.split('\n')) out.push(`        | ${l}`);
  }
  out.push(...restrictionsBlock(spec, id, run));
  return out;
}

/** The "Restrictions" block of a unit: each restriction, its requirement, its sign-off and its broader failure. */
export function restrictionsBlock(spec: Spec, id: string, run: LeanRun | null): string[] {
  const node = spec.nodes.get(id);
  const rs = node !== undefined ? restrictionsOf(node) : [];
  if (rs.length === 0) return [];
  const out = ['Restrictions (where the proved guarantees are narrowed; each needs the owner\'s sign-off):'];
  const info = run === null ? readLeanUnit(spec, id) : null;
  for (const r of rs) {
    const req = spec.requirements.get(r);
    out.push(`  ${r}  ${req !== undefined ? firstSentence(req.text) : '(not a requirement)'}`);
    out.push(`    ${signOffText(spec, r)}`);
    const refuting = run !== null ? run.statements.filter((s) => s.without.includes(r)) : (info?.statements ?? []).filter((s: Statement) => s.without.includes(r)).map((s) => ({ name: checkName(s), outcome: 'not-run', theorem: null as string | null }));
    if (refuting.length === 0) out.push(`    no broader failure recorded for ${r}: the restriction is not shown to be needed`);
    for (const s of refuting) out.push(`    broader failure: ${s.name}${s.outcome === 'pass' ? `, proved by ${s.theorem ?? '?'}` : ` (${s.outcome === 'not-run' ? 'not run' : 'not proved'})`}`);
  }
  return out;
}

/** The lean target's run of a unit's checks, as the core reads it. */
export function leanChecksRun(spec: Spec, id: string): ChecksRun {
  const info = readLeanUnit(spec, id);
  const files = [...info.checks, ...info.proofs].map((f) => `gen/${id}/${f.rel}`);
  const none = { results: [] as CheckResult[], ok: false, files, counts: { tests: 0, pass: 0, fail: 0 }, output: '', failed: [] as string[] };
  if (info.statements.length === 0) {
    const m = 'no statements: no -- check: line above a definition of check/*.lean';
    return { ...none, stopped: m, message: m, report: restrictionsBlock(spec, id, null) };
  }
  const run = runLean(spec, id, { audit: true });
  if (run.stopped !== null) return { ...none, stopped: run.stopped, message: run.stopped, report: restrictionsBlock(spec, id, null) };
  const results: CheckResult[] = run.statements.map((s) => ({ name: s.name, file: s.file, ids: s.ids, outcome: s.outcome === 'pass' ? 'pass' : s.outcome === 'not-proved' ? 'assertion' : 'errored', error: s.outcome === 'errored' ? firstLine(s.detail, 200) : '' }));
  const pass = results.filter((r) => r.outcome === 'pass').length;
  const errored = results.filter((r) => r.outcome === 'errored').length;
  const fail = results.length - pass;
  const version = /version ([0-9][^,\s]*)/.exec(run.version)?.[1] ?? run.version;
  const broken = run.builds.filter((b) => b.status !== 'ok');
  const message = `${pass}/${results.length} statements proved, ${fail} failed${errored > 0 ? ` (${errored} errored)` : ''}${broken.length > 0 ? `; ${broken.length} ${broken.length === 1 ? 'file does' : 'files do'} not elaborate (${broken.map((b) => b.file).join(', ')})` : ''}; Lean ${version}`;
  const output = run.builds.flatMap((b) => b.messages.filter((m) => m.severity !== 'information').map((m) => `${m.file}:${m.line}:${m.column}: ${m.severity}: ${m.text}`)).join('\n');
  return {
    results,
    // A file that does not elaborate fails the unit, even when every statement is proved elsewhere.
    ok: broken.length === 0,
    stopped: null,
    message,
    files,
    counts: { tests: results.length, pass, fail },
    output,
    failed: run.statements.filter((s) => s.outcome !== 'pass').map((s) => `${s.outcome} ${s.name}: ${s.detail}`),
    report: reportLines(spec, id, run),
    details: run.statements.map((s) => ({ ...s })),
  };
}

/** `prove-lean <id> [<file>...]`: elaborate the unit (or the named files and what they import) and print Lean's messages in full; write nothing. */
export function proveCommand(ctx: CommandContext, spec: Spec): RunResult {
  const [id, ...files] = ctx.args;
  if (id === undefined) return { code: 2, stdout: '', stderr: 'usage: specgraph prove-lean <id> [<file>...]\n' };
  const node = spec.nodes.get(id);
  if (node === undefined) return { code: 2, stdout: '', stderr: `prove-lean: no node ${id}\n` };
  if (!isLean(node)) return { code: 2, stdout: '', stderr: `prove-lean: ${id} is a ${node.target} unit, not a lean unit\n` };
  const info = readLeanUnit(spec, id);
  const known = new Set([...info.model, ...info.checks, ...info.proofs].map((f) => `gen/${id}/${f.rel}`));
  const only: string[] = [];
  for (const f of files) {
    const abs = path.resolve(ctx.cwd, f);
    const asGiven = path.relative(spec.root, abs).split(path.sep).join('/');
    const plain = f.replace(/^\.\//, '');
    const cands = [asGiven, plain, `gen/${id}/${plain}`];
    const hit = cands.find((x) => known.has(x));
    if (hit === undefined) return { code: 2, stdout: '', stderr: `prove-lean: ${f} is not a Lean file of gen/${id}/\n` };
    only.push(hit);
  }
  const run = runLean(spec, id, only.length > 0 ? { only, audit: false } : { audit: true });
  if (ctx.json) return { code: run.stopped !== null ? 1 : run.builds.every((b) => b.status === 'ok') && run.statements.every((s) => s.outcome === 'pass') ? 0 : 1, stdout: JSON.stringify(run, null, 2) + '\n', stderr: '' };
  const out: string[] = [];
  if (run.stopped !== null) return { code: 1, stdout: '', stderr: `prove-lean: ${run.stopped}\n` };
  out.push(`prove-lean ${id}: ${run.version}`);
  for (const b of run.builds) {
    out.push(`${b.status === 'ok' ? 'ok' : b.status.toUpperCase()}  ${b.file}${b.status === 'skipped' ? `  (${b.detail})` : ''}`);
    for (const m of b.messages) {
      const lines = m.text.split('\n');
      out.push(`  ${m.file !== '' ? `${m.file}:${m.line}:${m.column}: ` : ''}${m.severity}: ${lines[0] ?? ''}`);
      for (const l of lines.slice(1)) out.push(`    ${l}`);
    }
  }
  if (only.length === 0) {
    if (run.kernel !== null) out.push(`kernel replay: ${run.kernel.detail}`);
    for (const s of run.statements) out.push(`${TAG[s.outcome].padEnd(6)}${s.name}  ${s.detail}`);
    out.push(...restrictionsBlock(spec, id, run));
  }
  const ok = run.builds.every((b) => b.status === 'ok') && (only.length > 0 || run.statements.every((s) => s.outcome === 'pass'));
  return { code: ok ? 0 : 1, stdout: out.join('\n') + '\n', stderr: '' };
}
