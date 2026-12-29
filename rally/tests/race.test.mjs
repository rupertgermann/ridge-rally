import test from 'node:test';
import assert from 'node:assert/strict';
import { createRace } from '../race.mjs';
import { createCar } from '../physics.mjs';

// A wrapped straight strip gives exact crossing times, including at the seam.
const wrap = s => ((s % 180) + 180) % 180;
const track = {
  length: 180, halfWidth: 6,
  at: (s, offset = 0) => ({ x: offset, y: 1, z: -s, s: wrap(s), yaw: 0 }),
  nearest: (x, z) => ({ s: wrap(-z), distance: Math.abs(x) }),
};

function run(laps = 1, grid = [-15]) {
  const cars = grid.map((s, id) => ({ ...createCar(track.at(s)), id, ai: id !== 0 }));
  const race = createRace(track, cars, laps);
  let time = 0;
  function tick(dt, ...distances) {
    distances.forEach((s, i) => { cars[i].z = -s; });
    time += dt;
    race.update(dt, time);
  }
  return { cars, race, tick, player: cars[0], r: cars[0].race };
}

test('grid order and a close finish are determined by distance and interpolated crossings', () => {
  const { race, cars, tick } = run(1, [-15, -7, -9, -17]);
  assert.deepEqual(race.order.map(c => c.id), [1, 2, 0, 3]);
  assert.deepEqual(cars.map(c => c.race.position), [3, 1, 2, 4]);
  for (let s = -11; s <= 179; s += 5) tick(.25, s, s - 1, s - 2, s - 3);
  assert.ok(Math.abs(cars[1].race.gap - .05) < 1e-9);
  tick(.25, 181, 186, 182, 180);
  assert.deepEqual(race.order.map(c => c.id), [1, 0, 2, 3]);
  assert.equal(cars[1].race.finishTime, 9.8125);
  assert.equal(cars[0].race.gap, .0625);
  tick(.25, 185, 190, 188, 192);
  assert.equal(cars[1].race.finishTime, 9.8125);
});

test('three timed laps retain matching sector benchmarks from the fastest lap', () => {
  const { r, tick } = run(3);
  for (let s = -10; s <= 180; s += 5) tick(.25, s);
  assert.equal(r.lap, 2);
  assert.equal(r.lapTime, 0);
  assert.equal(r.bestLap, 9.75);
  assert.equal(r.splitDelta, null);
  for (let s = 185; s <= 240; s += 5) tick(.25, s);
  assert.equal(r.split, 1);
  assert.equal(r.splitDelta, -.75);
  for (let s = 245; s <= 360; s += 5) tick(.25, s);
  for (let s = 365; s <= 540; s += 5) tick(.5, s);
  assert.equal(r.finished, true);
  assert.equal(r.progress, 540);
  assert.equal(r.lap, 3);
  assert.equal(r.bestLap, 9);
  assert.equal(r.lastLap, 18);
  assert.equal(r.splitDelta, 9);
  assert.deepEqual(r.lapTimes, [9.75, 9, 18]);
  assert.equal(r.finishTime, 36.75);
});

test('reversing over the stripe triggers a warning without earning a lap', () => {
  const { r, tick } = run();
  for (let s = -10; s <= 10; s += 5) tick(.25, s);
  for (let s = 5; s >= -10; s -= 5) tick(.25, s);
  assert.equal(r.wrongWay, true);
  assert.equal(r.progress, -10);
  for (let s = -5; s <= 10; s += 5) tick(.25, s);
  assert.equal(r.finished, false);
  assert.equal(r.wrongWay, false);
  assert.equal(r.missed, false);
});

test('a missed gate freezes progress until a two-second reset to the last safe point', () => {
  const { r, player, race, tick } = run();
  for (let s = -10; s <= 25; s += 5) tick(.25, s);
  player.x = 14;
  tick(.25, 30);
  assert.equal(r.missed, true);
  player.x = 0;
  tick(.25, 70);
  assert.equal(r.progress, 25);
  player.vz = -20;
  race.resetCar(player);
  assert.equal(player.safe, 3);
  assert.equal(player.vz, 0);
  assert.equal(r.missed, false);
  assert.equal(r.hold, 2);
  for (let i = 0; i < 8; i++) tick(.25, 31);
  assert.equal(player.z, -25);
  assert.equal(r.hold, 0);
  for (let s = 30; s <= 180; s += 5) tick(.25, s);
  assert.equal(r.finishTime, 12.25);
  assert.equal(r.finished, true);
});

test('cutting to a distant bend cannot advance standings and bots recover automatically', () => {
  const { r, tick, cars } = run(1, [-15, -7]);
  tick(1 / 120, 45, 50);
  assert.equal(r.missed, true);
  assert.equal(r.progress, -15);
  assert.equal(cars[1].race.hold, 2);
  assert.equal(cars[1].race.progress, -7);
});
