// Property checks of the Receiver: gives received in any interleaving with turns, application
// messages and the exporter's connection events become promises that withdraw in order, with
// messages to each promise following its withdrawal.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runReceiverCase } from './receiver-model.ts';

test('PEER-RCV-1, PEER-RCV-2, PEER-RCV-3, PEER-RCV-4: generated gives withdraw as specified and messages to their promises follow the withdrawal', () => {
  let withdrawals = 0;
  let messages = 0;
  for (let seed = 1; seed <= 60; seed++) {
    const run = runReceiverCase(seed, 40);
    assert.deepStrictEqual(run.problems, [], `seed ${seed}`);
    withdrawals += run.withdrawals;
    messages += run.messages;
  }
  assert.ok(withdrawals > 100 && messages > 100, `the generator withdraws (${withdrawals}) and sends (${messages})`);
});

test('PEER-DIAL-1, PEER-DIAL-3, PEER-DIAL-4: requests for one exporter wait on one dial and run in order when it is established; a failed dial breaks its requests', () => {
  for (let seed = 201; seed <= 240; seed++) {
    const run = runReceiverCase(seed, 25);
    assert.deepStrictEqual(run.problems, [], `seed ${seed}`);
  }
});
