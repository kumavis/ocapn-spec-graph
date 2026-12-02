// Targets: what a unit is written in and how it is checked; the registry of the targets a
// project uses.
//
// One spec graph drives units of more than one target. Everything else (the lock, status,
// staleness, plan, redfirst, the lock forms, recheck, holes, trace and impact) is the same for
// every target; what differs sits behind the interface of target-api.ts. A target is known by
// the name nodes and constraints use (`target:`, `targets:`), a plain string.
//
// Which constraints apply is the constraint's `targets:` (default: the default target), read
// by specgraph.ts's inScope. Which files are implementation is the same rule for every target:
// everything outside check/ (and outside the tool's records and evidence).
//
// Two targets are built in for now: `ts` (TypeScript, node --test; tools/ts/) and `tla` (TLA+
// models checked with TLC; tools/tla/). Each module's default export is a TargetFactory; the
// targets are made on first use, never while the modules are still evaluating (they and the
// core import each other).

import { ID_SRC, cmp, listFiles, parseIdList, relTo, runSupervised, runSupervisedAsync, runSupervisedBatch, sha256, unitFiles } from './specgraph.ts';
import { type Host, TARGET_API, type Target, type TargetFactory } from './target-api.ts';
import tlaFactory from './tla/target.ts';
import tsFactory from './ts/target.ts';

export type { Target } from './target-api.ts';

/** The target of a node that does not name one, and of a constraint without `targets:`. */
export const DEFAULT_TARGET = 'ts';

/** What the core lends a target. */
export function host(): Host {
  return { runSupervised, runSupervisedAsync, runSupervisedBatch, unitFiles, parseIdList, ID_SOURCE: ID_SRC, sha256, listFiles, relTo, cmp };
}

/** A target from its factory, or the errors that refuse it. */
export function makeTarget(factory: TargetFactory, name: string): Target | { errors: string[] } {
  const t = factory(host(), name);
  if ('errors' in t) return t;
  if (t.api !== TARGET_API) return { errors: [`target '${name}' implements target API ${String(t.api)}, not ${TARGET_API}`] };
  return t;
}

let builtins: Target[] | null = null;

/** The targets this tool knows, in the order messages list them. */
export function targets(): readonly Target[] {
  if (builtins === null) {
    builtins = [];
    for (const [factory, name] of [[tsFactory, 'ts'], [tlaFactory, 'tla']] as const) {
      const t = makeTarget(factory, name);
      if ('errors' in t) throw new Error(t.errors.join('; '));
      builtins.push(t);
    }
  }
  return builtins;
}

/** The evidence directories of every known target. */
export const evidenceDirs = (): string[] => [...new Set(targets().flatMap((t) => t.evidenceDirs))];

/** The names of the known targets, in order. */
export const targetNames = (): string[] => targets().map((t) => t.name);

/** The target called `name`; the default target for a name no target has (the graph reports it). */
export function targetNamed(name: string): Target {
  const all = targets();
  return all.find((t) => t.name === name) ?? all.find((t) => t.name === DEFAULT_TARGET) ?? (all[0] as Target);
}

/** The target of unit `id`: its node's, or the default target for a unit without a node. */
export function targetOf(spec: { nodes: ReadonlyMap<string, { target: string }> }, id: string): Target {
  return targetNamed(spec.nodes.get(id)?.target ?? DEFAULT_TARGET);
}
