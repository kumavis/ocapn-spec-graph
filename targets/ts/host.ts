// What the ts target uses of the tool's core, without importing it at run time: the services
// the core lends a target (`host`, handed to the factory, which keeps it here), and small
// copies of pure helpers.

import { createHash } from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';
import type { Host } from '../../workflow/tools/target-api.ts';

let lent: Host | null = null;

/** Keep the host the core hands the factory. */
export function setHost(h: Host): void {
  lent = h;
}

/** The host the factory was given. */
export function host(): Host {
  if (lent === null) throw new Error('the ts target was used before its factory ran: no host');
  return lent;
}

// Lent by the core.

export const runSupervised = (...a: Parameters<Host['runSupervised']>): ReturnType<Host['runSupervised']> => host().runSupervised(...a);
export const runSupervisedAsync = (...a: Parameters<Host['runSupervisedAsync']>): ReturnType<Host['runSupervisedAsync']> => host().runSupervisedAsync(...a);
/** The unit's files (unit-relative path → absolute), the core's records and evidence left out. */
export const unitFiles = (root: string, id: string): Map<string, string> => host().unitFiles(root, id);
export const parseIdList = (s: string): { ids: string[]; rest: string } => host().parseIdList(s);

// Copies.

/** How long a unit's tests may run before their process group is killed (the core's default). */
export const TEST_TIMEOUT_MS = 10 * 60 * 1000;

export const sha256 = (data: string | Buffer): string => createHash('sha256').update(data).digest('hex');
export const toPosix = (p: string): string => p.split(path.sep).join('/');
export const relTo = (root: string, abs: string): string => toPosix(path.relative(root, abs));
export const isInside = (target: string, dir: string): boolean => target === dir || target.startsWith(dir + path.sep);
export const splitLines = (text: string): string[] => text.split(/\r?\n/);
export const unitDirOf = (root: string, id: string): string => path.join(root, 'gen', id);
/** An implementation file: a unit file outside check/. */
export const isImplFile = (rel: string): boolean => !rel.startsWith('check/');
export const plural = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`;
export const firstLine = (s: string, n = 100): string => (s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s);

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
