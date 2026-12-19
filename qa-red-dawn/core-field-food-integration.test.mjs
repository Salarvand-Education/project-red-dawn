import assert from 'node:assert/strict';
import test from 'node:test';
import { createGame } from './harness.mjs';

test('real suit uses a ration for bounded health only and refuses to waste it at full health', () => {
  const game = createGame();
  game.inventory.add('field_ration',3);
  game.stats.restore({oxygen:21,hydration:15,health:61});
  assert(game.inventory.useSlot(2).ok);
  assert.deepEqual(game.stats.serialize(),{oxygen:21,hydration:15,health:83});
  assert(game.inventory.useSlot(2).ok);
  assert.deepEqual(game.stats.serialize(),{oxygen:21,hydration:15,health:100});
  assert(!game.inventory.useSlot(2).ok);
  assert.equal(game.inventory.count('field_ration'),1);
});
