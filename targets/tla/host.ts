// What the tla target uses of the tool's core, without importing it at run time: the services
// the core lends a target (`host`, handed to the factory, which keeps it here), and small
// copies of pure helpers.

import * as fs from 'node:fs';
import * as path from 'node:path';
import type { Host } from '../../workflow/tools/target-api.ts';

let lent: Host | null = null;
/** The name the project's config gives this target ('tla' until the factory says otherwise). */
let name = 'tla';

/** Keep the host the core hands the factory, and the target's name. */
export function setHost(h: Host, as: string): void {
  lent = h;
  name = as;
}

/** The name the project's config gives this target. */
export const ownName = (): string => name;

/** The host the factory was given. */
export function host(): Host {
  if (lent === null) throw new Error('the tla target was used before its factory ran: no host');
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

function unquote(s: string): string {
  const t = s.trim();
  if (t.length >= 2 && ((t.startsWith('"') && t.endsWith('"')) || (t.startsWith("'") && t.endsWith("'")))) return t.slice(1, -1);
  return t;
}

/**
 * A frontmatter flow mapping, `{ key: value, key: [a, b] }`: values are single words, quoted
 * strings (which may hold commas and brackets) or lists of words. Used for `diagram:`.
 */
export function parseFlowMapping(s: string): { map: Map<string, string | string[]> } | { error: string } {
  const t = s.trim();
  if (!t.startsWith('{') || !t.endsWith('}')) return { error: 'must be a mapping, e.g. { history: hist }' };
  const inner = t.slice(1, -1).trim();
  const map = new Map<string, string | string[]>();
  if (inner === '') return { map };
  const parts: string[] = [];
  let depth = 0;
  let cur = '';
  // Inside a quoted value (a regular expression, say) brackets and commas are text.
  let quote = '';
  for (const ch of inner) {
    if (quote !== '') {
      if (ch === quote) quote = '';
      cur += ch;
      continue;
    }
    if ((ch === '"' || ch === "'") && cur.trim().endsWith(':')) quote = ch;
    if (ch === '[') depth++;
    if (ch === ']') depth--;
    if (ch === ',' && depth === 0) {
      parts.push(cur);
      cur = '';
    } else cur += ch;
  }
  parts.push(cur);
  for (const part of parts) {
    const m = /^\s*([A-Za-z_][\w-]*)\s*:\s*(.*?)\s*$/.exec(part);
    if (!m) return { error: `has a malformed entry '${part.trim()}' (expected key: value)` };
    const key = m[1] ?? '';
    const raw = m[2] ?? '';
    if (map.has(key)) return { error: `names '${key}' twice` };
    if (raw.startsWith('[')) {
      if (!raw.endsWith(']')) return { error: `has an unterminated list for '${key}'` };
      const items = raw.slice(1, -1).split(',').map(unquote).filter((x) => x !== '');
      map.set(key, items);
    } else if (raw === '') return { error: `has no value for '${key}'` };
    else map.set(key, unquote(raw));
  }
  return { map };
}
