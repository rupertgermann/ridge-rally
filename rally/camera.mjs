import { cockpitView } from './cockpit.mjs'

const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
const angle = x => Math.atan2(Math.sin(x), Math.cos(x));

// Keep a photographer's chosen angle relative to the car through a slide.
// The boom clears the terrain even when the car has just left a crest.
export function createOrbit() {
  let azimuth = -.84, elevation = .15, range = 7.4;
  function move(dx, dy, zoom) {
    azimuth = angle(azimuth + dx * Math.PI * 2);
    elevation = clamp(elevation + dy * Math.PI, -.32, 1.48);
    range = clamp(range * Math.exp(zoom), 3.25, 16);
  }
  function update({player, track, width, height}) {
    const yaw = player.yaw + azimuth;
    const distance = Math.cos(elevation) * range;
    const dx = Math.sin(yaw) * distance, dz = -Math.cos(yaw) * distance;
    const target = player.y + .79;
    let up = range * Math.sin(elevation);
    for (const f of [.33, .67, 1]) {
      const ground = track.height(player.x + f * dx, player.z + f * dz);
      up = Math.max(up, (ground + .24 - target) / f);
    }
    return {
      x:player.x + dx, y:target + up, z:player.z + dz,
      yaw:yaw + Math.PI, pitch:-Math.atan2(up, distance), roll:0,
      fov:2 * Math.atan(.56 / clamp(width / height, .65, 1.8)),
    };
  }
  return {move, update};
}

// Keep the horizontal framing fixed as the menu changes from columns to rows.
function hero(car, track, time, aspect) {
  const stacked = aspect < 1;
  const orbit = car.yaw - .85 + .105 * Math.sin(time * .135);
  const distance = (7.2 + .12 * Math.sin(time * .18)) * Math.max(1, aspect / 2.1);
  const lens = stacked ? Math.max(.36, .53 * aspect) : .66;
  const pan = Math.atan((stacked ? .06 : .4) * lens);
  const x = car.x + distance * Math.sin(orbit);
  const z = car.z - distance * Math.cos(orbit);
  const y = track.height(x, z) + 1.08 + .09 * Math.sin(time * .22);
  return {
    x, y, z,
    yaw: orbit + Math.PI - pan,
    pitch: Math.atan((stacked ? .04 : .26) * lens / aspect)
      - Math.atan2(y - car.y - .66, distance * Math.cos(pan)),
    roll: 0,
    fov: 2 * Math.atan(lens / aspect),
  };
}

export function createCamera() {
  let fresh = true, heading, grade, lean, pace, lead, clock;
  function reset() { fresh = true; }

  function update(game, dt, lookBack = false) {
    const { player: car, track } = game;
    const aspect = game.width / game.height || 16 / 9;
    if (game.phase === 'menu') {
      reset();
      return hero(car, track, game.reducedMotion ? 0 : game.now, aspect);
    }

    if (game.phase === 'paused') dt = 0;
    const damp = (from, to, rate) => fresh ? to : to + (from - to) * Math.exp(-rate * dt);
    clock = fresh ? 0 : clock + dt;
    pace = damp(pace, clamp(car.speed / 42, 0, 1), 4);
    lean = damp(lean, clamp(car.roll, -.2, .2), 8);

    // Follow some of the actual travel direction in slides. Never swing the
    // boom around to face backwards when braking or shifting into reverse.
    const side = car.vx * Math.cos(car.yaw) + car.vz * Math.sin(car.yaw);
    const drift = Math.atan2(side, Math.max(car.forwardSpeed, 5));
    const aim = car.yaw + clamp(drift * .53, -.42, .42);
    heading = fresh ? aim : aim + damp(angle(heading - aim), 0, 10);
    lead = damp(lead, clamp(car.yawRate * .16, -.135, .135), 6);

    const s = Math.sin(heading), c = Math.cos(heading);
    const ahead = 7 + pace * 9;
    const road = track.height(car.x + s * ahead, car.z - c * ahead);
    const slope = Math.atan2(road - car.y, ahead);
    grade = damp(grade, clamp(slope, -.19, .19), 7);
    fresh = false;

    const shake = game.reducedMotion ? 0 : car.impact * .055 + pace * (.004 + .014 * car.offroad);
    const bounce = shake * Math.sin(69 * clock);
    const kick = shake * Math.cos(53 * clock);
    const wide = game.reducedMotion ? .57 : .52 + .105 * pace;
    const lens = wide * Math.max(1, 1 / Math.max(.64, aspect));
    const fov = 2 * Math.atan(lens);

    if (game.view === 3 && !lookBack) return cockpitView(car,aspect,bounce,lead)
    if (game.view === 2 && !lookBack) {
      // Just in front of the windscreen, with the bonnet vents in view.
      const offset = .72 * Math.cos(car.pitch) - 1.38 * Math.sin(car.pitch);
      return {
        x: car.x + offset * Math.sin(car.yaw),
        y: car.y + 1.38 * Math.cos(car.pitch) + .72 * Math.sin(car.pitch) + bounce * .4,
        z: car.z - offset * Math.cos(car.yaw),
        yaw: car.yaw + lead * .32,
        pitch: .6 * car.pitch + .4 * grade - .075 + kick * .07,
        roll: lean * .55,
        fov: fov + .12,
      };
    }

    const far = game.view === 1 && !lookBack;
    const distance = (far ? 8.5 : 6.5) + .42 * pace;
    const height = (far ? 4.3 : 2.95) + .34 * pace;
    const arm = lookBack ? -distance : distance;
    const x = car.x - s * arm;
    const z = car.z + c * arm;
    const y = Math.max(track.height(x, z) + 1.65,
      car.y + height - arm * Math.tan(grade) + bounce);
    return {
      x, y, z,
      yaw: heading + (lookBack ? Math.PI : lead),
      pitch: Math.atan2(car.y + .76 - y, distance) + Math.atan(.26 * wide) + kick * .12,
      roll: (lookBack ? -1 : 1) * lean * .14 + kick * .18,
      fov,
    };
  }
  return { update, reset };
}
