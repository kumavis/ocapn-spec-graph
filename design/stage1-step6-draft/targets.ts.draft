// Targets: what a unit is written in and how it is checked; the loader of the targets a project
// uses.
//
// One spec graph drives units of more than one target. Everything else (the lock, status,
// staleness, plan, redfirst, the lock forms, recheck, holes, trace and impact) is the same for
// every target; what differs sits behind the interface of target-api.ts. A target is known by
// the name nodes and constraints use (`target:`, `targets:`), a plain string.
//
// A project names its targets in spec/config.json:
//
//   { "targets": { "<name>": "<module path, relative to the spec root>", ... }, "defaultTarget": "<name>" }
//
// Each module's default export is a TargetFactory; it is loaded synchronously (require of an ES
// module), so loading a project stays synchronous. `defaultTarget` is the target of a node
// without `target:` and of a constraint without `targets:`.
//
// TEMPORARY (until the targets move out of workflow/): a project whose config has no `targets`
// gets the two built-in targets, `ts` (tools/ts/) and `tla` (tools/tla/), with `ts` the default,
// as before targets were configurable.

import * as fs from 'node:fs';
import { createRequire } from 'node:module';
import * as path from 'node:path';
import { ID_SRC, type Issue, cmp, isPlainObject, listFiles, parseIdList, relTo, runSupervised, runSupervisedAsync, runSupervisedBatch, sha256, unitFiles } from './specgraph.ts';
import { type Host, TARGET_API, type Target, type TargetFactory } from './target-api.ts';
import tlaFactory from './tla/target.ts';
import tsFactory from './ts/target.ts';

export type { Target } from './target-api.ts';

/** The default target of a project without `targets` in its config (the built-in fallback). */
export const DEFAULT_TARGET = 'ts';

/** The targets a project uses. */
export interface ProjectTargets {
  list: readonly Target[];
  /** The target of a node without `target:`; null when the config declares targets but no default. */
  defaultTarget: string | null;
  /** The config declares its targets (false: the built-in fallback). */
  declared: boolean;
  errors: Issue[];
}

/** What the core lends a target. */
export function host(): Host {
  return { runSupervised, runSupervisedAsync, runSupervisedBatch, unitFiles, parseIdList, ID_SOURCE: ID_SRC, sha256, listFiles, relTo, cmp };
}

/** A target from its factory, or the errors that refuse it. */
export function makeTarget(factory: TargetFactory, name: string): Target | { errors: string[] } {
  const t = factory(host(), name);
  if ('errors' in t) return t;
  if (t.api !== TARGET_API) return { errors: [`implements target API ${String(t.api)}, not ${TARGET_API}`] };
  if (t.name !== name) return { errors: [`calls itself '${t.name}', not the name the config gives it`] };
  return t;
}

let builtins: Target[] | null = null;

/** The built-in targets (the fallback), in the order messages list them. */
export function builtinTargets(): readonly Target[] {
  if (builtins === null) {
    const made: Target[] = [];
    for (const [factory, name] of [[tsFactory, 'ts'], [tlaFactory, 'tla']] as const) {
      const t = makeTarget(factory, name);
      if ('errors' in t) throw new Error(`built-in target '${name}': ${t.errors.join('; ')}`);
      made.push(t);
    }
    builtins = made;
  }
  return builtins;
}

const requireHere = createRequire(import.meta.url);

/**
 * The targets spec/config.json names, loaded; the built-in targets when it names none. Errors
 * (a module that is missing, fails to load, exports no factory, implements another API, or
 * claims a command or evidence directory another target has) are graph errors of spec/config.json.
 * JSON syntax errors are loadSelective's to report.
 */
export function loadProjectTargets(root: string): ProjectTargets {
  const file = 'spec/config.json';
  const abs = path.join(root, file);
  let v: unknown;
  try {
    v = fs.existsSync(abs) ? JSON.parse(fs.readFileSync(abs, 'utf8')) : undefined;
  } catch {
    v = undefined;
  }
  const errors: Issue[] = [];
  const err = (message: string): void => {
    errors.push({ file, line: 0, message });
  };
  const cfg = isPlainObject(v) ? v : {};
  const dv = cfg['defaultTarget'];
  if (dv !== undefined && (typeof dv !== 'string' || dv === '')) err(`'defaultTarget' must be a target name (got ${JSON.stringify(dv)})`);
  const named = typeof dv === 'string' && dv !== '' ? dv : null;
  const tv = cfg['targets'];
  if (tv === undefined) {
    const list = builtinTargets();
    if (named !== null && !list.some((t) => t.name === named)) err(`'defaultTarget' names '${named}', which is not a target (expected ${list.map((t) => t.name).join(', ')})`);
    return { list, defaultTarget: named ?? DEFAULT_TARGET, declared: false, errors };
  }
  const list: Target[] = [];
  if (!isPlainObject(tv)) err("'targets' must be an object: { \"<name>\": \"<module path, relative to the spec root>\" }");
  else {
    for (const [name, p] of Object.entries(tv)) {
      const bad = (why: string): void => err(`target '${name}': ${why}`);
      if (!/^[a-z][a-z0-9-]*$/.test(name)) {
        bad('a target name is lowercase letters, digits and hyphens, starting with a letter');
        continue;
      }
      if (typeof p !== 'string' || p === '') {
        bad('must be the path of its module, relative to the spec root');
        continue;
      }
      const modPath = path.resolve(root, p);
      if (modPath.split(path.sep).includes('node_modules')) {
        bad(`${p} is under node_modules, where Node does not run TypeScript: copy the target directory into the repository, as for workflow/`);
        continue;
      }
      if (!fs.existsSync(modPath)) {
        bad(`${p} does not exist`);
        continue;
      }
      let mod: unknown;
      try {
        mod = requireHere(modPath);
      } catch (e) {
        const code = isPlainObject(e) && typeof e['code'] === 'string' ? e['code'] : '';
        bad(code === 'ERR_REQUIRE_ASYNC_MODULE' ? `${p} uses top-level await, so it cannot be loaded synchronously` : `${p} failed to load: ${e instanceof Error ? e.message.split('\n')[0] ?? '' : String(e)}`);
        continue;
      }
      const factory: unknown = isPlainObject(mod) ? mod['default'] : undefined;
      if (typeof factory !== 'function') {
        bad(`${p} has no default export that makes the target (a TargetFactory of tools/target-api.ts)`);
        continue;
      }
      // narrow: a module's default export, checked to be a function, called as the interface says
      const t = makeTarget(factory as TargetFactory, name);
      if ('errors' in t) {
        for (const e of t.errors) bad(e);
        continue;
      }
      list.push(t);
    }
  }
  // Two targets may not claim the same command or evidence directory.
  for (const [what, of] of [['command', (t: Target) => Object.keys(t.commands ?? {})], ['evidence directory', (t: Target) => [...t.evidenceDirs]]] as const) {
    const seen = new Map<string, string>();
    for (const t of list) {
      for (const x of of(t)) {
        const prev = seen.get(x);
        if (prev !== undefined) err(`targets '${prev}' and '${t.name}' both claim the ${what} '${x}'`);
        else seen.set(x, t.name);
      }
    }
  }
  if (named !== null && !list.some((t) => t.name === named)) err(`'defaultTarget' names '${named}', which is not a configured target (${list.map((t) => t.name).join(', ') || 'none'})`);
  return { list, defaultTarget: named, declared: true, errors };
}

/** The project's targets, as its loaded spec records them. */
interface HasTargets {
  targetList: readonly Target[];
  defaultTarget: string | null;
  nodes: ReadonlyMap<string, { target: string }>;
}

/** The evidence directories of the built-in targets (never hashed into a lock). */
export const evidenceDirs = (): string[] => [...new Set(builtinTargets().flatMap((t) => t.evidenceDirs))];

/** The project's target called `name`; the default (or first) target for a name no target has (the graph reports it). */
export function targetNamed(spec: Omit<HasTargets, 'nodes'>, name: string): Target {
  const all = spec.targetList.length > 0 ? spec.targetList : builtinTargets();
  return all.find((t) => t.name === name) ?? all.find((t) => t.name === spec.defaultTarget) ?? (all[0] as Target);
}

/** The target of unit `id`: its node's, or the default target for a unit without a node. */
export function targetOf(spec: HasTargets, id: string): Target {
  return targetNamed(spec, spec.nodes.get(id)?.target ?? spec.defaultTarget ?? '');
}
