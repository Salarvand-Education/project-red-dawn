import assert from 'node:assert/strict';
import test from 'node:test';
import { PerspectiveCamera, Scene, Vector3 } from 'three';
import { EventBus } from '../src/core/EventBus.js';
import { Interaction } from '../src/gameplay/Interaction.js';
import { Inventory } from '../src/player/Inventory.js';

function fixture({ tap = true, iron = 0 } = {}) {
  const bus = new EventBus(), scene = new Scene(), camera = new PerspectiveCamera(), inventory = new Inventory(bus);
  inventory.restore(iron ? { items: { iron } } : {});
  const ore = { id: 'fixture-iron', type: 'iron', mineProgress: 0, alive: true, remaining: 3 };
  const point = new Vector3(0, 0, -2);
  let target = ore, pressed = false, held = false, html = '';
  const interaction = new Interaction({ bus, scene, camera, inventory,
    hud: { setPrompt: value => { html = value; }, setTargetState() {} },
    input: { consume: action => action === 'interact' && pressed, isInteractHeld: () => held },
    resources: { pick: () => target?.alive ? { node: target, point, distance: 2 } : null,
      mine: node => { node.alive = --node.remaining > 0; return { ok: true, depleted: !node.alive }; } },
    buildSystem: { pick: () => null, world: {} }, particles: { burst() {} } });
  interaction.tapMiningEnabled = () => tap;
  const step = (dt, input = {}) => {
    pressed = Boolean(input.pressed);
    held = Boolean(input.held);
    interaction.update(dt, 1, camera);
  };
  return { ore, bus, step, inventory, interaction, setTarget: node => { target = node; }, prompt: () => html };
}

test('one tap completes one unit without holding, and does not queue units or auto-repeat', () => {
  const { ore, step, inventory, interaction } = fixture();
  step(.2, { pressed: true });
  step(.2, { pressed: true });
  assert.equal(ore.remaining, 3);
  step(.2);
  assert.equal(ore.remaining, 2);
  assert.equal(interaction.beam.visible, false);
  step(1.6, { held: true });
  assert.equal(inventory.count('iron'), 1);
  step(1.6, { pressed: true });
  assert.equal(ore.remaining, 1);
  assert.equal(ore.mineProgress, 0);
  assert.equal(inventory.count('iron'), 2);
});

test('looking away or resetting input cancels the pending unit, without moving progress between nodes', () => {
  const { ore, bus, step, setTarget, inventory, interaction } = fixture();
  const second = { ...ore, id: 'other-iron', mineProgress: 0 };
  step(.2, { pressed: true });
  setTarget(second);
  step(1);
  assert.equal(second.mineProgress, 0);
  setTarget(ore);
  step(1);
  assert.equal(ore.mineProgress, .4);
  step(.1, { pressed: true });
  bus.emit('input:reset');
  assert.equal(interaction.beam.visible, false);
  step(1);
  assert.equal(ore.remaining, 3);
  assert.equal(inventory.count('iron'), 0);
});

test('requests respect suit capacity and the default mode still holds to mine', () => {
  const packed = fixture({ iron: 999 });
  packed.step(.8, { pressed: true });
  assert.match(packed.prompt(), /Suit storage is full/);
  assert.equal(packed.ore.remaining, 3);
  const held = fixture({ tap: false });
  held.step(.1, { pressed: true });
  held.step(.9);
  assert.equal(held.ore.remaining, 3);
  held.step(.95, { held: true });
  assert.equal(held.ore.remaining, 1);
});
