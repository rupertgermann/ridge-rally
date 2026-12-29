import test from 'node:test';
import assert from 'node:assert/strict';
import { paceCall } from '../hud.mjs';
import { createTrack } from '../track.mjs';
import { calls } from '../calls.mjs';

test('a corner called before the line keeps one voice ID across it, but only for that lap', () => {
  const track = createTrack(() => 1, 'lake');
  const g = {
    track, phase: 'racing', time: 4, race: {laps: 2},
    player: {gear: 3, speed: 24, race: {}},
  };
  function at(progress) {
    Object.assign(g.player.race, {progress, s: track.at(progress).s});
    return paceCall(g);
  }
  const first = at(-3), second = at(track.length - 3);
  assert.match(first.key, /^L[1-6]$/);
  assert.equal(first.key, second.key);
  assert.notEqual(first.id, second.id);
  assert.equal(at(track.length + 3).id, second.id);
  assert.equal(at(2 * track.length - 3), null);
});

test('Lake Run leaves time to hear both the jump and the linked left before turn-in', () => {
  const track = createTrack(() => 1, 'lake');
  const speed = 30;
  const g = {
    track, phase: 'racing', time: 20, race: {laps: 1},
    player: {gear: 3, speed, race: {}},
  };
  const cues = [];
  let last;
  for (let s = 450; s < 540; s += speed / 60) {
    Object.assign(g.player.race, {s, progress: s});
    const cue = paceCall(g);
    if (cue && cue.id !== last) cues.push({...cue, s});
    last = cue?.id;
  }
  assert.deepEqual(cues.map(c => c.key), ['jump', 'L5']);
  const [jump, left] = cues;
  assert.ok((left.s - jump.s) / speed >= calls.jump[1]);
  assert.ok(left.d / speed >= calls.L5[1]);
});

test('Sunsteppe calls the right hairpin as the preceding left clears', () => {
  const track = createTrack(() => 1, 'sun');
  const g = {
    track, phase: 'racing', time: 16, race: {laps: 1},
    player: {gear: 2, speed: 18, race: {}},
  };
  function at(s) {
    Object.assign(g.player.race, {s, progress: s});
    return paceCall(g);
  }
  assert.equal(at(241.9).key, 'L2');
  const right = at(242.1);
  assert.equal(right.key, 'R1');
  assert.ok(right.d / g.player.speed > calls.R1[1]);
});
