// The 4.12 × 1.86 m shell is a rectangle with a soft radius at each corner.
const CORNER = .34;
const WIDTH = .93 - CORNER, LENGTH = 2.06 - CORNER;
const REACH = Math.hypot(WIDTH, LENGTH) + CORNER;
const INERTIA = 1.65; // yaw inertia per unit mass, as in the tyre model
const CELL = 6;
const clamp = (x, bound) => Math.max(-bound, Math.min(bound, x));

function updateSpeed(car, closing) {
  car.speed = Math.hypot(car.vx, car.vz);
  car.forwardSpeed = car.vx * Math.sin(car.yaw) - car.vz * Math.cos(car.yaw);
  car.impact = Math.max(car.impact, Math.min(1, (closing - 1) / 16));
}

// Normal points from A towards B. Both cars have unit mass. A missing B
// denotes a fixed object. Include the rotation of the contact point itself.
function resolve(a, b, nx, nz, depth, x, z) {
  const count = b ? 2 : 1;
  const ax = x - a.x, az = z - a.z;
  const bx = b ? x - b.x : 0, bz = b ? z - b.z : 0;
  const move = depth / count;
  a.x -= nx * move;
  a.z -= nz * move;
  if (b) {
    b.x += nx * move;
    b.z += nz * move;
  }

  let closing;
  function impulse(dx, dz, limit, bounce) {
    const armA = ax * dz - az * dx, armB = bx * dz - bz * dx;
    const relative = a.vx * dx + a.vz * dz + armA * a.yawRate -
      (b ? b.vx * dx + b.vz * dz + armB * b.yawRate : 0);
    if (bounce) {
      if (relative <= 0) return 0;
      closing = relative;
    }
    const target = relative * (1 + (relative > 2 ? bounce : 0));
    const j = clamp(target / (count + (armA ** 2 + armB ** 2) / INERTIA), limit);
    const spinA = clamp(a.yawRate - armA * j / INERTIA, 2) - a.yawRate;
    const spinB = b ? clamp(b.yawRate + armB * j / INERTIA, 2) - b.yawRate : 0;
    // At high speed, absorb excess torque through the linear response.
    const push = clamp((target + armA * spinA - armB * spinB) / count, limit);
    a.vx -= dx * push;
    a.vz -= dz * push;
    a.yawRate += spinA;
    if (b) {
      b.vx += dx * push;
      b.vz += dz * push;
      b.yawRate += spinB;
    }
    return push;
  }

  const normal = impulse(nx, nz, Infinity, b ? .16 : .22);
  if (normal > 0) {
    impulse(-nz, nx, normal * (b ? .15 : .28), 0);
    updateSpeed(a, closing);
    if (b) updateSpeed(b, closing);
    // Keep one contact for the next rendered frame, even across physics steps.
    if (closing > 6 && closing > (a.spark?.closing ?? 0)) a.spark = {x, z, closing};
  }
}

// Find the most separating face of the two rectangular cores. Obstacles
// use the same test with a point core and their own radius.
function contact(a, b, fixed) {
  const radius = fixed ? b.r : CORNER;
  const dx = b.x - a.x, dz = b.z - a.z;
  if (dx * dx + dz * dz >= (REACH + (fixed ? radius : REACH)) ** 2) return false;
  let gap = -Infinity, nx, nz, side, extent, ref, other;
  function faces(p, q) {
    const c = Math.cos(p.yaw), s = Math.sin(p.yaw);
    const cos = fixed ? 0 : Math.abs(Math.cos(q.yaw - p.yaw));
    const sin = fixed ? 0 : Math.abs(Math.sin(q.yaw - p.yaw));
    const x = q.x - p.x, z = q.z - p.z;
    const u = x * c + z * s, v = z * c - x * s;
    const wide = Math.abs(u) - WIDTH - WIDTH * cos - LENGTH * sin;
    const long = Math.abs(v) - LENGTH - LENGTH * cos - WIDTH * sin;
    if (Math.max(wide, long) <= gap) return;
    gap = Math.max(wide, long);
    ref = p;
    other = q;
    const sign = (wide > long ? u : v) < 0 ? -1 : 1;
    nx = (wide > long ? c : -s) * sign;
    nz = (wide > long ? s : c) * sign;
    side = wide > long ? LENGTH : WIDTH;
    extent = wide > long ? WIDTH : LENGTH;
  }
  faces(a, b);
  if (!fixed) faces(b, a);
  if (gap >= CORNER + radius) return false;

  // Clip the opposing corner to the reference face. Nearly parallel
  // bumpers share the load across their overlap instead of at one end.
  const centre = (other.z - ref.z) * nx - (other.x - ref.x) * nz;
  let t = centre;
  if (!fixed) {
    const c = Math.cos(other.yaw), s = Math.sin(other.yaw);
    const u = nx * c + nz * s, v = nz * c - nx * s;
    t += Math.sign(u) * WIDTH * v - Math.sign(v) * LENGTH * u;
    if (Math.min(Math.abs(u), Math.abs(v)) < .04) {
      const span = Math.abs(v) * WIDTH + Math.abs(u) * LENGTH;
      t = Math.abs(centre) > side + span
        ? centre - Math.sign(centre) * span
        : (clamp(centre - span, side) + clamp(centre + span, side)) / 2;
    }
  }
  const along = clamp(t, side);
  const x = ref.x + nx * extent - nz * along;
  const z = ref.z + nz * extent + nx * along;
  if (gap > 0 && t !== along) {
    const spill = t - along;
    const distance = Math.hypot(gap, spill);
    if (distance >= CORNER + radius) return false;
    const tx = nx * gap - nz * spill;
    nz = (nz * gap + nx * spill) / distance;
    nx = tx / distance;
    gap = distance;
  }
  const depth = CORNER + radius - gap;
  if (depth < 1e-7) return false;
  const arm = CORNER - depth / 2;
  resolve(ref, fixed ? null : other, nx, nz, depth, x + nx * arm, z + nz * arm);
  return true;
}

export function createCollisions(colliders) {
  // Expand static cells once so a car only needs one lookup per step.
  const grid = new Map();
  const key = (i, j) => i * 65536 + j;
  const cell = x => Math.floor(x / CELL);
  for (const obstacle of colliders) {
    const {x, z, r} = obstacle;
    const reach = r + REACH;
    for (let i = cell(x - reach); i <= cell(x + reach); i++) {
      for (let j = cell(z - reach); j <= cell(z + reach); j++) {
        const id = key(i, j);
        if (!grid.has(id)) grid.set(id, []);
        grid.get(id).push(obstacle);
      }
    }
  }
  return function collide(cars, dt) {
    for (let pass = 0; pass < 3; pass++) {
      let touched = false;
      for (let i = 0; i < cars.length; i++) {
        const a = cars[i];
        if (a.safe > 0) continue;
        for (let j = i + 1; j < cars.length; j++) {
          const b = cars[j];
          if (b.safe > 0 || Math.abs(a.y - b.y) > 1.5) continue;
          if (contact(a, b, false)) touched = true;
        }
      }
      for (const car of cars) {
        const near = grid.get(key(cell(car.x), cell(car.z)));
        if (near) for (const obj of near) if (contact(car, obj, true)) touched = true;
      }
      if (!touched) break;
    }
  };
}
