import test from 'node:test';
import assert from 'node:assert/strict';
import { buildProps } from '../props.mjs';
import { createSession, step } from '../session.mjs';
import { createTrack } from '../track.mjs';

function driveOpening(mode, weather, turn, release, lift = Infinity) {
  const track = createTrack(() => 12, 'lake');
  const {colliders} = buildProps(track);
  const {game, select, start, tick} = createSession({
    mount: () => ({track, colliders, obstacles: colliders}),
    effects: {reset() {}},
  });
  select('lake', weather);
  start(mode);
  const car = game.player;
  for (let i = 0; i < 11 / step && car.race.progress < 112; i++) {
    const s = car.race.progress;
    tick({throttle: s < lift ? 1 : 0, steer: s >= turn && s < release ? -1 : 0});
    assert.equal(car.impact, 0, `${mode} hit a barrier or rival at ${s} m`);
    assert.ok(track.nearest(car.x, car.z).distance <= track.halfWidth, `${mode} left the road at ${s} m`);
  }
  assert.ok(car.race.progress >= 112 && car.speed > 14);
  assert.ok(Math.cos(car.yaw - track.at(car.race.progress).yaw) > .94, 'exit heading within 20 degrees');
  assert.equal(car.race.resetAt, -Infinity);
}

test('Lake Run allows an early or late turn-in under power, and a lift before the bend', () => {
  driveOpening('time', 'sunrise', 38, 92);
  driveOpening('race', 'sunrise', 44, 100);
  driveOpening('time', 'sunrise', 41, 96, 14);
});

test('a full-throttle wet start clears the front row and the first bend', () => {
  driveOpening('race', 'storm', 41, 96);
});
