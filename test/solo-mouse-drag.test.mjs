import assert from 'node:assert/strict';
import test from 'node:test';
import { InputManager } from '../src/core/InputManager.js';

function inputFixture(options) {
  globalThis.window = Object.assign(new EventTarget(), { matchMedia: () => ({ matches: true }) });
  globalThis.document = Object.assign(new EventTarget(), { body: { classList: { toggle() {} } }, pointerLockElement: null });
  const canvas = new EventTarget();
  const events = [];
  const input = new InputManager(canvas, { emit: (...data) => events.push(data) }, options);
  input.setActive(true);
  const press = (x = 200, y = 150) => input._onMouseDown({ button: 0, clientX: x, clientY: y, preventDefault() {} });
  const release = (target = canvas) => input._onMouseUp({ button: 0, target });
  const move = (x, y, movementX, movementY) => input._onMouseMove({ clientX: x, clientY: y, movementX, movementY });
  const look = () => { const point = {}; input.consumeLook(point); return point; };
  return { input, canvas, events, press, release, move, look };
}

test('uncaptured click tolerates small jitter, emits one action at release and keeps stationary hold for mining', () => {
  const { input, press, release, move, look } = inputFixture();
  press();
  assert(input.isInteractHeld());
  assert.equal(input.consume('interact'), false);
  move(201, 151);
  assert.deepEqual(look(), { x: 0, y: 0 });
  release();
  assert.equal(input.isInteractHeld(), false);
  assert(input.consume('interact'));
  assert.equal(input.consume('interact'), false);
});

test('crossing the threshold sends accumulated look, stops mining and cannot interact even when dragged back', () => {
  const { input, press, release, move, look } = inputFixture();
  press();
  move(202, 150);
  move(205, 150);
  assert.deepEqual(look(), { x: 5, y: 0 });
  assert.equal(input.isInteractHeld(), false);
  move(200, 150);
  assert.deepEqual(look(), { x: -5, y: 0 });
  release();
  assert.equal(input.consume('interact'), false);
});

test('release on UI, blur and switching to touch clear pending clicks; keyboard and locked mouse still interact on down', () => {
  const { input, canvas, press, release, move, look } = inputFixture();
  press(); release({});
  assert.equal(input.consume('interact'), false);
  press(); input._onBlur(); release();
  assert.equal(input.consume('interact'), false);
  press(); input.setTouchMode('on'); release();
  assert.equal(input.consume('interact'), false);
  assert.equal(input.isInteractHeld(), false);
  input.setInteractHeld(true); assert(input.isInteractHeld());
  input.setInteractHeld(false);
  input.setTouchMode('off');
  input._onKeyDown({ code: 'KeyE', preventDefault() {} });
  assert(input.consume('interact'));
  assert(input.isInteractHeld());
  input._onKeyUp({ code: 'KeyE' });
  document.pointerLockElement = canvas;
  input._onLockChange();
  press();
  assert(input.consume('interact'));
  move(200, 150, 7, -3);
  assert.deepEqual(look(), { x: 7, y: -3 });
  release();
  assert.equal(input.consume('interact'), false);
});

test('a pointer-lock reacquisition does not turn the initial drag into an interaction', () => {
  const { input, canvas, press, release, move, look, events } = inputFixture();
  press();
  assert.deepEqual(events.at(-1), ['input:canvasclick']);
  document.pointerLockElement = canvas;
  input._onLockChange();
  move(200, 150, 6, 1);
  assert.deepEqual(look(), { x: 6, y: 1 });
  release();
  assert.equal(input.consume('interact'), false);
  assert.equal(input.isInteractHeld(), false);
});


test('touch HUD Tab moves focus without removing gameplay inventory shortcuts', () => {
  const hudButton = {};
  const { input, canvas } = inputFixture({ nativeHudTab: target => target === hudButton });
  const press = (code, target, shiftKey = false) => {
    let prevented = false;
    input._onKeyDown({ code, target, shiftKey, preventDefault() { prevented = true; } });
    input._onKeyUp({ code });
    return prevented;
  };
  input.setTouchMode('on');
  assert.equal(press('Tab', hudButton), false);
  assert.equal(press('Tab', hudButton, true), false);
  assert.equal(input.consume('inventory'), false);
  assert.equal(press('Tab', canvas), true);
  assert.equal(input.consume('inventory'), true);
  assert.equal(press('KeyI', hudButton), false);
  assert.equal(input.consume('inventory'), true);
  input.setTouchMode('off');
  assert.equal(press('Tab', hudButton), true);
  assert.equal(input.consume('inventory'), true);
});

test('keyboard sprint holds by default and while solo toggle is unavailable', () => {
  const { input } = inputFixture();
  const shift = { code: 'ShiftLeft', preventDefault() {} };
  assert.equal(input.isSprinting(), false);
  input._onKeyDown(shift);
  assert.equal(input.isSprinting(), true);
  input._onKeyUp(shift);
  assert.equal(input.isSprinting(), false);
  input.setSprintToggle(true);
  input._onKeyDown(shift);
  assert.equal(input.isSprinting(), true);
  input._onKeyUp(shift);
  assert.equal(input.isSprinting(), false);
});

test('solo sprint changes on standalone Shift releases, not repeats or chords, and clears on pause or blur', () => {
  const { input } = inputFixture({ canUseSprintToggle: () => true });
  const left = { code: 'ShiftLeft', preventDefault() {} };
  const right = { ...left, code: 'ShiftRight' };
  input.setSprintToggle(true);
  input._onKeyDown(left);
  assert.equal(input.isSprinting(), false);
  input._onKeyDown({ ...left, repeat: true });
  input._onKeyUp(left);
  assert.equal(input.isSprinting(), true);
  input._onKeyDown(right);
  input._onKeyDown({ ...right, code: 'Tab', shiftKey: true });
  input._onKeyUp(right);
  assert.equal(input.isSprinting(), true);
  input._onKeyDown(left);
  input._onKeyDown(right);
  input._onKeyUp(left);
  input._onKeyUp(right);
  assert.equal(input.isSprinting(), true);
  input._onKeyDown(right);
  input._onKeyUp(right);
  assert.equal(input.isSprinting(), false);
  input._onKeyDown(left);
  input._onKeyUp(left);
  input.setActive(false);
  input.setActive(true);
  assert.equal(input.isSprinting(), false);
  input._onKeyDown(left);
  input._onKeyUp(left);
  assert.equal(input.isSprinting(), true);
  input._onBlur();
  assert.equal(input.isSprinting(), false);
  input._onKeyDown(left);
  input.setSprintToggle(false);
  input._onKeyUp(left);
  assert.equal(input.isSprinting(), false);
});
