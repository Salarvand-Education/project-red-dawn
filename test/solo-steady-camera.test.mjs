import assert from 'node:assert/strict';
import test from 'node:test';
import { PerspectiveCamera } from 'three';
import { Player } from '../src/player/Player.js';

function makePlayer(steadyCamera) {
  const events = [];
  const input = {
    sprint: false,
    jump: false,
    getMove(out) { out.x = 0; out.y = 1; },
    consumeLook(out) { out.x = 0; out.y = 0; },
    isSprinting() { return this.sprint; },
    consume(action) { return action === 'jump' && this.jump; },
  };
  const world = { getGroundHeightAt: () => 0, isWallAt: () => false };
  const camera = new PerspectiveCamera(70, 2, 0.1, 900);
  const player = new Player(camera, input, { emit: (...event) => events.push(event) }, world);
  player.steadyCamera = steadyCamera;
  return { player, input, events, camera };
}

function checkMotion(normal, steady, frames) {
  let foundBob = false;
  for (let frame = 0; frame < frames; frame++) {
    normal.player.update(1 / 60);
    steady.player.update(1 / 60);
    assert.deepEqual(steady.player.position.toArray(), normal.player.position.toArray());
    assert.deepEqual(steady.player.velocity.toArray(), normal.player.velocity.toArray());
    assert.deepEqual(steady.camera.rotation.toArray(), normal.camera.rotation.toArray());
    assert.equal(steady.camera.position.y, steady.player.position.y + 1.7);
    assert.equal(steady.camera.fov, 70);
    foundBob ||= Math.abs(normal.camera.position.y - (normal.player.position.y + 1.7)) > 0.005;
  }
  return foundBob;
}

test('Steady camera removes bob and sprint zoom without changing movement, footsteps or jumps', () => {
  const normal = makePlayer(false);
  const steady = makePlayer(true);
  assert.equal(checkMotion(normal, steady, 120), true, 'default walk bobs');
  assert.equal(normal.camera.fov, 70, 'default walking FOV is unchanged');
  normal.input.sprint = steady.input.sprint = true;
  assert.equal(checkMotion(normal, steady, 120), true, 'default sprint bobs');
  assert(normal.camera.fov > 75, 'default sprint widens FOV');
  normal.input.jump = steady.input.jump = true;
  checkMotion(normal, steady, 1);
  assert(steady.player.position.y > 0, 'real jumps still move the view');
  normal.input.jump = steady.input.jump = false;
  checkMotion(normal, steady, 60);
  assert.deepEqual(steady.events, normal.events);
  assert(steady.events.some(([name]) => name === 'audio:footstep'));
  assert(steady.events.some(([name]) => name === 'audio:land'));
});

test('enabling Steady camera while sprint zoom is active restores base FOV on the next frame', () => {
  const run = makePlayer(false);
  run.input.sprint = true;
  for (let frame = 0; frame < 120; frame++) run.player.update(1 / 60);
  assert(run.camera.fov > 75);
  run.player.steadyCamera = true;
  run.player.update(1 / 60);
  assert.equal(run.camera.fov, 70);
  assert.equal(run.camera.position.y, run.player.position.y + 1.7);
  run.player.steadyCamera = false;
  for (let frame = 0; frame < 120; frame++) run.player.update(1 / 60);
  assert(run.camera.fov > 75);
});
