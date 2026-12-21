import assert from 'node:assert/strict';
import test from 'node:test';
import { createGame } from './harness.mjs';

function tower(detailed = true) {
  const game = createGame();
  game.inventory.restore({ items: { iron: 8, silicon: 3 } });
  assert(game.place('wind_turbine', 15, 15));
  game.build.world.detailedRefundAdvice = () => detailed;
  const [wind] = game.build.buildings;
  const feedback = [];
  game.bus.on('toast', message => feedback.push(message));
  return { game, wind, feedback };
}

test('dismantle reports the exact additional space and keeps all stock until an atomic refund fits', () => {
  const { game, wind, feedback } = tower();
  game.inventory.restore({ items: { iron: 997, silicon: 3 } });
  const structure = game.build.serialize();
  const reject = (expected) => {
    const inventory = game.inventory.serialize();
    assert.equal(game.build.remove(wind), false);
    assert.equal(feedback.at(-1), expected);
    assert.deepEqual(game.inventory.serialize(), inventory);
    assert.deepEqual(game.build.serialize(), structure);
    assert(game.scene.children.includes(wind.group));
  };
  reject('Make room for Iron: free 2 units.');
  assert(game.inventory.remove('iron', 1));
  reject('Make room for Iron: free 1 unit.');
  assert(game.inventory.remove('iron', 1));
  assert.equal(game.build.remove(wind), true);
  assert.equal(feedback.at(-1), 'Removed Wind Turbine (materials refunded)');
  assert.deepEqual(game.inventory.serialize(), { items: { iron: 999, silicon: 4 } });
  assert.deepEqual(game.build.serialize(), []);
});

test('no solo advice outside its scope, and earlier dismantle guards still win', () => {
  const { game, wind, feedback } = tower(false);
  game.inventory.restore({ items: { iron: 999, silicon: 3 } });
  assert.equal(game.build.remove(wind), false);
  assert.equal(feedback.at(-1), 'Make room for Iron before dismantling.');
  game.build.world.detailedRefundAdvice = () => true;
  game.build.world.structureRemovalGuard = () => ({ ok: false, text: 'Earlier structure guard.' });
  assert.equal(game.build.remove(wind), false);
  assert.equal(feedback.at(-1), 'Earlier structure guard.');
  assert.deepEqual(game.inventory.serialize(), { items: { iron: 999, silicon: 3 } });
  assert(game.build.buildings.includes(wind));
});
