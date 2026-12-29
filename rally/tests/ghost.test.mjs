import test from 'node:test';
import assert from 'node:assert/strict';
import { createGhost } from '../ghost.mjs';

const track = {
  length: 85,
  at(s, offset) { return { x: offset, y: 1, z: -s, yaw: Math.PI - .1 }; },
};
function car(progress) {
  return { ...track.at(progress, -2.35), yaw: -Math.PI + .1, wheelSpin: 8, race: { progress } };
}

function storage(t, value = null) {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const store = {
    getItem: () => value,
    setItem: (_, data) => { value = data; },
  };
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: store });
  t.after(() => {
    if (descriptor) Object.defineProperty(globalThis, 'localStorage', descriptor);
    else delete globalThis.localStorage;
  });
  return store;
}

function lap(ghost, time) {
  ghost.start();
  ghost.record(car(-14), .1);
  ghost.record(car(35), time / 2);
  ghost.record(car(85), time + .001);
  return ghost.finish(time);
}

test('replays the fastest complete trial across sessions and interpolates through ±π', t => {
  storage(t);
  const ghost = createGhost(track);
  assert.equal(ghost.sample(0), null);
  assert.ok(lap(ghost, 10));
  assert.equal(lap(ghost, 12), false);
  const saved = createGhost(track);
  assert.equal(saved.best, 10);
  assert.equal(saved.sample(0).x, -2.35);
  const pose = saved.sample(.05);
  assert.ok(Math.abs(pose.yaw - Math.PI) < .001);
  assert.equal(pose.wheelSpin, 4);
  assert.equal(pose.z, 14.5);
  assert.equal(saved.sample(10).z, -85);
  assert.equal(saved.sample(10.01), null);
  assert.ok(lap(saved, 9));
  assert.equal(createGhost(track).best, 9);
});

test('delta uses first crossing of unwrapped distance after reversing', t => {
  storage(t);
  const ghost = createGhost(track);
  ghost.start();
  ghost.record(car(35), 5);
  ghost.record(car(30), 6);
  ghost.record(car(85), 11);
  ghost.finish(11);
  ghost.start();
  assert.equal(ghost.delta, null);
  ghost.record(car(35), 4);
  assert.equal(ghost.delta, -1);
  ghost.record(car(60), 9);
  assert.equal(ghost.delta, .5);
  ghost.start();
  assert.equal(ghost.finish(1), false);
  assert.equal(ghost.best, 11);
});

test('ignores malformed JSON, broken frame ordering, wrong course and invalid poses', t => {
  const store = storage(t, '{');
  const ghost = createGhost(track);
  assert.equal(ghost.best, 0);
  assert.ok(lap(ghost, 10));
  assert.equal(createGhost({ ...track, length: 88 }).best, 0);
  const data = JSON.parse(store.getItem());
  data.frames[1][0] = 0;
  store.setItem('', JSON.stringify(data));
  assert.equal(createGhost(track).best, 0);
  data.frames[1][0] = 100000;
  data.frames[1][2] = null;
  store.setItem('', JSON.stringify(data));
  assert.equal(createGhost(track).sample(0), null);
});

test('storage denial still permits a session best', t => {
  const store = storage(t);
  store.getItem = store.setItem = () => { throw new Error('denied'); };
  const ghost = createGhost(track);
  assert.ok(lap(ghost, 10));
  assert.equal(ghost.best, 10);
  assert.equal(ghost.sample(5).z, -35);
});

test('ghost saves millimetres of wheel travel and still loads prior bests without them', t => {
  const store = storage(t);
  const ghost = createGhost(track);
  ghost.start();
  ghost.record({...car(-14), wheelTravel:[-.09,.02,-.04,.03]}, .1);
  ghost.record(car(85), 10);
  assert.ok(ghost.finish(10));
  assert.deepEqual(createGhost(track).sample(.05).wheelTravel, [-.045,.01,-.02,.015]);
  const saved = JSON.parse(store.getItem());
  for (const row of saved.frames) row.length = 11;
  store.setItem('', JSON.stringify(saved));
  const legacy = createGhost(track);
  assert.equal(legacy.best, 10);
  assert.deepEqual(legacy.sample(.05).wheelTravel, [0,0,0,0]);
});
