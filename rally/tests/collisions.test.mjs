import test from 'node:test';
import assert from 'node:assert/strict';
import { createCar, stepCar } from '../physics.mjs';
import { createCollisions } from '../collisions.mjs';

const dt = 1 / 120;
const car = (x, z, yaw = 0) => createCar({x, y: 0, z, yaw});
const close = (x, y) => assert.ok(Math.abs(x - y) < 1e-6, `${x} ≠ ${y}`);

test('a rear-end collision transfers momentum and separates both bumpers', () => {
  const a = car(0, 0), b = car(0, -4);
  a.vz = -25;
  b.vz = -5;
  createCollisions([])([a, b], dt);
  close(a.z - b.z, 4.12);
  close(a.vz + b.vz, -30);
  assert.ok(b.vz < a.vz && b.vz > -25);
  for (const c of [a, b]) {
    close(c.yawRate, 0);
    close(c.speed, -c.vz);
    close(c.forwardSpeed, c.speed);
    close(c.impact, 1);
  }
});

test('diagonally staggered cars can clear a rounded corner or clip it', () => {
  const a = car(0, 0), b = car(1.8, -4);
  const collide = createCollisions([]);
  collide([a, b], dt);
  close(a.x, 0);
  close(a.z, 0);
  b.x = 1.5;
  a.vz = -24;
  collide([a, b], dt);
  assert.ok(a.x < 0 && a.z > 0);
  close(Math.hypot(b.x - a.x - 1.18, a.z - b.z - 3.44), .68);
  assert.ok(a.vx < 0 && a.vz < 0);
  close(a.vx + b.vx, 0);
  assert.ok(Math.abs(a.yawRate) > .05 && Math.abs(a.yawRate) <= 2);
});

test('a sideways scrape loses some speed but releases when moving away', () => {
  const a = car(0, 0, Math.PI / 2);
  a.vx = 30;
  a.vz = 3;
  const collide = createCollisions([{x: 0, z: 1.2, r: .4}]);
  collide([a], dt);
  close(a.z, -.13);
  assert.ok(a.vx < 30 && a.vx > 28 && a.vz < 0);
  a.z = 0;
  a.impact = 0;
  const {vx, vz, yawRate} = a;
  collide([a], dt);
  close(a.z, -.13);
  close(a.vx, vx);
  close(a.vz, vz);
  close(a.yawRate, yawRate);
  close(a.impact, 0);
});

test('reset protection skips other cars and still blocks trees across grid cells', () => {
  const a = car(-6.1, 0, Math.PI / 2), b = car(-6.1, 0);
  a.safe = 1;
  a.vx = 36;
  const collide = createCollisions([{x: -4, z: 0, r: .2}]);
  collide([a, b], dt);
  close(a.x, -6.26);
  assert.ok(a.vx < 0 && a.vx > -10);
  close(b.x, -6.1);
  close(b.impact, 0);
  a.safe = 0;
  collide([a, b], dt);
  assert.ok(Math.hypot(b.x + 6.1, b.z) > .5);
});

test('full throttle against a tree settles and reverse backs out', () => {
  const a = car(0, 0);
  const track = {height: () => 0, nearest: () => ({offset: 0}), halfWidth: 6};
  const collide = createCollisions([{x: 0, z: -3, r: .3}]);
  for (let i = 0; i < 360; i++) {
    stepCar(a, {throttle: 1}, track, dt);
    collide([a], dt);
    assert.ok(a.z >= -.640001);
  }
  close(a.z, -.64);
  close(a.impact, 0);
  for (let i = 0; i < 200; i++) {
    stepCar(a, {brake: 1}, track, dt);
    collide([a], dt);
  }
  assert.ok(a.z > 1 && a.forwardSpeed < 0);
});
