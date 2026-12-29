import test from 'node:test';
import assert from 'node:assert/strict';
import { createCar, shiftGear, steeringLock, stepCar } from '../physics.mjs';

const flat = {
  halfWidth: 6.5,
  nearest: () => ({ offset: 0 }),
  height: () => 0,
};

function moving(speed = 0) {
  const car = createCar({ x: 0, y: 0, z: 0, yaw: 0 });
  return Object.assign(car, { vz: -speed, speed, forwardSpeed: speed });
}

function drive(car, seconds, input, track = flat) {
  for (let i = 0; i < Math.round(120 * seconds); i++) stepCar(car, input, track, 1 / 120);
  return car;
}

test('launch shifts up, braking stops the car before reverse, throttle pulls away again', () => {
  const car = drive(moving(), 4, { throttle: 1 });
  assert.ok(car.speed > 26 && car.speed < 31);
  assert.ok(car.gear >= 3 && car.rpm <= 7600);
  assert.ok(car.wheelSpin > 0 && car.pitch > 0);
  const z = car.z;
  drive(car, 2.5, { brake: 1 });
  assert.ok(car.speed < .6 && car.gear > 0);
  assert.ok(z - car.z > 28 && z - car.z < 40);
  drive(car, 1, { brake: 1 });
  assert.ok(car.gear === -1 && car.forwardSpeed < -2);
  drive(car, 1, { throttle: 1 });
  assert.ok(car.gear === 1 && car.forwardSpeed > 1);
});

test('manual shifts are sequential, locked during engagement and protected from over-revving', () => {
  const car = moving();
  assert.equal(shiftGear(car, -1), false);
  assert.equal(shiftGear(car, 2), false);
  assert.equal(shiftGear(car, 1), true);
  assert.equal(shiftGear(car, 1), false);
  assert.equal(shiftGear(car, -1), false);
  drive(car, 3, { manual: true, throttle: 1 });
  assert.ok(car.gear === 2 && car.forwardSpeed > 15);
  assert.equal(shiftGear(car, -1), false);
  assert.equal(car.shiftTime, 0);
  drive(car, .8, { manual: true, brake: 1 });
  assert.equal(shiftGear(car, -1), true);
  assert.equal(car.gear, 1);
});

test('the manual limiter holds first gear and a deliberate upshift restores acceleration', () => {
  const full = { manual: true, throttle: 1 };
  const car = drive(moving(), 4, full);
  assert.equal(car.gear, 1);
  assert.ok(car.speed > 14.5 && car.speed <= 15 && car.rpm > 7500 && car.rpm <= 7600);
  shiftGear(car, 1);
  drive(car, .3, full);
  assert.ok(car.speed > 15.5 && car.rpm < 6000);
  drive(car, 2, { throttle: 1 });
  assert.ok(car.gear >= 3 && car.speed > 25);
});

test('sixth gear can launch slowly, brake holds reverse and throttle recovers first', () => {
  const car = moving();
  for (let gear = 2; gear <= 6; gear++) {
    assert.equal(shiftGear(car, 1), true);
    drive(car, .15, { manual: true });
    assert.equal(car.gear, gear);
  }
  assert.equal(shiftGear(car, 1), false);
  drive(car, 2, { manual: true, throttle: 1 });
  assert.ok(car.gear === 6 && car.speed > 3 && car.speed < 8);
  drive(car, 1.5, { manual: true, brake: 1 });
  assert.ok(car.gear === -1 && car.forwardSpeed < -2);
  assert.equal(shiftGear(car, 1), false);
  drive(car, 1, { manual: true, throttle: 1 });
  assert.ok(car.gear === 1 && car.forwardSpeed > 1);
});

test('keyboard steering taps give small corrections and steering survives hard braking', () => {
  const tap = drive(moving(30), .1, { steer: 1 });
  drive(tap, 1, {});
  assert.ok(tap.x > .5 && tap.x < 2);
  assert.ok(Math.abs(tap.yawRate) < .02);
  const left = drive(moving(20), 1.5, { steer: -1, brake: 1 });
  const right = drive(moving(20), 1.5, { steer: 1, brake: 1 });
  assert.ok(right.x > 2 && right.yaw > .4 && right.speed < 7);
  assert.equal(left.x, -right.x);
  assert.equal(left.yaw, -right.yaw);
});

test('turn-in under power and a fast left-right transition both take effect promptly', () => {
  for (const speed of [20, 28]) {
    const car = Object.assign(moving(speed), { gear: speed > 22 ? 3 : 2, throttle: 1, acceleration: 7 });
    const right = { steer: 1, throttle: 1 };
    drive(car, .1, right);
    assert.ok(car.steer >= .9 * steeringLock(car.speed), 'steering should reach 90% in 100 ms');
    drive(car, .15, right);
    assert.ok(car.yaw > .05, 'car should turn at least 2.86 degrees in the first quarter second');
    drive(car, .25, right);
    drive(car, .025, { steer: -1, throttle: 1 });
    assert.ok(car.steer < 0, 'front wheels should cross centre within 25 ms');
    drive(car, .125, { steer: -1, throttle: 1 });
    assert.ok(car.yawRate < 0, 'the car should already be rotating the other way');
  }
});

test('braking with the accelerator held stops the car without selecting reverse', () => {
  const car = Object.assign(moving(20), { gear: 2, throttle: 1, acceleration: 7 });
  const both = { throttle: 1, brake: 1 };
  drive(car, 1, both);
  assert.ok(car.speed < 10);
  drive(car, 1.5, both);
  assert.ok(car.speed < .1 && car.gear === 1);
  drive(car, .3, { throttle: 1 });
  assert.ok(car.forwardSpeed > 1.8);
});

test('adding brake during fast cornering always slows the car further, even in rain', () => {
  for (const wet of [0, 1]) {
    let previous = Infinity;
    for (const brake of [0, .5, .75, .95, 1]) {
      const car = Object.assign(moving(35), {gear: 4});
      drive(car, .75, {steer: 1, brake}, {...flat, wet});
      assert.ok(car.speed < previous, `brake ${brake} at wetness ${wet}`);
      previous = car.speed;
    }
  }
});

test('holding the handbrake rotates the rear, releasing it recovers without spinning', () => {
  const car = drive(moving(20), 1, { steer: 1, handbrake: true });
  const drift = Math.acos(car.forwardSpeed / car.speed);
  assert.ok(car.slip > .9 && drift > .35 && drift < .9);
  assert.ok(car.rearWheelSpin < .1 * car.wheelSpin);
  drive(car, 1.5, { throttle: 1 });
  assert.ok(car.forwardSpeed > 17 && car.yaw > .3 && car.yaw < 1.3);
  assert.ok(car.slip < .05 && Math.abs(car.yawRate) < .05);
  assert.ok(car.rearWheelSpin > 40);
});

test('hill hold keeps the grid still and releases for either direction or a bump', () => {
  for (const grade of [-.12, .18]) {
    const hill = { ...flat, height: (x, z) => -grade * z - .04 * x };
    const car = drive(moving(), 5, {}, hill);
    assert.deepEqual([car.x, car.z, car.speed], [0, 0, 0]);
    drive(car, 1, { throttle: 1 }, hill);
    assert.ok(car.forwardSpeed > 5);
    const reverse = drive(moving(), 1, { brake: 1 }, hill);
    assert.ok(reverse.gear === -1 && reverse.forwardSpeed < -2);
  }
  const bumped = Object.assign(moving(.08), { impact: .3 });
  stepCar(bumped, {}, flat, 1 / 120);
  assert.ok(bumped.forwardSpeed > 0);
});

test('coasting uphill slows the car to a stop without letting it roll back', () => {
  const hill = { ...flat, height: (x, z) => -.18 * z };
  const car = drive(moving(5), 1, {}, hill);
  assert.ok(car.forwardSpeed > 2 && car.forwardSpeed < 4);
  drive(car, 2, {}, hill);
  const stopped = car.z;
  assert.ok(stopped < -5 && car.speed === 0);
  drive(car, 4, {}, hill);
  assert.equal(car.z, stopped);
});

test('the handbrake holds on a wet, banked hill without engaging reverse', () => {
  const hill = { ...flat, wet: 1, height: (x, z) => .15 * z - .08 * x };
  const car = drive(moving(8), 2, { brake: 1, handbrake: true }, hill);
  assert.equal(car.speed, 0);
  const { x, z, yaw } = car;
  drive(car, 3, { handbrake: true }, hill);
  assert.deepEqual([car.x, car.z, car.yaw, car.gear], [x, z, yaw, 1]);
});

test('rain progressively lengthens stops and widens turns while preserving control', () => {
  const [dry, damp, storm] = [0, .5, 1].map(wet => {
    const track = { ...flat, wet };
    const car = moving(30);
    for (let frame = 0; frame < 480 && car.speed > .1; frame++)
      stepCar(car, { brake: 1 }, track, 1 / 120);
    assert.ok(car.speed <= .1);
    return {
      stop: -car.z,
      turn: drive(moving(20), 1, { throttle: 1, steer: 1 }, track),
      braking: drive(moving(20), 1, { brake: 1, steer: 1 }, track),
    };
  });
  assert.ok(dry.stop < damp.stop && damp.stop < storm.stop);
  assert.ok(storm.stop > dry.stop * 1.15 && storm.stop < dry.stop * 1.3);
  assert.ok(dry.turn.x > damp.turn.x && damp.turn.x > storm.turn.x);
  assert.ok(storm.turn.x > 2 && storm.turn.slip > dry.turn.slip);
  assert.ok(storm.braking.x > 1 && storm.braking.speed < 13);
});

test('grass reduces both acceleration and cornering grip', () => {
  const grass = { ...flat, nearest: () => ({ offset: -9 }) };
  const roadLaunch = drive(moving(), 3, { throttle: 1 });
  const grassLaunch = drive(moving(), 3, { throttle: 1 }, grass);
  assert.equal(grassLaunch.offroad, 1);
  assert.ok(grassLaunch.speed < .7 * roadLaunch.speed);
  const roadTurn = drive(moving(20), .75, { steer: 1 });
  const grassTurn = drive(moving(20), .75, { steer: 1 }, grass);
  assert.ok(grassTurn.x < .8 * roadTurn.x);
});

test('the tyre footprint follows grade and camber, and gravity slows an uphill coast', () => {
  const hill = { ...flat, height: (x, z) => -.12 * z - .05 * x };
  const car = drive(moving(20), 1, {}, hill);
  assert.ok(car.speed < drive(moving(20), 1, {}).speed - .9);
  assert.ok(car.pitch > .1 && car.roll > .03);
  assert.ok(Math.abs(car.y - hill.height(car.x, car.z)) < .05);
});

test('each strut follows its contact patch and compresses on the loaded side', () => {
  // A diagonal pair of bumps leaves the mean height, grade and bank at zero.
  const bumps = { ...flat, height: (x, z) => .02 * x * z };
  const parked = drive(moving(), .5, { handbrake: true }, bumps);
  const [fl, fr, rl, rr] = parked.wheelTravel;
  assert.ok(fl > .02 && rr > .02 && fr < -.02 && rl < -.02);

  const launch = drive(moving(), .5, { throttle: 1 });
  const braking = drive(moving(20), .5, { brake: 1 });
  const right = drive(moving(20), .5, { steer: 1 });
  for (const i of [0, 1]) {
    assert.ok(launch.wheelTravel[i] < 0 && launch.wheelTravel[i + 2] > 0);
    assert.ok(braking.wheelTravel[i] > 0 && braking.wheelTravel[i + 2] < 0);
    assert.ok(right.wheelTravel[2 * i] > 0 && right.wheelTravel[2 * i + 1] < 0);
  }
});

test('repeated small bumps on the verge do not pump the suspension into false jumps', () => {
  const verge = {
    ...flat, nearest: () => ({ offset: 9 }),
    height: (x, z) => .025 * Math.sin(5.2 * z + .3 * x)
      + .015 * Math.sin(.63 * x - 2.7 * z) + .01 * Math.sin(1.7 * z - 3 * x),
  };
  const car = moving(25);
  for (let frame = 0; frame < 240; frame++) {
    stepCar(car, { throttle: .4 }, verge, 1 / 120);
    assert.ok(car.grounded && car.impact === 0);
  }
});

test('a convex crest launches the car, with no tyre forces until touchdown', () => {
  const jump = { ...flat, height: (_, z) =>
    Math.abs(z + 20) < 11 ? .5 + .5 * Math.cos(Math.PI * (z + 20) / 11) : 0 };
  const car = moving(25);
  let airborne = 0, peak = 0, landing = 0, extended = false;
  for (let frame = 0; frame < 300; frame++) {
    const inAir = !car.grounded;
    const yawRate = car.yawRate;
    const previous = car.wheelTravel.slice();
    stepCar(car, inAir ? { steer: 1, throttle: 1 } : {}, jump, 1 / 120);
    assert.ok(car.wheelTravel.every((v, i) =>
      v >= -.095 && v <= .038 && Math.abs(v - previous[i]) < .05));
    if (inAir) {
      airborne++;
      assert.equal(car.yawRate, yawRate);
      extended ||= car.wheelTravel.every(v => v < -.09);
    }
    peak = Math.max(peak, car.y - car.groundY);
    landing = Math.max(landing, car.impact);
  }
  assert.ok(airborne > 30 && peak > .4 && landing > .2);
  assert.ok(extended && car.wheelTravel.every(v => Math.abs(v) < .001));
  assert.ok(car.grounded && Math.abs(car.y) < .01);
});
