// Using remote objects and promises through the generated runtime.
// Run from ocapn/:  node examples/remote-objects.ts
import { Ref } from '../gen/session/index.ts';
import type { Settlement } from '../gen/session/index.ts';
import { sturdyRef } from '../gen/locators/index.ts';
import { makePeer, locationOf, run, printWire, wire } from './network.ts';

const utf8 = (s: string) => new TextEncoder().encode(s);
const text = (v: unknown): string =>
  v instanceof Ref ? `a Ref (${v.type})`
    : typeof v === 'object' && v !== null && 'fields' in v && Array.isArray(v.fields) ? `error ${JSON.stringify(v.fields[0])}`
      : JSON.stringify(v);
const tell = (label: string) => (s: Settlement) =>
  console.log(`  ${label}: ${s.state}${s.state === 'fulfilled' ? ` ${text(s.value)}` : s.state === 'broken' ? ` ${text(s.reason)}` : ''}`);

const alice = makePeer('alice');
const bob = makePeer('bob');
const carol = makePeer('carol');

// ---------------------------------------------------------------------------------------------
console.log('1. Bob makes an object and serves it under a name');
// An object is a function: it is called with a message's arguments and returns the result.
const greeter = bob.vat.makeObject((args) => `Hello, ${String(args[0])}!`);
bob.register(utf8('greeter'), greeter);

// ---------------------------------------------------------------------------------------------
console.log('2. Alice gets a reference from a sturdyref, and sends to it at once');
// `enliven` returns a promise Ref straight away. No connection exists yet; the peer dials Bob.
const greeterAtBob = alice.enliven(sturdyRef(locationOf('bob'), utf8('greeter')));
// A message can be sent to the promise before it resolves; it waits there and then follows.
const greeting = alice.vat.send(greeterAtBob, ['Alice'], { answer: true }); // answer: true -> a promise for the result
alice.vat.whenSettled(greeting!, tell('greeting'));
run();
printWire();

// ---------------------------------------------------------------------------------------------
console.log('3. Pipelining: send to the answer of a message before the answer exists');
const factory = bob.vat.makeObject((args) => {
  const model = String(args[0]);
  return bob.vat.makeObject(() => `Vroom! I am a ${model}.`); // returns a new object
});
bob.register(utf8('factory'), factory);
const factoryAtBob = alice.enliven(sturdyRef(locationOf('bob'), utf8('factory')));
const car = alice.vat.send(factoryAtBob, ['roadster'], { answer: true }); // a promise for the car
const noise = alice.vat.send(car!, [], { answer: true });                 // sent to the promise, one round trip in all
alice.vat.whenSettled(noise!, tell('noise'));
run();
printWire();

// ---------------------------------------------------------------------------------------------
console.log('4. Passing your own object: a callback');
const log: string[] = [];
const listener = alice.vat.makeObject((args) => { log.push(String(args[0])); return true; });
const ticker = bob.vat.makeObject((args) => {
  const subscriber = args[0];
  if (subscriber instanceof Ref) bob.vat.send(subscriber, ['tick']); // no answer wanted: returns undefined
  return true;
});
bob.register(utf8('ticker'), ticker);
alice.vat.send(alice.enliven(sturdyRef(locationOf('bob'), utf8('ticker'))), [listener]);
run();
console.log(`  alice's listener received: ${JSON.stringify(log)}`);
printWire();

// ---------------------------------------------------------------------------------------------
console.log('5. Reading a result: `settlement` looks, `whenSettled` asks');
tell('settlement(greeting) now')(alice.vat.settlement(greeting!));
const carRef = alice.vat.settlement(car!);
console.log(`  the car is ${carRef.state === 'fulfilled' && carRef.value instanceof Ref ? `a Ref of type ${carRef.value.type}` : carRef.state}`);

// ---------------------------------------------------------------------------------------------
console.log('6. Passing a promise of your own, and resolving it later');
const inbox: Ref[] = [];
const waiter = bob.vat.makeObject((args) => { if (args[0] instanceof Ref) inbox.push(args[0]); return true; });
bob.register(utf8('waiter'), waiter);
const { promise, resolver } = alice.vat.makePromise();
alice.vat.send(alice.enliven(sturdyRef(locationOf('bob'), utf8('waiter'))), [promise]);
run();
console.log(`  bob received a Ref of type ${inbox[0]!.type}`);
printWire();
console.log('  bob only looks: nothing is sent, and it stays pending whatever alice does');
alice.vat.resolve(resolver, 'the value');
run();
tell('bob settlement(p) after alice resolved')(bob.vat.settlement(inbox[0]!));
printWire();
console.log('  bob asks with whenSettled: one op:listen goes out, alice answers');
bob.vat.whenSettled(inbox[0]!, tell('bob whenSettled(p)'));
bob.vat.whenSettled(inbox[0]!, tell('bob whenSettled(p), asked again'));
run();
printWire();

// ---------------------------------------------------------------------------------------------
console.log('7. A handler that throws: the answer is broken with the message');
const picky = bob.vat.makeObject(() => { throw new Error('I only take numbers'); });
bob.register(utf8('picky'), picky);
const refused = alice.vat.send(alice.enliven(sturdyRef(locationOf('bob'), utf8('picky'))), ['x'], { answer: true });
alice.vat.whenSettled(refused!, tell('refused'));
run();
wire.length = 0;

// ---------------------------------------------------------------------------------------------
console.log('8. Giving up a reference');
// References are held until the application releases them; nothing is collected by itself.
if (carRef.state === 'fulfilled' && carRef.value instanceof Ref) alice.vat.release(carRef.value);
run();
printWire();

// ---------------------------------------------------------------------------------------------
console.log('9. Handing a reference to a third peer');
// Alice passes Bob's greeter to Carol as an ordinary argument. Carol's peer connects to Bob.
const seen: Ref[] = [];
const hall = carol.vat.makeObject((args) => { if (args[0] instanceof Ref) seen.push(args[0]); return true; });
carol.register(utf8('hall'), hall);
const greeterRef = alice.vat.settlement(greeterAtBob);
if (greeterRef.state === 'fulfilled') alice.vat.send(alice.enliven(sturdyRef(locationOf('carol'), utf8('hall'))), [greeterRef.value]);
run();
const viaCarol = carol.vat.send(seen[0]!, ['Carol'], { answer: true });
carol.vat.whenSettled(viaCarol!, tell('carol calls the greeter she was handed'));
run();
printWire();

// ---------------------------------------------------------------------------------------------
console.log('10. With flushing on: an answer that was shortened is pending until you ask');
// Dave asks Erin's relay. The relay answers with the promise of a question it asks Dave back,
// and Dave's object answers that one with a reference to an object of Erin's.
const dave = makePeer('dave', { flush: true });
const erin = makePeer('erin', { flush: true });
const desk = erin.vat.makeObject(() => 'at the desk');
const home = dave.vat.makeObject((args) => args[1] ?? false);   // answers with the Ref it was given
const relay = erin.vat.makeObject((args) => (args[0] instanceof Ref ? erin.vat.send(args[0], ['ping', desk], { answer: true })! : false));
erin.register(utf8('relay'), relay);
const relayed = dave.vat.send(dave.enliven(sturdyRef(locationOf('erin'), utf8('relay'))), [home], { answer: true });
run();
printWire();
tell('settlement(relayed), nobody asked')(dave.vat.settlement(relayed!));
dave.vat.whenSettled(relayed!, tell('whenSettled(relayed)'));
run();
printWire();
