// Run:  npm install && npm run demo      (in this folder)
import './lockdown.ts';
import { E, Far } from './eventual.ts';
import { join, locationOf, quiet, printWire, wire } from './net.ts';

const alice = join('alice');
const bob = join('bob');
const carol = join('carol');

// Bob serves an ordinary Far object.
let count = 0;
const seen: unknown[] = [];
bob.serve('greeter', Far('greeter', {
  greet: (name: string) => `Hello, ${name}!`,
  makeCounter: () => Far('counter', { incr: () => ++count }),
  subscribe: (listener: object) => { E(listener).notify('tick'); },
  later: async (p: Promise<unknown>) => { seen.push(await p); return 'got it'; },
  fail: () => { throw Error('I only take numbers'); },
}));

console.log('1. a call');
const greeter = alice.enliven(locationOf('bob'), 'greeter'); // a promise; usable at once
console.log('  ', await E(greeter).greet('Alice'));

console.log('2. pipelining: a call on a result that has not arrived');
wire.length = 0;
const counter = E(greeter).makeCounter();
console.log('  ', await E(counter).incr(), await E(counter).incr());

console.log('3. a callback');
const ticks: unknown[] = [];
await E(greeter).subscribe(Far('listener', { notify: (x: unknown) => { ticks.push(x); } }));
await quiet();
console.log('  ', ticks);

console.log('4. a promise as an argument: Bob awaits it, and his side listens without being told to');
wire.length = 0;
let resolve!: (v: unknown) => void;
const answer = E(greeter).later(new Promise((r) => { resolve = r; }));
await quiet();
printWire(/op:listen/);
resolve('the value');
console.log('  ', await answer, seen);

console.log('5. a handler that throws');
console.log('  ', await E(greeter).fail().catch((e: Error) => `rejected: ${e.message}`));

console.log('6. handing a reference to a third peer');
const got: object[] = [];
carol.serve('hall', Far('hall', { meet: (who: object) => { got.push(who); } }));
await E(alice.enliven(locationOf('carol'), 'hall')).meet(await greeter);
await quiet();
console.log('  ', await E(got[0]).greet('Carol'));

console.log('7. dropping a reference releases it');
await quiet(); wire.length = 0;
let car: unknown = await counter; // a presence of Bob's counter
car = undefined;
for (let i = 0; i < 5; i++) { globalThis.gc?.(); await quiet(); }
printWire(/gc-exports|gc-answers/);
