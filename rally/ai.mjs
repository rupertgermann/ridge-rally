import { gripRatio, steeringLock } from './physics.mjs';

const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
const angle = x => Math.atan2(Math.sin(x), Math.cos(x));

// Cornering and braking budgets in m/s². The late braker gives up some
// corner speed to the driver who takes the tightest line.
const drivers = [
  { grip: 9.1, decel: 7.3, top: 39, bias: -.4, apex: 1.5, delay: .20 },
  { grip: 8.5, decel: 8.4, top: 38, bias: .55, apex: .8, delay: .12 },
  { grip: 7.9, decel: 6.9, top: 36, bias: .2, apex: 1.1, delay: .33 },
];

function paceNotes(track, driver, confidence) {
  const count = Math.ceil(track.length / 2);
  const step = track.length / count;
  const grip = driver.grip * confidence ** 2;
  const decel = driver.decel * confidence ** 2;
  const speeds = new Float32Array(count);
  const jumps = [];
  for (let i = 0; i < count; i++) {
    const s = i * step;
    const before = track.at(s - 6), after = track.at(s + 6);
    const turn = Math.abs(angle(after.yaw - before.yaw)) / 12;
    const crest = Math.max(0, 2 * track.at(s).y - before.y - after.y) / 36;
    // Carry speed over a jump only when both the lip and runout are straight.
    const jump = crest > .02 && turn < .002 && Math.abs(angle(track.at(s + 28).yaw - after.yaw)) < .03;
    if (jump) jumps.push(s);
    speeds[i] = Math.min(driver.top * confidence, Math.sqrt(grip / turn), Math.sqrt((jump ? 18 : 11.5) / crest));
  }
  // Propagate braking distances backwards twice to include the finish seam.
  for (let i = 2 * count - 1; i >= 0; i--) {
    const next = speeds[(i + 1) % count];
    speeds[i % count] = Math.min(speeds[i % count], Math.sqrt(next * next + 2 * decel * step));
  }
  return s => {
    const i = s / step, base = Math.floor(i), t = i - base;
    const speed = speeds[base % count] * (1 - t) + speeds[(base + 1) % count] * t;
    const jump = jumps.some(lip => (lip - s + 15 + track.length) % track.length < 55);
    return {speed, jump};
  };
}

export function createDriver(index, track, colliders = [], difficulty = 'club') {
  const confidence = difficulty === 'pro' ? 1 : difficulty === 'rookie' ? .68 : .837;
  const driver = drivers[index - 1];
  const pace = paceNotes(track, driver, confidence);
  const limit = track.halfWidth - 1.65;
  const hazards = colliders.map(({x, z, r}) => {
    const {s, offset} = track.nearest(x, z);
    return {s, offset, width: r + 1.5, speed: 0};
  }).filter(h => Math.abs(h.offset) < limit + h.width);
  let launch = driver.delay, stuck = 0, backUp = 0, reverseSteer = 0;
  let lane;

  return (car, cars, dt) => {
    const {s, offset, yaw} = track.nearest(car.x, car.z);
    lane ??= offset;
    launch -= dt;
    if (launch > 0 || car.race?.hold > 0) {
      stuck = backUp = 0;
      lane = offset;
      return {throttle: 0, brake: 0, steer: 0, handbrake: false};
    }

    const speed = car.speed;
    const look = 5 + speed * .54;
    const ahead = s + look;
    const bend = angle(track.at(ahead + 12).yaw - track.at(ahead - 12).yaw);
    const line = driver.bias + driver.apex * clamp(bend * 1.5, -1, 1);
    // Both corner speed and braking distance depend on squared speed.
    const grip = gripRatio(track.wet);
    const notes = pace(s + speed * .14);
    let goal = Math.sqrt(grip) * notes.speed;
    const traffic = [];
    function avoid(other) {
      let gap = other.s - s;
      gap -= Math.round(gap / track.length) * track.length;
      const closing = speed - other.speed;
      if (gap < -6 - 1.5 * Math.max(0, -closing) || gap > 10 + Math.max(0, closing) * 1.5) return;
      traffic.push({ ...other, alongside: Math.abs(gap) < 6 });
      if (gap > 0 && Math.abs(other.offset - offset) < other.width - .35) {
        goal = Math.min(goal, Math.max(3, other.speed + Math.sqrt(14 * grip * Math.max(0, gap - 5))));
      }
    }
    for (const hazard of hazards) avoid(hazard);
    for (const other of cars) {
      if (other === car || other.safe > 0) continue;
      const pos = track.nearest(other.x, other.z);
      const sin = Math.sin(pos.yaw), cos = Math.cos(pos.yaw);
      const lateral = other.vx * cos + other.vz * sin;
      avoid({
        s: pos.s, offset: pos.offset + clamp(lateral * .4, -1, 1),
        width: 2.85, speed: other.vx * sin - other.vz * cos,
      });
    }

    // Prefer staying on the same side of a rival until the pass is complete.
    let target = line;
    if (traffic.length) {
      let best = Infinity;
      for (let x = -limit; x <= limit; x += .4) {
        let cost = Math.abs(x - line) + .75 * Math.abs(x - lane);
        for (const other of traffic) {
          const side = x - other.offset;
          if (other.alongside && side * (offset - other.offset) < 0) cost += 50;
          cost += 12 * Math.max(0, other.width - Math.abs(side));
        }
        if (cost < best) { best = cost; target = x; }
      }
    }
    // Abandon an unsafe passing line before lateral momentum carries us
    // onto the verge, provided we aren't already alongside the other car.
    const lateral = car.vx * Math.cos(yaw) + car.vz * Math.sin(yaw);
    if (Math.abs(offset + lateral * .85) > limit && !traffic.some(o => o.alongside)) target = line;
    // A sideways launch carries through the whole flight. Settle the
    // chosen lane before takeoff instead of starting another pass.
    if (notes.jump && speed > 12) target = clamp(target, offset - .5, offset + .5);
    lane += clamp(target - lane, -7 * dt, 7 * dt);

    // Pure pursuit corrected for the direction of travel during a slide.
    const aim = track.at(ahead, lane);
    const dx = aim.x - car.x, dz = aim.z - car.z;
    const slip = angle(Math.atan2(car.vx, -car.vz) - car.yaw);
    const error = angle(Math.atan2(dx, -dz) - car.yaw - clamp(slip, -.22, .22) * clamp(speed / 10, 0, 1));
    const curvature = 2 * Math.sin(clamp(error, -1.57, 1.57)) / Math.max(2, Math.hypot(dx, dz));
    const steer = clamp(Math.atan(3.4 * curvature) / steeringLock(speed), -1, 1);
    if (Math.abs(error) > .85 || car.offroad > .5) goal = Math.min(goal, 8);

    const spun = Math.abs(error) > 1.9;
    if (spun && car.gear > 0) goal = 2;
    stuck = speed < 1 && backUp <= 0 ? stuck + dt : 0;
    if (stuck > 1.2 || (spun && speed < 3 && car.gear > 0 && backUp <= 0)) {
      backUp = 1.5;
      reverseSteer = -steer;
    }
    backUp -= dt;
    if (backUp > 0) return {steer: reverseSteer, throttle: 0, brake: 1, handbrake: false};
    // Let the front row clear the grid before limiting power for pace and rain.
    // The target speed still accounts for traffic and upcoming bends.
    const throttleLimit = Math.max(confidence ** 2, 1 - speed / 24);
    const power = car.race?.progress < 2 ? 1 :
      grip * clamp(1.35 - Math.abs(steer) * clamp(speed / 15, 0, 1), .35, throttleLimit);
    return {
      steer, throttle: clamp((goal - car.forwardSpeed) * .65, 0, power),
      brake: clamp((speed - goal) * .7, 0, 1), handbrake: false,
    };
  };
}
