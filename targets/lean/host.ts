// What the lean target uses of the tool's core, without importing it at run time: the services
// the core lends a target (`host`, handed to the factory, which keeps it here), and small
// copies of pure helpers.

import * as fs from 'node:fs';
import * as path from 'node:path';
import type { Host } from '../../workflow/tools/target-api.ts';

let lent: Host | null = null;
/** The name the project's config gives this target ('lean' until the factory says otherwise). */
let name = 'lean';

/** Keep the host the core hands the factory, and the target's name. */
export function setHost(h: Host, as: string): void {
  lent = h;
  name = as;
}

/** The name the project's config gives this target. */
export const ownName = (): string => name;

/** The host the factory was given. */
export function host(): Host {
  if (lent === null) throw new Error('the lean target was used before its factory ran: no host');
  return lent;
}

// Lent by the core.

export const runSupervisedBatch = (...a: Parameters<Host['runSupervisedBatch']>): ReturnType<Host['runSupervisedBatch']> => host().runSupervisedBatch(...a);
/** The unit's files (unit-relative path → absolute), the core's records and evidence left out. */
export const unitFiles = (root: string, id: string): Map<string, string> => host().unitFiles(root, id);

// Copies.

export const relTo = (root: string, abs: string): string => path.relative(root, abs).split(path.sep).join('/');
export const unitDirOf = (root: string, id: string): string => path.join(root, 'gen', id);
export const firstLine = (s: string, n = 100): string => (s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s);
export const isPlainObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

export function cmp(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

export function listFiles(dir: string): string[] {
  const out: string[] = [];
  const walk = (d: string): void => {
    for (const e of fs.readdirSync(d, { withFileTypes: true }).sort((a, b) => cmp(a.name, b.name))) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.isFile()) out.push(p);
    }
  };
  if (fs.existsSync(dir)) walk(dir);
  return out;
}
