import test from 'node:test';
import assert from 'node:assert/strict';
import { createDriver } from '../ai.mjs';
import { createCar, stepCar } from '../physics.mjs';
import { createCollisions } from '../collisions.mjs';
import { createRace } from '../race.mjs';
import { createTrack } from '../track.mjs';
import { buildProps } from '../props.mjs';

const track = createTrack(() => 12);
const dt = 1 / 120;

function simulatePack(difficulty, track) {
  const {colliders} = buildProps(track);
  const collide = createCollisions(colliders);
  const grid = [[-15, -2.35], [-7, -2.35], [-9, 2.35], [-17, 2.35]];
  const cars = grid.map(([s, offset], id) => ({...createCar(track.at(s, offset)), id, ai: true}));
  const drivers = cars.map(car => createDriver(car.id || 2, track, colliders, difficulty));
  const race = createRace(track, cars, 1);
  for (let tick = 1; tick <= track.length / (9 * dt) && cars.some(c => !c.race.finished); tick++) {
    for (const car of cars) {
      if (car.race.finished) car.safe = 1;
      else stepCar(car, drivers[car.id](car, cars, dt), track, dt);
    }
    collide(cars, dt);
    race.update(dt, tick * dt);
  }
  for (const car of cars) {
    assert.ok(car.race.finished, `car ${car.id} stopped at ${car.race.s} m`);
    assert.equal(car.race.resetAt, -Infinity, `car ${car.id} required a reset`);
  }
  return Math.min(...cars.slice(1).map(car => car.race.finishTime));
}

test('the full pack finishes unaided and each difficulty has a distinct pace', () => {
  const pro = simulatePack('pro', track);
  const club = simulatePack('club', track);
  const rookie = simulatePack('rookie', track);
  assert.ok(pro + 3 < club && club + 6 < rookie, `fastest laps: ${pro}, ${club}, ${rookie}`);
});

test('rivals allow more braking distance on wet gravel', () => {
  // Hold a steady 90 km/h approaching the first turn and compare brake points.
  function brakePoint(wet) {
    const driver = createDriver(1, {...track, wet}, [], 'pro');
    const car = createCar(track.at(-25));
    car.speed = car.forwardSpeed = 25;
    for (let s = -25; s < 60; s += car.speed * dt) {
      Object.assign(car, track.at(s));
      car.vx = 25 * Math.sin(car.yaw);
      car.vz = -25 * Math.cos(car.yaw);
      if (driver(car, [car], dt).brake > 0) return s;
    }
    assert.fail('driver did not brake before the first corner');
  }
  assert.ok(brakePoint(1) < brakePoint(0));
});

test('rivals clear the mountain descent and the wet Sunsteppe jumps in traffic', () => {
  simulatePack('pro', createTrack(() => 12, 'frost'));
  simulatePack('pro', {...createTrack(() => 12, 'sun'), wet: 1});
});

test('a Pro driver clears the Sunsteppe ramp and lands before the ridge turn', () => {
  const sun = createTrack(() => 12, 'sun');
  const drive = createDriver(2, sun, [], 'pro');
  const car = createCar(sun.at(-15, -2.35));
  let clearance = 0;
  for (let tick = 0; tick < 6 / dt; tick++) {
    stepCar(car, drive(car, [car], dt), sun, dt);
    const road = sun.nearest(car.x, car.z);
    assert.ok(road.distance < sun.halfWidth);
    if (road.s < 55) clearance = Math.max(clearance, car.y - sun.height(car.x, car.z));
    if (road.s > 55 && road.s < 70) assert.ok(car.grounded);
  }
  assert.ok(clearance > .8, `jump clearance was ${clearance} m`);
  assert.ok(sun.nearest(car.x, car.z).s > 70);
});

test('a rival sees and passes a stalled car across the timing line', () => {
  const car = createCar(track.at(-30));
  const stalled = createCar(track.at(0));
  const drive = createDriver(1, track);
  const collide = createCollisions([]);
  const cars = [car, stalled];
  for (let tick = 0; tick < 8 / dt; tick++) {
    stepCar(car, drive(car, cars, dt), track, dt);
    collide(cars, dt);
  }
  const pos = track.nearest(car.x, car.z);
  assert.ok(pos.s > 10 && pos.s < track.length / 2);
  assert.equal(stalled.speed, 0);
  assert.ok(track.nearest(stalled.x, stalled.z).distance < .001);
});

test('a spun rival turns around under its own power', () => {
  const car = createCar(track.at(120));
  car.yaw += Math.PI;
  const drive = createDriver(1, track);
  for (let tick = 0; tick < 8 / dt; tick++) {
    stepCar(car, drive(car, [car], dt), track, dt);
    assert.ok(track.nearest(car.x, car.z).distance < track.halfWidth);
  }
  assert.ok(track.nearest(car.x, car.z).s > 140);
});
