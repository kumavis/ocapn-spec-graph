// Records every timer the unit under test starts (a helper module, not a check).
// Imported before the unit by timers.test.ts, so that the unit's own imports of
// node:timers, node:timers/promises and the globals all see the spies. A call is
// the unit's when its stack has a frame in gen/netlayer-tcp/ outside check/.
import timers from 'node:timers';
import timersPromises from 'node:timers/promises';
import net from 'node:net';
import { syncBuiltinESMExports } from 'node:module';

export const unitTimerCalls: string[] = [];

function fromUnit(): string | null {
  const saved = Error.stackTraceLimit;
  Error.stackTraceLimit = 50;
  const stack = new Error('timer').stack ?? '';
  Error.stackTraceLimit = saved;
  const lines = stack.split('\n').slice(1);
  for (const l of lines) {
    if (/[\\/]gen[\\/]netlayer-tcp[\\/]/.test(l) && !/[\\/]gen[\\/]netlayer-tcp[\\/]check[\\/]/.test(l)) return l.trim();
  }
  return null;
}

const origSetTimeout = globalThis.setTimeout;
const origSetInterval = globalThis.setInterval;
const origPromiseSetTimeout = timersPromises.setTimeout;
const origPromiseSetInterval = timersPromises.setInterval;
const origSocketSetTimeout = net.Socket.prototype.setTimeout;

function note(kind: string): void {
  const where = fromUnit();
  if (where !== null) unitTimerCalls.push(`${kind} at ${where}`);
}

const spySetTimeout: typeof globalThis.setTimeout = Object.assign(
  (...args: Parameters<typeof globalThis.setTimeout>) => { note('setTimeout'); return origSetTimeout(...args); },
  { __promisify__: origSetTimeout.__promisify__ },
);
const spySetInterval: typeof globalThis.setInterval = (...args: Parameters<typeof globalThis.setInterval>) => {
  note('setInterval');
  return origSetInterval(...args);
};
globalThis.setTimeout = spySetTimeout;
globalThis.setInterval = spySetInterval;
timers.setTimeout = spySetTimeout;
timers.setInterval = spySetInterval;
timersPromises.setTimeout = function spyPromiseSetTimeout<T = void>(delay?: number, value?: T, options?: timers.TimerOptions): Promise<T> {
  note('timers/promises.setTimeout');
  return origPromiseSetTimeout<T>(delay, value, options);
};
timersPromises.setInterval = function spyPromiseSetInterval<T = void>(delay?: number, value?: T, options?: timers.TimerOptions): NodeJS.AsyncIterator<T> {
  note('timers/promises.setInterval');
  return origPromiseSetInterval<T>(delay, value, options);
};
net.Socket.prototype.setTimeout = function setTimeoutSpy(this: net.Socket, ...args: Parameters<net.Socket['setTimeout']>): net.Socket {
  if (args[0] !== 0) note(`socket.setTimeout(${String(args[0])})`);
  return origSocketSetTimeout.apply(this, args);
};
syncBuiltinESMExports();
