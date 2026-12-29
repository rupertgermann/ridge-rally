import test from 'node:test';
import assert from 'node:assert/strict';
import { createClassification } from '../classify.mjs';
import { createTrack } from '../track.mjs';
import { createRace } from '../race.mjs';
import { createDriver } from '../ai.mjs';
import { createCar, stepCar } from '../physics.mjs';
import { createCollisions } from '../collisions.mjs';
import { createReplay } from '../replay.mjs';

const track = createTrack(() => 12);
const step = 1 / 120;

// Advance through every gate, leaving the rivals at known gaps on the straight.
function photoFinish(gaps, laps) {
  const cars = gaps.map((gap, id) => ({
    ...createCar(track.at(-15 - gap, id % 2 ? 2 : -2)), id, ai: id !== 0, safe: 0,
    name: 'Driver ' + id, color: '#ffffff',
  }));
  const race = createRace(track, cars, laps);
  const end = track.length * laps + .1;
  const ticks = Math.ceil((end + 15) / (25 * step));
  for (let i = 1; i <= ticks; i++) {
    for (const car of cars) {
      const pose = track.at(end - (ticks - i) * (end + 15) / ticks - gaps[car.id], car.id % 2 ? 2 : -2);
      Object.assign(car, pose);
    }
    race.update(step, i * step);
  }
  for (const car of cars) {
    const speed = car.id === 1 ? 5 : 29;
    car.vx = speed * Math.sin(car.yaw);
    car.vz = -speed * Math.cos(car.yaw);
    car.speed = car.forwardSpeed = speed;
    car.gear = speed < 10 ? 1 : 4;
    car.groundY = car.y;
  }
  return { track, cars, field: cars, race, player: cars[0], time: cars[0].race.finishTime };
}

test('rivals can pass after the player wins without changing the finish scene or replay', () => {
  const g = photoFinish([0, 9, 14], 2);
  const drivers = g.cars.map(car => car.ai && createDriver(car.id, track));
  const collide = createCollisions([]);
  const replay = createReplay();
  replay.record(g);
  const snapshot = replay.sample(g.time);
  const poses = () => g.cars.map(c => [c.x, c.y, c.z, c.yaw, ...c.wheelTravel]);
  const before = poses();
  const advance = createClassification(g, (field, race, time) => {
    for (const car of field) {
      assert.ok(car.ai && !car.race.finished);
      stepCar(car, drivers[car.id](car, field, step), track, step);
    }
    collide(field, step);
    race.update(step, time);
  });
  assert.equal(advance(0), null);
  assert.deepEqual(g.race.order.map(c => c.id), [0, 1, 2]);
  const rows = advance(Infinity);
  assert.deepEqual(rows.map(r => r.id), [0, 2, 1]);
  assert.ok(rows[0].finishTime === g.time && rows[1].finishTime > g.time && rows[2].finishTime > rows[1].finishTime);
  assert.equal(advance(), rows);
  assert.equal(g.race.order[0], g.player);
  assert.equal(g.race.order[1], g.field[2]);
  assert.equal(g.cars[1].race.position, 3);
  assert.equal(g.cars[1].race.finishTime, rows[2].finishTime);
  assert.deepEqual(poses(), before);
  assert.deepEqual(replay.sample(g.time), snapshot);
});

test('finishing last needs no additional physics and preserves the official times', () => {
  const g = photoFinish([0, -6, -10], 3);
  const times = g.race.order.map(c => c.race.finishTime);
  const rows = createClassification(g, () => assert.fail('unexpected traffic'))();
  assert.deepEqual(rows.map(r => r.finishTime), times);
  assert.equal(rows.at(-1).id, 0);
});

test('rivals still stalled after the grace period get DNF in progress order', () => {
  const g = photoFinish([0, 12, 6], 2);
  let count = 0;
  const rows = createClassification(g, () => count++)(Infinity);
  assert.equal(count, 120 / step);
  assert.deepEqual(rows.map(r => r.id), [0, 2, 1]);
  assert.deepEqual(rows.map(r => r.finishTime), [g.time, null, null]);
  assert.equal(g.race.order[1].race.dnf, true);
});
