import { createCar } from './physics.mjs';

const RESET_HOLD = 2;

export function createRace(track, cars, laps = 3) {
  const { length, halfWidth } = track;
  // Invisible timing gates every ~30 m. Every third of a lap is a HUD split.
  const sector = Math.max(1, Math.round(length / 90));
  const gates = sector * 3;
  const order = [...cars];
  const records = new Map();
  let elapsed = 0;

  for (const car of cars) {
    const { s } = track.nearest(car.x, car.z);
    const progress = s > length / 2 ? s - length : s;
    car.race = {
      lap: 1, s, progress, position: 0, lapTime: 0, lapTimes: [], lastLap: 0, bestLap: 0,
      finished: false, finishTime: 0, wrongWay: false, missed: false,
      gap: 0, split: 0, splitTime: 0, splitDelta: null, splitAt: -Infinity,
      resetAt: -Infinity, hold: 0,
    };
    records.set(car, {
      safe: progress, movingFrom: progress, movingAt: 0, reverse: 0, spawn: null,
      start: 0, times: [], splits: [], bestSplits: [],
    });
  }

  function standings() {
    order.sort((a, b) => {
      const x = a.race, y = b.race;
      if (x.finished && y.finished) return x.finishTime - y.finishTime;
      return y.progress - x.progress;
    });
    const leader = records.get(order[0]).times;
    for (const [index, car] of order.entries()) {
      const times = records.get(car).times;
      const gate = Math.min(times.length, leader.length) - 1;
      car.race.position = index + 1;
      car.race.gap = gate < 0 ? 0 : Math.max(0, times[gate] - leader[gate]);
    }
  }

  function resetCar(car) {
    const r = car.race, d = records.get(car);
    if (r.finished || r.hold > 0) return;
    const pose = track.at(d.safe);
    pose.pitch = Math.atan((track.at(d.safe + 1).y - track.at(d.safe - 1).y) / 2);
    d.spawn = createCar(pose);
    Object.assign(car, d.spawn);
    car.safe = RESET_HOLD + 1;
    r.hold = RESET_HOLD;
    r.resetAt = elapsed;
    r.s = pose.s;
    r.progress = d.safe;
    r.wrongWay = r.missed = false;
    d.reverse = 0;
    d.movingAt = elapsed + RESET_HOLD;
    d.movingFrom = d.safe;
  }

  function crossGate(r, d, time) {
    d.times.push(time); // Gate zero is the initial crossing from the grid.
    const gate = d.times.length - 1;
    if (!gate || gate % sector) return;

    r.split = 1 + ((gate / sector - 1) % 3);
    r.splitAt = time;
    r.splitTime = time - d.start;
    const best = d.bestSplits[r.split - 1];
    r.splitDelta = best == null ? null : r.splitTime - best;
    d.splits.push(r.splitTime);
    if (r.split !== 3) return;

    r.lastLap = r.splitTime;
    r.lapTimes.push(r.lastLap);
    if (!r.bestLap || r.lastLap < r.bestLap) {
      r.bestLap = r.lastLap;
      d.bestSplits = d.splits;
    }
    d.splits = [];
    d.start = time;
    if (r.lap === laps) {
      r.finished = true;
      r.finishTime = time;
      r.lapTime = r.lastLap;
      r.progress = laps * length;
    } else {
      r.lap++;
      r.lapTime = elapsed - time;
    }
  }

  function advance(car, d, dt) {
    const r = car.race;
    if (r.finished) return;
    r.lapTime = elapsed - d.start;
    if (r.hold > 0) {
      Object.assign(car, d.spawn);
      const remaining = r.resetAt + RESET_HOLD - elapsed;
      r.hold = remaining < 1e-8 ? 0 : remaining;
      return;
    }

    const p = track.nearest(car.x, car.z);
    r.s = p.s;
    if (r.missed) return;
    // Unwrap around the previous sample, so reversing at the line loses distance.
    const next = p.s + length * Math.round((r.progress - p.s) / length);
    const delta = next - r.progress;
    const gate = length * d.times.length / gates;
    const crossing = next >= gate && delta > 0;
    // Reject jumps between nearby stretches of road. Leave room for slides
    // onto the verge, but require a return to the last safe point after a cut.
    if (Math.abs(delta) > Math.max(8, 90 * dt) ||
        (crossing && (p.distance > halfWidth + 5 || next >= gate + length / gates))) {
      r.missed = true;
      r.wrongWay = false;
      if (car.ai) resetCar(car);
      return;
    }
    r.progress = next;
    if (crossing || p.distance <= halfWidth - 1) d.safe = Math.max(d.safe, next);
    d.reverse = delta < -dt ? Math.min(1, d.reverse + dt) : Math.max(0, d.reverse - 3 * dt);
    r.wrongWay = d.reverse > .55;
    if (crossing) crossGate(r, d, elapsed - dt * (next - gate) / delta);

    if (car.ai) {
      if (next > d.movingFrom + 2) {
        d.movingFrom = next;
        d.movingAt = elapsed;
      } else if (elapsed - d.movingAt > 7) resetCar(car);
    }
  }

  function update(dt, time) {
    elapsed = time;
    for (const [car, data] of records) advance(car, data, dt);
    standings();
  }

  standings();
  return { laps, order, update, resetCar };
}
