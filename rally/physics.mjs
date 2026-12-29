// Fixed 120 Hz bicycle model. Forces are divided by vehicle mass (m/s²).
const G = 9.81;
const AXLE = 1.29;
const HALF_TRACK = .82;
const RADIUS = .355;
const REDLINE = 7600;
const GEAR_SPEED = [0, 15, 22.5, 31, 40, 49, 59]; // m/s at redline

const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
const unit = x => clamp(x, 0, 1);
const follow = (x, target, rate, dt) => x + (target - x) * (1 - Math.exp(-rate * dt));

export function createCar(pose) {
  const { x, y, z, yaw, pitch = 0, roll = pose.bank ?? 0 } = pose;
  return {
    x, y, z, yaw, pitch, roll, groundPitch: pitch, groundRoll: roll,
    vx: 0, vy: 0, vz: 0, yawRate: 0, pitchRate: 0, rollRate: 0,
    speed: 0, forwardSpeed: 0, rpm: 1000, gear: 1, steer: 0, slip: 0,
    wheelSpin: 0, rearWheelSpin: 0, brake: 0, throttle: 0, grounded: true, impact: 0, offroad: 0,
    wheelTravel: [0, 0, 0, 0], // FL, FR, RL, RR in local metres, positive compression
    shiftTime: 0, reverseTime: 0, handbrake: 0, acceleration: 0, groundY: y,
  };
}

export function steeringLock(speed) {
  return Math.min(.58, .06 + 39 / (speed * speed + 42));
}

// Shared by the tyres and rivals' braking-distance estimates.
export function gripRatio(wet = 0) {
  return 1 - .20 * unit(wet);
}

function engage(car, dir) {
  car.gear += dir;
  car.shiftTime = dir > 0 ? .14 : .09;
}

// Call once per shift edge. Reverse stays on the brake pedal in both modes.
export function shiftGear(car, dir) {
  if (car.shiftTime > 0 || car.gear < 1 || (dir !== 1 && dir !== -1)) return false;
  const next = car.gear + dir;
  if (next < 1 || next >= GEAR_SPEED.length) return false;
  if (dir < 0 && Math.abs(car.forwardSpeed) > GEAR_SPEED[next]) return false;
  engage(car, dir);
  return true;
}

function transmission(car, input, u, dt) {
  const pedal = input.throttle ?? 0;
  const brake = input.brake ?? 0;
  car.reverseTime = brake > .1 && !pedal && !input.handbrake && car.speed < .6 ? car.reverseTime + dt : 0;
  if (car.reverseTime > .24) car.gear = -1;
  if (car.gear < 0 && pedal && u > -.6) car.gear = 1;
  const reverse = car.gear < 0;
  car.brake = reverse ? pedal : brake;
  // Braking takes priority during pedal overlap. Keep the original inputs
  // above so holding both pedals at a stop can't engage reverse.
  const throttle = (reverse ? brake : pedal) * (1 - car.brake);
  car.throttle = follow(car.throttle, throttle, throttle > car.throttle ? 28 : 50, dt);

  car.shiftTime = Math.max(0, car.shiftTime - dt);
  if (!input.manual && !reverse && !car.shiftTime) {
    if (car.gear < 6 && u > GEAR_SPEED[car.gear] * .96) engage(car, 1);
    else if (car.gear > 1 && u < GEAR_SPEED[car.gear - 1] * .82) engage(car, -1);
  }
  const redlineSpeed = reverse ? 11 : GEAR_SPEED[car.gear];
  const ratio = Math.abs(u) / redlineSpeed;
  // The automatic clutch lets a tall gear pull away without stalling.
  // Full torque returns in the normal upshift band.
  const launch = input.manual && car.gear > 1 ? .1 + .9 * GEAR_SPEED[1] / redlineSpeed : 1;
  const pull = launch + (1 - launch) * unit(ratio / .62);
  const rpm = Math.max(ratio * REDLINE, 1000 + 2400 * launch * car.throttle);
  car.rpm = follow(car.rpm, Math.min(REDLINE, rpm), 19, dt);
  const torque = reverse ? -5.8 : Math.min(8.7, 180 / Math.max(1, u));
  const limiter = unit((1 - ratio) * 25);
  return torque * pull * car.throttle * limiter * (car.shiftTime ? .32 : 1);
}

// Sample the tyre footprint after advancing. The spring can push up but cannot
// pull the chassis down onto a falling surface, so crests allow free flight.
function suspension(car, track, longitudinal, lateral, dt) {
  const s = Math.sin(car.yaw), c = Math.cos(car.yaw);
  const fx = AXLE * s, fz = -AXLE * c;
  const rx = HALF_TRACK * c, rz = HALF_TRACK * s;
  const fl = track.height(car.x + fx - rx, car.z + fz - rz);
  const fr = track.height(car.x + fx + rx, car.z + fz + rz);
  const rl = track.height(car.x - fx - rx, car.z - fz - rz);
  const rr = track.height(car.x - fx + rx, car.z - fz + rz);
  const y = (fl + fr + rl + rr) * .25;
  // Resolve velocity along the wheelbase and across the track. Differencing
  // consecutive heights amplifies small stones into repeated false jumps.
  const grade = (fl + fr - rl - rr) / (4 * AXLE);
  const camber = (fl + rl - fr - rr) / (4 * HALF_TRACK);
  const roadSpeed = clamp(grade * car.forwardSpeed - camber * (car.vx * c + car.vz * s), -16, 16);
  car.groundY = y;
  car.groundPitch = Math.atan(grade);
  car.groundRoll = Math.atan(camber);

  const compression = y - car.y;
  const spring = compression < -.12 ? 0 :
    clamp(G + 625 * compression + 36 * (roadSpeed - car.vy), 0, 5 * G);
  car.vy += (spring - G) * dt;
  car.y = Math.max(y - .045, car.y + car.vy * dt);
  if (!car.grounded && car.y - y < .09 && roadSpeed - car.vy > 2)
    car.impact = Math.max(car.impact, unit((roadSpeed - car.vy) / 10));
  car.grounded = car.y - y < .09;

  const pitch = car.grounded ? car.groundPitch + .0025 * longitudinal : -.08;
  const roll = car.grounded ? car.groundRoll - .0038 * lateral : 0;
  const stiffness = car.grounded ? 540 : 12;
  const damping = car.grounded ? 34 : 5;
  car.pitchRate += (stiffness * (pitch - car.pitch) - damping * car.pitchRate) * dt;
  car.rollRate += (stiffness * (roll - car.roll) - damping * car.rollRate) * dt;
  car.pitch += car.pitchRate * dt;
  car.roll += car.rollRate * dt;

  // Keep the hubs aligned with the arches. Each strut reaches for its own
  // contact patch, with 44 mm of arch clearance and a longer rebound stroke.
  const cp = Math.cos(car.pitch);
  const front = AXLE * Math.sin(car.pitch);
  const left = HALF_TRACK * cp * Math.sin(car.roll);
  const up = cp * Math.cos(car.roll);
  const travel = car.wheelTravel;
  function strut(i, height, mount) {
    const target = clamp((height - car.y - mount) * up, -.095, .038);
    travel[i] = follow(travel[i], target, target > travel[i] ? 85 : 46, dt);
  }
  strut(0, fl, front + left);
  strut(1, fr, front - left);
  strut(2, rl, -front + left);
  strut(3, rr, -front - left);
}

export function stepCar(car, input, track, dt) {
  const s = Math.sin(car.yaw), c = Math.cos(car.yaw);
  const u = car.vx * s - car.vz * c;
  const v = car.vx * c + car.vz * s;
  const speed = Math.hypot(u, v);
  const road = track.nearest(car.x, car.z);
  const edge = Math.abs(road.offset) - track.halfWidth;
  car.offroad = unit((edge + HALF_TRACK) / (2 * HALF_TRACK));
  car.impact = Math.max(0, car.impact - dt * 3);
  const maxSteer = steeringLock(speed);
  const target = (input.steer ?? 0) * maxSteer;
  // Cross centre quickly on a reversal. Keep the speed-dependent steering
  // lock so short corrections at high speed stay small.
  const response = target * car.steer < 0 ? 50 :
    Math.abs(target) < Math.abs(car.steer) ? 40 : 30 - 7 * unit(speed / 35);
  car.steer = follow(car.steer, target, response, dt);
  car.handbrake = follow(car.handbrake, input.handbrake ? 1 : 0, 32, dt);
  const torque = transmission(car, input, u, dt);
  const lock = car.handbrake;
  const wet = unit(track.wet ?? 0);
  const grip = G * (1.18 - .53 * car.offroad) * gripRatio(wet);
  const frontLoad = clamp(.5 - .42 * car.acceleration / (G * 2 * AXLE), .3, .7);
  const frontGrip = grip * frontLoad, rearGrip = grip * (1 - frontLoad);

  // Give sustained turns more side bite. Use the actual wheel angle so small
  // corrections stay light, and fade the assist on grass and during drifts.
  const steering = unit((Math.abs(car.steer) / maxSteer - .25) / .75);
  const corner = steering * unit((speed - 15) / 12) * (1 - lock) * (1 - car.offroad);
  // Retain grip on a fast lift, then let normal coast-down take over.
  const assist = corner * Math.max(car.throttle, unit((speed - 21.5 + 1.25 * wet) / 3));
  const sideGrip = 1 + (.7 + .3 * wet) * assist;

  // Resolve front contact velocity and forces in the steered wheel's frame.
  // A low-speed floor keeps cornering stiffness finite near standstill.
  const sn = Math.sin(car.steer), cs = Math.cos(car.steer);
  const vf = v + AXLE * car.yawRate, vr = v - AXLE * car.yawRate;
  const frontSlip = (vf * cs - u * sn) / Math.max(3, Math.abs(u * cs + vf * sn));
  const rearSlip = vr / Math.max(3, Math.abs(u));
  // Reserve traction for steering under power, even with the pedal held down.
  const drive = torque * (1 - .9 * corner) * (1 - (.32 + .16 * wet) * unit(Math.abs(frontSlip) * 8));
  const brake = clamp(u * 15, -1, 1) * car.brake * (1 - .34 * unit(Math.abs(car.steer) * 3));
  const frontDrive = clamp(drive * (.43 + .12 * lock) - brake * frontGrip * .95,
    -.95 * frontGrip, .95 * frontGrip);
  const rearDrive = clamp(drive * .57 * (1 - lock) -
    (brake * .91 + lock * clamp(u * 15, -1, 1) * .83) * rearGrip,
    -.95 * rearGrip, .95 * rearGrip);
  // Water softens the initial steering response before the tyres saturate.
  const stiffness = 1 - .08 * wet;
  const frontSide = -sideGrip * Math.sqrt(frontGrip ** 2 - frontDrive ** 2) * Math.tanh(12 * stiffness * frontSlip);
  const rearSide = -sideGrip * Math.sqrt(rearGrip ** 2 - rearDrive ** 2) * Math.tanh(13 * stiffness * rearSlip) * (1 - .78 * lock);
  const front = frontSide * cs + frontDrive * sn;
  const lateral = car.grounded ? front + rearSide : 0;
  const longitudinal = car.grounded ? frontDrive * cs - frontSide * sn + rearDrive : 0;
  car.acceleration = follow(car.acceleration, longitudinal, 13, dt);

  // Stability assist catches large slides. Pulling the handbrake temporarily
  // gives the driver more room to rotate the car into a hairpin.
  const beta = Math.atan2(v, Math.max(Math.abs(u), 4));
  const threshold = .08 + .18 * lock;
  const excess = beta - clamp(beta, -threshold, threshold);
  if (car.grounded) {
    const align = clamp(u / 6, -1, 1) * 12 * excess;
    const damping = .65 + unit(Math.abs(excess) * 4) * 5 + lock * 1.5;
    const yawAccel = (front - rearSide) * AXLE / 1.65 + align - damping * car.yawRate;
    car.yawRate += yawAccel * dt;
    const along = longitudinal - G * Math.sin(car.groundPitch);
    const across = lateral + G * Math.sin(car.groundRoll);
    car.vx += (along * s + across * c) * dt;
    car.vz += (across * s - along * c) * dt;
    // Hold a stopped car on a slope. Either pedal or a collision releases it.
    const autoHold = !input.throttle && !input.brake && car.impact === 0;
    if ((input.handbrake || autoHold) && car.throttle < .05 && speed < .1 && Math.abs(car.yawRate) < .15) {
      car.vx = car.vz = car.yawRate = 0;
    }
  }
  // Tyre scrub bleeds off excess speed even before the driver hits the brakes.
  const scrub = clamp(1.3 * (speed - 20), 0, 9) * assist;
  const rolling = car.grounded ? .38 + .15 * wet + scrub + car.offroad * (1.3 + .16 * speed) : 0;
  const resistance = Math.max(0, 1 - dt * (.001 * speed + rolling / Math.max(.03, speed)));
  car.vx *= resistance;
  car.vz *= resistance;
  car.x += car.vx * dt;
  car.z += car.vz * dt;
  car.yaw += car.yawRate * dt;
  car.speed = Math.hypot(car.vx, car.vz);
  car.forwardSpeed = car.vx * Math.sin(car.yaw) - car.vz * Math.cos(car.yaw);
  const spin = car.forwardSpeed / RADIUS * dt;
  car.wheelSpin += spin;
  car.rearWheelSpin += spin * (1 - lock);
  const slide = unit((Math.max(Math.abs(frontSlip), Math.abs(rearSlip)) - .045) * 4);
  car.slip = follow(car.slip, Math.max(slide, lock) * unit(speed / 5), 14, dt);
  suspension(car, track, longitudinal, lateral, dt);
}
