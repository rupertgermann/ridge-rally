// Store poses independently of physics changes. At 20 Hz a minute of centimetre
// positions, milliradian angles and millimetre suspension travel uses ~88 KB.
const MAX_FRAMES = 12000;
const round = Math.round;
const cm = value => round(value * 100);
const milli = value => round((value ?? 0) * 1000);

function frame(car, time, progress) {
  return [round(time * 1e6), cm(progress), cm(car.x), cm(car.y), cm(car.z),
    milli(car.yaw), milli(car.pitch), milli(car.roll ?? car.bank), milli(car.steer),
    milli(car.wheelSpin), cm(car.brake ?? 0),
    milli(car.wheelTravel?.[0]), milli(car.wheelTravel?.[1]),
    milli(car.wheelTravel?.[2]), milli(car.wheelTravel?.[3])];
}

function valid(run, length) {
  if (!run || run.length !== cm(length) || !Number.isFinite(run.time) || run.time <= 0) return false;
  const rows = run.frames;
  if (!Array.isArray(rows) || rows.length < 2 || rows.length > MAX_FRAMES + 1) return false;
  const last = rows.at(-1);
  if (rows[0]?.[0] !== 0 || rows[0]?.[1] !== -1500 ||
      last?.[0] !== round(run.time * 1e6) || last?.[1] !== run.length) return false;
  const limits = [last[0], Math.max(1500, run.length), 50000, 50000, 50000, 1e8, 3200, 3200, 1600, 1e11, 100];
  // Earlier personal bests have no suspension data.
  if (rows[0].length === 15) limits.push(150, 150, 150, 150);
  return rows.every((row, i) => Array.isArray(row) && row.length === limits.length &&
    row.every((v, j) => Number.isSafeInteger(v) && Math.abs(v) <= limits[j]) &&
    (!i || (row[0] > rows[i - 1][0] && row[1] >= rows[i - 1][1])));
}

// First crossing of a time or distance, even if a driver stopped or reversed.
function segment(rows, column, value) {
  let lo = 0, hi = rows.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (rows[mid][column] < value) lo = mid;
    else hi = mid;
  }
  const a = rows[lo], b = rows[hi];
  const span = b[column] - a[column];
  return [a, b, span ? (value - a[column]) / span : 0];
}

export function createGhost(track) {
  const key = 'ridge-rally:' + track.id + ':' + (track.wet ? 'wet' : 'dry') + ':ghost:v1';
  let best = null, frames = null, latest = null, delta = null, interval;
  try {
    const saved = JSON.parse(globalThis.localStorage.getItem(key));
    if (valid(saved, track.length)) best = saved;
  } catch { /* Storage may be disabled or contain an incomplete save. */ }

  function start() {
    latest = null;
    frames = [frame(track.at(-15, -2.35), 0, -15)];
    interval = 50000;
    delta = null;
  }

  function record(car, time) {
    if (!frames) return;
    const distance = Math.min(track.length, Math.max(-15, car.race.progress));
    if (best) {
      const [a, b, f] = segment(best.frames, 1, distance * 100);
      delta = time - (a[0] + (b[0] - a[0]) * f) / 1e6;
    }
    latest = car;
    const prev = frames.at(-1);
    if (round(time * 1e6) - prev[0] < interval) return;
    frames.push(frame(car, time, Math.max(distance, prev[1] / 100)));
    // Bound memory even if a trial is left running for hours.
    if (frames.length >= MAX_FRAMES) {
      frames = frames.filter((_, i) => i % 2 === 0);
      interval *= 2;
    }
  }

  function finish(time) {
    if (!frames) return false;
    const run = { length: cm(track.length), time, frames };
    frames = null;
    if ((best && time >= best.time) || !latest) return false;
    const end = frame(latest, time, track.length);
    // Race timing may interpolate the finish just before the last physics tick.
    while (run.frames.length && run.frames.at(-1)[0] >= end[0]) run.frames.pop();
    run.frames.push(end);
    if (!valid(run, track.length)) return false;
    best = run;
    try {
      globalThis.localStorage.setItem(key, JSON.stringify(run));
    } catch { /* Keep this session's best when storage is denied or full. */ }
    return true;
  }

  function sample(time) {
    if (!best || !Number.isFinite(time) || time < 0 || time > best.time) return null;
    const [a, b, f] = segment(best.frames, 0, round(time * 1e6));
    // A reset teleports to the road. Don't sweep through the scenery.
    const jump = Math.hypot(b[2] - a[2], b[4] - a[4]) > 200 + (b[0] - a[0]) * .008;
    const t = jump && f < 1 ? 0 : f;
    const mix = i => a[i] + (b[i] - a[i]) * t;
    const turn = (b[5] - a[5]) / 1000;
    return {
      x: mix(2) / 100, y: mix(3) / 100, z: mix(4) / 100,
      yaw: a[5] / 1000 + t * Math.atan2(Math.sin(turn), Math.cos(turn)),
      pitch: mix(6) / 1000, roll: mix(7) / 1000, steer: mix(8) / 1000,
      wheelSpin: mix(9) / 1000, brake: mix(10) / 100,
      wheelTravel: a.length === 11 ? [0, 0, 0, 0] :
        [mix(11) / 1000, mix(12) / 1000, mix(13) / 1000, mix(14) / 1000],
    };
  }

  return { start, record, finish, sample, get best() { return best?.time ?? 0; }, get delta() { return delta; } };
}
