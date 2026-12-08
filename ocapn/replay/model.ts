// The model's side: its verdicts on ORD-E2E-1 as the unit's own check configurations state them,
// its saved traces (gen/ordering/traces/*.json) read as sequences of parameterised actions, and TLC
// runs of the configurations under replay/tlc/ (verdicts re-checked; final delivery orders).
import { readFileSync, readdirSync, existsSync, mkdtempSync, copyFileSync, writeFileSync, rmSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = fileURLToPath(new URL('.', import.meta.url));
export const orderingDir = resolve(here, '../gen/ordering');
const checkDir = join(orderingDir, 'check');
const traceDir = join(orderingDir, 'traces');

// ---------- verdicts from the unit's configurations ----------
export interface ModelVerdict { lost: boolean; how: string }
/** The model's verdict on end-to-end order for a workload and a value of Flush, from the unit's cfgs. */
export function modelVerdict(wl: string, flush: boolean): ModelVerdict {
  const fl = flush ? 'on' : 'off';
  const read = (f: string) => (existsSync(join(checkDir, f)) ? readFileSync(join(checkDir, f), 'utf8') : '');
  const witness = read(`OrderingProps.${wl}.${fl}.witness.cfg`);
  const plain = read(`OrderingProps.${wl}.${fl}.cfg`);
  const expected = [...witness.matchAll(/^\\\* expect: violation (E2EFifo\w*)$/gm)].map((m) => m[1]!);
  if (expected.length > 0) {
    const p = expected[0]!;
    const saved = existsSync(join(traceDir, `OrderingProps.${wl}.${fl}.witness.${p}.json`));
    return { lost: true, how: `expected violation ${p} in OrderingProps.${wl}.${fl}.witness.cfg${saved ? ', counterexample saved' : ', NO saved counterexample'}` };
  }
  const inv = /^INVARIANT\n((?:  \w+\n)+)/m.exec(plain)?.[1] ?? '';
  if (/^  E2EFifo$/m.test(inv)) {
    const violated = existsSync(join(traceDir, `OrderingProps.${wl}.${fl}.E2EFifo.json`));
    return { lost: violated, how: violated ? `E2EFifo VIOLATED (trace saved)` : `invariant E2EFifo in OrderingProps.${wl}.${fl}.cfg, passes` };
  }
  return { lost: false, how: 'no E2E check found' };
}

// ---------- traces ----------
export type Json = any;
export interface ModelStep {
  action: 'AppSend' | 'Receive' | 'Deliver' | 'Listen' | 'Terminating';
  vat?: string; msg?: string;              // AppSend
  from?: string; to?: string; wire?: Json; // Receive: the wire message removed
  item?: Json;                             // Deliver: the run-queue item removed
  cell?: Json;                             // Listen: the cell listened on
  name: string;                            // the action as the trace names it
}
export interface Trace { file: string; workload: string; flush: boolean; property: string; states: Json[]; steps: ModelStep[] }

const eq = (a: Json, b: Json) => JSON.stringify(a) === JSON.stringify(b);
const chanOf = (vars: Json) => Object.fromEntries(Object.entries(vars.chan).map(([k, v]) => [JSON.parse(k).join('>'), v as Json[]]));

/** Recovers each step's parameters from the difference between consecutive states. */
export function inferStep(prev: Json, cur: Json, name: string): ModelStep {
  // The trace names the action ("Next" when TLC could not tell); its parameters come from the diff.
  if (eq(prev, cur)) return { action: 'Terminating', name };
  const pc = chanOf(prev), cc = chanOf(cur);
  const appSend = (): ModelStep | undefined => {
    for (const v of Object.keys(cur.sent)) if (cur.sent[v].length === prev.sent[v].length + 1) return { action: 'AppSend', name, vat: v, msg: cur.sent[v].at(-1).msg };
    return undefined;
  };
  const receive = (): ModelStep | undefined => {
    for (const k of Object.keys(pc)) {
      const a = pc[k]!, b = cc[k]!;
      if (a.length > 0 && eq(b, a.slice(1))) {
        const [from, to] = k.split('>');
        return { action: 'Receive', name, from: from!, to: to!, wire: a[0] };
      }
    }
    return undefined;
  };
  const deliver = (): ModelStep | undefined => {
    for (const v of Object.keys(cur.runq)) {
      const a = prev.runq[v], b = cur.runq[v];
      if (a.length > 0 && !eq(a, b) && eq(b.slice(0, a.length - 1), a.slice(1))) return { action: 'Deliver', name, vat: v, item: a[0] };
    }
    return undefined;
  };
  const listen = (): ModelStep | undefined => {
    for (const k of Object.keys(pc)) {
      const a = pc[k]!, b = cc[k]!;
      if (b.length === a.length + 1 && b.at(-1).op === 'listen') {
        const [from] = k.split('>');
        return { action: 'Listen', name, vat: from!, cell: b.at(-1).rm[2] }; // rm = <<"res", v, c>>
      }
    }
    return undefined;
  };
  const r = name === 'AppSend' ? appSend() : name === 'Receive' ? receive() : name === 'Deliver' ? deliver() : name === 'Listen' ? listen()
    : deliver() ?? receive() ?? listen() ?? appSend();
  if (!r) throw new Error(`cannot infer the parameters of step ${name}`);
  return r;
}

export function loadTraces(): Trace[] {
  const out: Trace[] = [];
  for (const f of readdirSync(traceDir).filter((x) => x.endsWith('.json')).sort()) {
    const m = /^Ordering(?:Props|Adv)\.(?:adv-flush\.)?(\w+)\.(on|off)\.(?:witness\.)?(.*)\.(\w+)\.json$/.exec(f) ??
      /^Ordering(?:Props|Adv)\.(?:adv-flush\.)?(\w+)\.(on|off)\.()(\w+)\.json$/.exec(f);
    if (!m) continue;
    const states = JSON.parse(readFileSync(join(traceDir, f), 'utf8')) as Json[];
    const steps: ModelStep[] = [];
    for (let i = 1; i < states.length; i++) steps.push(inferStep(states[i - 1].vars, states[i].vars, states[i].action));
    out.push({ file: f, workload: m[1]!, flush: m[2] === 'on', property: m[4]!, states, steps });
  }
  return out;
}

/** The application deliveries a trace's history records, in order: [object, message]. */
export function historyDeliveries(states: Json[]): [string, string][] {
  const h = states.at(-1).vars.history as Json[];
  const out: [string, string][] = [];
  for (const r of h) {
    const m = r.type === 'local' && /^deliver (\w+) to (\w+)$/.exec(r.label);
    if (m) out.push([m[2]!, m[1]!]);
  }
  return out;
}

// ---------- TLC ----------
export const tlcJar = process.env.OCAPN_REPLAY_TLA_JAR ?? '/tmp/specgraph-tla-tools-cache/.tools/tla2tools-v1.7.4.jar';
export const tlcAvailable = () => existsSync(tlcJar) && spawnSync('java', ['-version']).status === 0;

/** Runs TLC on module `module` (in replay/tlc/ or the unit) with a cfg text; returns stdout. */
export function runTlc(module: string, cfg: string, opts: { timeoutMs?: number; workers?: number } = {}): { out: string; ms: number; status: number | null } {
  const dir = mkdtempSync(join(tmpdir(), 'ocapn-replay-tlc-'));
  try {
    copyFileSync(join(orderingDir, 'Ordering.tla'), join(dir, 'Ordering.tla'));
    for (const f of readdirSync(checkDir).filter((x) => x.endsWith('.tla'))) copyFileSync(join(checkDir, f), join(dir, f));
    for (const f of readdirSync(join(here, 'tlc')).filter((x) => x.endsWith('.tla'))) copyFileSync(join(here, 'tlc', f), join(dir, f));
    writeFileSync(join(dir, 'Run.cfg'), cfg);
    const t0 = Date.now();
    const r = spawnSync('java', ['-XX:+UseParallelGC', '-cp', tlcJar, 'tlc2.TLC', '-workers', String(opts.workers ?? 1), '-config', 'Run.cfg', '-metadir', join(dir, 'states'), '-nowarning', module],
      { cwd: dir, encoding: 'utf8', timeout: opts.timeoutMs ?? 600_000, maxBuffer: 1 << 28, killSignal: 'SIGKILL' });
    return { out: (r.stdout ?? '') + (r.stderr ?? ''), ms: Date.now() - t0, status: r.status };
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

/** Re-checks ORD-E2E-1 alone with TLC: whether some reachable state violates it. */
export function tlcE2E(wl: string, flush: boolean, timeoutMs = 600_000) {
  const cfg = `CONSTANT Workload = "${wl}"\nCONSTANT Flush = ${flush ? 'TRUE' : 'FALSE'}\nSPECIFICATION Spec\nVIEW View\nINVARIANT\n  E2EFifo\n`;
  const r = runTlc('OrderingProps', cfg, { timeoutMs });
  const violated = /Invariant E2EFifo is violated/.test(r.out);
  const ok = /Model checking completed\. No error has been found/.test(r.out);
  const distinct = [...r.out.replace(/,/g, '').matchAll(/(\d+) distinct states found/g)].at(-1)?.[1];
  const depth = violated ? (r.out.match(/^State \d+:/gm)?.length ?? 0) - 1 : undefined;
  return { violated, completed: ok || violated, distinct: distinct ? Number(distinct) : undefined, depth, ms: r.ms, tail: ok || violated ? '' : r.out.slice(-600) };
}

/** Every final delivery order the model reaches: `delivered` in every Done state (replay/tlc/ReplayFinals.tla). */
export function tlcFinals(wl: string, flush: boolean, timeoutMs = 600_000) {
  const cfg = `CONSTANT Workload = "${wl}"\nCONSTANT Flush = ${flush ? 'TRUE' : 'FALSE'}\nSPECIFICATION Spec\nVIEW View\nINVARIANT\n  FinalsShown\n`;
  const r = runTlc('ReplayFinals', cfg, { timeoutMs });
  const finals = new Set<string>();
  for (const m of r.out.matchAll(/<<"FINAL", \[(.*?)\]>>/g)) {
    const rec: Record<string, string[]> = {};
    for (const f of m[1]!.matchAll(/(\w+) \|-> <<(.*?)>>/g)) rec[f[1]!] = f[2] ? f[2].split(',').map((s) => s.trim().replace(/"/g, '')) : [];
    finals.add(JSON.stringify(Object.fromEntries(Object.keys(rec).sort().map((k) => [k, rec[k]]))));
  }
  const ok = /Model checking completed\. No error has been found/.test(r.out);
  const distinct = [...r.out.replace(/,/g, '').matchAll(/(\d+) distinct states found/g)].at(-1)?.[1];
  return { finals, completed: ok, distinct: distinct ? Number(distinct) : undefined, ms: r.ms, tail: ok ? '' : r.out.slice(-800) };
}
