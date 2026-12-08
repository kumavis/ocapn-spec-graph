// Reading, copying and converting Values (SES-VAL-1 to SES-VAL-3), with an
// explicit stack so that no walk recurses on input depth (SES-NQ-2).

import type { DescHandoffGive, DescHandoffReceive, DescSigEnvelope } from '../messages/index.ts';
import type { PeerLocator } from '../locators/index.ts';
import type { SyrupValue, SyrupRecord } from '../syrup/index.ts';
import { record, symbol } from '../syrup/index.ts';
import { Ref } from './model.ts';
import type { Value, ValueList, HandoffDesc } from './model.ts';

interface Frame<I, O> {
  readonly x: I;
  readonly kids: readonly I[];
  readonly out: O[];
  i: number;
}

/**
 * Rebuilds a tree bottom-up: `children` gives a container's children in walk
 * order (undefined for a leaf), `leaf` maps each leaf in walk order (depth-first
 * pre-order), `build` assembles a container from its mapped children. Also
 * returns the depth (SES-VAL-1: a leaf 0, an empty container 1).
 */
export function transform<I, O>(
  root: I,
  children: (x: I) => readonly I[] | undefined,
  leaf: (x: I) => O,
  build: (x: I, kids: O[]) => O,
): { readonly out: O; readonly depth: number } {
  const top = children(root);
  if (top === undefined) return { out: leaf(root), depth: 0 };
  const stack: Frame<I, O>[] = [{ x: root, kids: top, out: [], i: 0 }];
  let depth = 1;
  for (;;) {
    const f = stack[stack.length - 1]!;
    if (f.i < f.kids.length) {
      const c = f.kids[f.i++]!;
      const ck = children(c);
      if (ck === undefined) {
        f.out.push(leaf(c));
      } else {
        stack.push({ x: c, kids: ck, out: [], i: 0 });
        if (stack.length > depth) depth = stack.length;
      }
    } else {
      stack.pop();
      const built = build(f.x, f.out);
      const parent = stack[stack.length - 1];
      if (parent === undefined) return { out: built, depth };
      parent.out.push(built);
    }
  }
}

// ---------- Values (SES-VAL-1) ----------

export function isValueList(x: Value): x is ValueList {
  return Array.isArray(x);
}

function isSyrupList(x: SyrupValue): x is readonly SyrupValue[] {
  return Array.isArray(x);
}

/** A handoff descriptor leaf of a Value, or undefined. */
export function asHandoff(x: Value): HandoffDesc | undefined {
  if (typeof x !== 'object' || x instanceof Ref || x instanceof Uint8Array || isValueList(x)) return undefined;
  if ('kind' in x) return undefined;
  if (x.type === 'desc:sig-envelope' || x.type === 'desc:handoff-give' || x.type === 'desc:handoff-receive') return x;
  return undefined;
}

// req: SES-VAL-1
export function valueKids(x: Value): readonly Value[] | undefined {
  if (typeof x !== 'object' || x instanceof Ref || x instanceof Uint8Array) return undefined;
  if (isValueList(x)) return x;
  if ('kind' in x) {
    if (x.kind === 'struct') {
      const kids: Value[] = [];
      for (const [k, v] of x.entries) kids.push(k, v);
      return kids;
    }
    if (x.kind === 'record') return [x.label, ...x.fields];
  }
  return undefined;
}

function frozenLocator(l: PeerLocator): PeerLocator {
  const h = l.hints;
  const hints = h === false ? false : Object.freeze(h.map((e) => Object.freeze([e[0], e[1]] as const)));
  return Object.freeze({ kind: 'peer', transport: l.transport, designator: l.designator, hints } as const);
}

function frozenGive(g: DescHandoffGive): DescHandoffGive {
  return Object.freeze({
    type: 'desc:handoff-give', receiverKey: g.receiverKey, exporterLocation: frozenLocator(g.exporterLocation),
    session: g.session, gifterSide: g.gifterSide, giftId: g.giftId,
  } as const);
}

function frozenReceive(r: DescHandoffReceive): DescHandoffReceive {
  const e = r.signedGive;
  return Object.freeze({
    type: 'desc:handoff-receive', receivingSession: r.receivingSession, receivingSide: r.receivingSide,
    handoffCount: r.handoffCount,
    signedGive: Object.freeze({ type: 'desc:sig-envelope', signed: frozenGive(e.signed), signature: e.signature } as const),
  } as const);
}

function frozenEnvelope(e: DescSigEnvelope): DescSigEnvelope {
  const s = e.signed;
  const signed = s.type === 'desc:handoff-give' ? frozenGive(s) : frozenReceive(s);
  return Object.freeze({ type: 'desc:sig-envelope', signed, signature: e.signature } as const);
}

/**
 * A leaf of a Value as the engine hands it out: a handoff descriptor becomes
 * a deeply frozen copy (its byte arrays kept), so the embedder's object is not
 * changed; every other leaf is kept.
 */
// req: SES-VAL-2, SES-HOOK-2, SES-SET-2
export function frozenLeaf(x: Value): Value {
  const h = asHandoff(x);
  if (h === undefined) return x;
  if (h.type === 'desc:handoff-give') return frozenGive(h);
  if (h.type === 'desc:handoff-receive') return frozenReceive(h);
  return frozenEnvelope(h);
}

/** Rebuilds a Value container, deeply frozen, from its copied children. */
export function buildValue(x: Value, kids: Value[]): Value {
  if (typeof x === 'object' && !(x instanceof Ref) && !(x instanceof Uint8Array) && !isValueList(x) && 'kind' in x) {
    if (x.kind === 'struct') {
      const entries: (readonly [Value, Value])[] = [];
      for (let i = 0; i + 1 < kids.length; i += 2) entries.push(Object.freeze([kids[i]!, kids[i + 1]!] as const));
      return Object.freeze({ kind: 'struct', entries: Object.freeze(entries) } as const);
    }
    return Object.freeze({ kind: 'record', label: kids[0]!, fields: Object.freeze(kids.slice(1)) } as const);
  }
  return Object.freeze(kids);
}

/** Rebuilds a Value container as a Syrup container from its written children (SES-VAL-3). */
export function buildSyrupFromValue(x: Value, kids: SyrupValue[]): SyrupValue {
  if (typeof x === 'object' && !(x instanceof Ref) && !(x instanceof Uint8Array) && !isValueList(x) && 'kind' in x) {
    if (x.kind === 'struct') {
      const entries: (readonly [SyrupValue, SyrupValue])[] = [];
      for (let i = 0; i + 1 < kids.length; i += 2) entries.push([kids[i]!, kids[i + 1]!] as const);
      return { kind: 'struct', entries };
    }
    return { kind: 'record', label: kids[0]!, fields: kids.slice(1) };
  }
  return kids;
}

// ---------- Received Syrup values (SES-VAL-2) ----------

const DESC_LABELS: ReadonlySet<symbol> = new Set([
  'desc:import-object', 'desc:import-promise', 'desc:export', 'desc:answer',
  'desc:sig-envelope', 'desc:handoff-give', 'desc:handoff-receive',
].map((n) => symbol(n)));

export function isDescriptorRecord(x: SyrupValue): x is SyrupRecord {
  return typeof x === 'object' && !(x instanceof Uint8Array) && !isSyrupList(x) && x.kind === 'record'
    && typeof x.label === 'symbol' && DESC_LABELS.has(x.label);
}

/** Children of a received Syrup value; descriptor records are leaves (SES-VAL-2). */
export function syrupKids(x: SyrupValue): readonly SyrupValue[] | undefined {
  if (typeof x !== 'object' || x instanceof Uint8Array) return undefined;
  if (isSyrupList(x)) return x;
  if (x.kind === 'struct') {
    const kids: SyrupValue[] = [];
    for (const [k, v] of x.entries) kids.push(k, v);
    return kids;
  }
  if (typeof x.label === 'symbol' && DESC_LABELS.has(x.label)) return undefined;
  return [x.label, ...x.fields];
}

export function buildValueFromSyrup(x: SyrupValue, kids: Value[]): Value {
  if (typeof x === 'object' && !(x instanceof Uint8Array) && !isSyrupList(x)) {
    if (x.kind === 'struct') {
      const entries: (readonly [Value, Value])[] = [];
      for (let i = 0; i + 1 < kids.length; i += 2) entries.push(Object.freeze([kids[i]!, kids[i + 1]!] as const));
      return Object.freeze({ kind: 'struct', entries: Object.freeze(entries) } as const);
    }
    return Object.freeze({ kind: 'record', label: kids[0]!, fields: Object.freeze(kids.slice(1)) } as const);
  }
  return Object.freeze(kids);
}

// ---------- Break reasons (SES-OUT-2) ----------

// req: SES-OUT-2
export function err(s: string): Value {
  return record(symbol('desc:error'), [s]);
}

export const VOID: Value = record(symbol('void'), []);

export const SYM_FULFILL = symbol('fulfill');
export const SYM_BREAK = symbol('break');
export const SYM_FETCH = symbol('fetch');

const LONE_SURROGATE = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/;

/** The text of the break reason for a thrown value (SES-OBJ-2). */
// req: SES-OBJ-2
export function thrownText(x: unknown): string {
  if (x instanceof Error && typeof x.message === 'string' && !LONE_SURROGATE.test(x.message)) return x.message;
  return 'handler failed';
}
