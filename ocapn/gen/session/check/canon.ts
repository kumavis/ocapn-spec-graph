// Canonical text of values, operations and settlements, closed-world: only
// the fields the contract names are read; Refs print by first-seen index in a
// registry, so two engines compare by the identities they hand out.
import type { Op, Descriptor } from '../../messages/index.ts';

export const hex = (b: Uint8Array): string => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');

export class Registry<R extends object> {
  readonly refs: R[] = [];
  readonly index = new Map<R, number>();
  readonly isRef: (x: unknown) => x is R;
  readonly typeOf: (r: R) => string;
  /** called with each new registration's text (`new R<n>:<type>`) */
  readonly onNew: (text: string) => void;
  constructor(isRef: (x: unknown) => x is R, typeOf: (r: R) => string, onNew: (text: string) => void) {
    this.isRef = isRef; this.typeOf = typeOf; this.onNew = onNew;
  }
  id(r: R): number {
    let i = this.index.get(r);
    if (i === undefined) {
      i = this.refs.length;
      this.refs.push(r);
      this.index.set(r, i);
      this.onNew(`new R${i}:${this.typeOf(r)}`);
    }
    return i;
  }
}

function descText(d: Descriptor): string {
  switch (d.type) {
    case 'desc:import-object': case 'desc:import-promise': case 'desc:export': case 'desc:answer':
      return `${d.type}:${d.position}`;
    case 'desc:handoff-give':
      return `give(${hex(d.receiverKey)},${d.exporterLocation.transport}:${d.exporterLocation.designator},${hex(d.session)},${hex(d.gifterSide)},${hex(d.giftId)})`;
    case 'desc:handoff-receive':
      return `receive(${hex(d.receivingSession)},${hex(d.receivingSide)},${d.handoffCount},${descText(d.signedGive)})`;
    case 'desc:sig-envelope':
      return `sig(${descText(d.signed)},${hex(d.signature)})`;
  }
}

/** Canonical text of a Value or Syrup value; Refs through `reg` (registering new ones). */
export function canon<R extends object>(x: unknown, reg: Registry<R> | undefined): string {
  if (reg && reg.isRef(x)) return `R${reg.id(x)}`;
  if (x instanceof Uint8Array) return `b'${hex(x)}'`;
  if (Array.isArray(x)) return `[${x.map((c: unknown) => canon(c, reg)).join(',')}]`;
  if (typeof x === 'bigint') return `${x}n`;
  if (typeof x === 'number') return Object.is(x, -0) ? 'f-0' : `f${String(x)}`;
  if (typeof x === 'string') return JSON.stringify(x);
  if (typeof x === 'boolean') return x ? 't' : 'f';
  if (typeof x === 'symbol') return `'${Symbol.keyFor(x) ?? `?${x.description ?? ''}`}`;
  if (typeof x === 'object' && x !== null) {
    if ('kind' in x && x.kind === 'struct' && 'entries' in x && Array.isArray(x.entries)) {
      return `{${x.entries.map((e: unknown) => (Array.isArray(e) ? `${canon(e[0], reg)}:${canon(e[1], reg)}` : '?')).join(',')}}`;
    }
    if ('kind' in x && x.kind === 'record' && 'label' in x && 'fields' in x && Array.isArray(x.fields)) {
      return `<${canon(x.label, reg)}|${x.fields.map((f: unknown) => canon(f, reg)).join(',')}>`;
    }
    if ('type' in x && (x.type === 'desc:handoff-give' || x.type === 'desc:handoff-receive' || x.type === 'desc:sig-envelope')) {
      // narrow: x.type is one of the handoff descriptor types, so x is the typed descriptor the contract hands out
      return `D(${descText(x as Descriptor)})`;
    }
    if (reg === undefined && 'type' in x) return `REF?(${String(x.type)})`;
  }
  return `?${typeof x}`;
}

/** Canonical text of an operation, reading only the fields of its type. */
export function canonOp(op: Op): string {
  switch (op.type) {
    case 'op:start-session':
      return `start(${op.captpVersion},${hex(op.sessionPubkey)},${op.acceptableLocation.designator},${hex(op.acceptableLocationSig)})`;
    case 'op:deliver':
      return `deliver(${descText(op.to)},${canon(op.args, undefined)},${String(op.answerPos)},${op.resolveMe === false ? 'f' : descText(op.resolveMe)})`;
    case 'op:abort': return `abort(${JSON.stringify(op.reason)})`;
    case 'op:listen': return `listen(${descText(op.to)},${descText(op.resolver)},${String(op.wantsPartial)})`;
    case 'op:gc-exports': return `gcE([${op.exportPositions.join(',')}],[${op.wireDeltas.join(',')}])`;
    case 'op:gc-answers': return `gcA([${op.answerPositions.join(',')}])`;
    case 'op:flush': return `flush(${descText(op.to)},${descText(op.confirm)})`;
    case 'op:get': return `get(${descText(op.receiver)},${op.fieldName},${op.newAnswerPos})`;
    case 'op:index': return `index(${descText(op.receiver)},${op.index},${op.newAnswerPos})`;
    case 'op:untag': return `untag(${descText(op.receiver)},${op.tag},${op.newAnswerPos})`;
  }
}

export function canonSettlement<R extends object>(s: unknown, reg: Registry<R>): string {
  if (typeof s !== 'object' || s === null || !('state' in s)) return '?settlement';
  if (s.state === 'pending') return 'pending';
  if (s.state === 'fulfilled' && 'value' in s) return `fulfilled ${canon(s.value, reg)}`;
  if (s.state === 'broken' && 'reason' in s) return `broken ${canon(s.reason, reg)}`;
  return '?settlement';
}
