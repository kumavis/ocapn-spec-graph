// The session module as the peer sees it inside the harness: the real module (load.ts names it),
// re-exported unchanged, except that a Vat created by `createVat` adds `flush` to the options of
// every `openSession` call, as the harness's current policy says. The peer calls `vat.openSession`
// exactly once, synchronously, inside `accept` (peer node, PEER-CONN-1 and PEER-CONN-2), so the
// harness sets the policy just before each `accept`.
//
// `vatExtra` exists only for the transcription's control mode (`__mode: 'pr277'` of
// research/ts-flush-replay/ref.ts); the generated unit is never given anything extra.
const real: any = await import((globalThis as any).__ocapnReplaySessionUrl);

export const Ref = real.Ref;
export const SessionError = real.SessionError;
export const MAX_VALUE_DEPTH = real.MAX_VALUE_DEPTH;

let nextFlush: boolean | undefined;
let vatExtra: Record<string, unknown> = {};
/** The `flush` option the next `openSession` call receives (undefined: none). */
export function setNextSessionFlush(f: boolean | undefined) { nextFlush = f; }
export function setVatExtra(extra: Record<string, unknown>) { vatExtra = extra; }

export function createVat(options: any) {
  const vat = real.createVat({ ...options, ...vatExtra });
  return new Proxy(vat, {
    get(target, prop) {
      if (prop === 'openSession') {
        return (o: any) => target.openSession(nextFlush === undefined ? o : { ...o, flush: nextFlush });
      }
      const v = Reflect.get(target, prop, target);
      return typeof v === 'function' ? v.bind(target) : v;
    },
  });
}
