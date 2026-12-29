// Vertex layout shared with graphics.mjs. Integer bands above red carry the material.
const materials = ['', 'glass', 'metal', 'paint', 'lamp', 'brake', 'rubber']

function rgb(value) {
  const hex = typeof value === 'string' ? value : value.color
  const bits = parseInt(hex.slice(1), 16)
  const material = value.material ? materials.indexOf(value.material) : 0
  if (material < 0) throw new Error('Unknown material ' + value.material)
  return [2 * material + (bits >> 16) / 255, ((bits >> 8) & 255) / 255, (bits & 255) / 255]
}

export function mesh() {
  let data = new Float32Array(9 * 1024)
  let count = 0

  function face(a, b, c, color) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2]
    const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2]
    const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx
    const length = Math.sqrt(x*x + y*y + z*z)
    if (!length) return
    if (count + 27 > data.length) {
      const next = new Float32Array(data.length * 2)
      next.set(data)
      data = next
    }
    for (const point of [a, b, c]) {
      data.set(point, count)
      data[count + 3] = x / length
      data[count + 4] = y / length
      data[count + 5] = z / length
      data.set(color, count + 6)
      count += 9
    }
  }

  return {
    tri(a, b, c, color) {
      face(a, b, c, rgb(color))
      return this
    },

    quad(a, b, c, d, color) {
      const tint = rgb(color)
      face(a, b, c, tint)
      face(a, c, d, tint)
      return this
    },

    box(center, size, color, yaw = 0, pitch = 0, roll = 0) {
      const cy = Math.cos(yaw), sy = Math.sin(yaw)
      const cp = Math.cos(pitch), sp = Math.sin(pitch)
      const cr = Math.cos(roll), sr = Math.sin(roll)
      const corners = []
      for (let i = 0; i < 8; i++) {
        const x = size[0] * (i & 1 ? .5 : -.5)
        const y = size[1] * (i & 2 ? .5 : -.5)
        const z = size[2] * (i & 4 ? .5 : -.5)
        const rx = cr*x + sr*y, ry = cr*y - sr*x
        const py = cp*ry - sp*z, pz = sp*ry + cp*z
        corners.push([center[0] + cy*rx - sy*pz, center[1] + py, center[2] + sy*rx + cy*pz])
      }
      const [a,b,c,d,e,f,g,h] = corners
      this.quad(a,c,d,b,color).quad(e,f,h,g,color)
      this.quad(a,e,g,c,color).quad(b,d,h,f,color)
      return this.quad(a,b,f,e,color).quad(c,g,h,d,color)
    },

    tube(a, b, radius, color, sides = 8) {
      const x = b[0]-a[0], y = b[1]-a[1], z = b[2]-a[2]
      const length = Math.hypot(x,y,z)
      if (!length) return this
      // Construct a perpendicular frame even for a vertical axis.
      const k = radius / (Math.abs(y) < .9*length ? Math.hypot(z,x) : Math.hypot(y,x))
      const [ux,uy,uz] = Math.abs(y) < .9*length ? [z*k,0,-x*k] : [y*k,-x*k,0]
      const vx = (y*uz-z*uy)/length, vy = (z*ux-x*uz)/length, vz = (x*uy-y*ux)/length
      let lastA, lastB
      for (let i = 0; i <= sides; i++) {
        const angle = (i % sides) * 2*Math.PI / sides
        const co = Math.cos(angle), si = Math.sin(angle)
        const dx = ux*co + vx*si, dy = uy*co + vy*si, dz = uz*co + vz*si
        const p = [a[0]+dx, a[1]+dy, a[2]+dz]
        const q = [b[0]+dx, b[1]+dy, b[2]+dz]
        if (i) {
          this.quad(lastA,p,q,lastB,color)
          this.tri(a,p,lastA,color).tri(b,lastB,q,color)
        }
        lastA = p
        lastB = q
      }
      return this
    },

    label(text, center, right, up, color, slant = .13) {
      const chars = String(text).toUpperCase()
      const width = chars.length * 12 - 6 * (chars.split(' ').length - 1) - 2 + Math.abs(slant)*14
      let cursor = 0
      function point(x, y) {
        const u = (cursor + x + slant*(y-7) + Math.abs(slant)*7) / width - .5
        const v = y/14 - .5
        return [0,1,2].map(j => center[j] + u*right[j] + v*up[j])
      }
      for (const char of chars) {
        for (const [bottom,top,l,r,L=l,R=r] of glyphs[char] ?? []) {
          this.quad(point(l,bottom), point(r,bottom), point(R,top), point(L,top), color)
        }
        cursor += char === ' ' ? 6 : 12
      }
      return this
    },

    finish() {
      return { vertices: data.subarray(0, count) }
    }
  }
}

// A compact sign painter's alphabet on a 10 × 14 grid. Each stroke is a
// trapezoid [bottom, top, bottomLeft, bottomRight, topLeft?, topRight?].
const stem = [0,14,0,3]
const top = [11,14,0,10], base = [0,3,0,10], bar = [5.5,8.5,0,10]
const cap = [11,14,0,10,2,8], foot = [0,3,2,8,0,10]
const left = [3,11,0,3], right = [3,11,7,10]
const ring = [cap, left, right, foot]
const bowl = [[11,14,0,10,0,8], [8,11,7,10], [5,8,0,8,0,10]]
const glyphs = {
  A: [[0,14,0,3,2.5,5.5], [0,14,7,10,4.5,7.5], [3,6,2,8]],
  B: [stem, [11,14,0,10,0,8], [8.5,11,7,10], [7,8.5,0,8.5,0,10],
      [5.5,7,0,10,0,8.5], [3,5.5,7,10], [0,3,0,8,0,10]],
  C: [cap, left, foot, [9,11,7,10], [3,5,7,10]],
  D: [stem, [11,14,0,10,0,7], right, [0,3,0,7,0,10]],
  E: [stem, top, base, [5.5,8.5,0,8]],
  F: [stem, top, [5.5,8.5,0,8]],
  G: [cap, left, foot, [3,8,7,10], [5.5,8,5,10]],
  H: [stem, bar, [0,14,7,10]],
  I: [top, base, [3,11,3.5,6.5]],
  J: [top, right, foot, [3,6,0,3]],
  K: [stem, [5,14,1.5,5,6.5,10], [0,8,6.5,10,2,5.5]],
  L: [stem, base],
  M: [[0,14,0,2.7], [0,14,7.3,10], [3,14,4,6,0,3.5], [3,14,4,6,6.5,10]],
  N: [stem, [0,14,7,10], [0,14,7,10,0,3]],
  O: ring,
  P: [stem, ...bowl],
  Q: [...ring, [0,6,7,10,4,7]],
  R: [stem, ...bowl, [0,6,6.5,10,3.5,7]],
  S: [cap, [8,11,0,3], [5.5,8.5,1.5,10,0,8.5], [3,6,7,10], foot],
  T: [top, [0,11,3.5,6.5]],
  U: [[3,14,0,3], [3,14,7,10], foot],
  V: [[0,14,2.5,5.5,0,3], [0,14,4.5,7.5,7,10]],
  W: [[0,14,1,3.5,0,2.5], [0,14,6.5,9,7.5,10], [0,10,1,3.5,4,6], [0,10,6.5,9,4,6]],
  X: [[0,14,0,3.5,6.5,10], [0,14,6.5,10,0,3.5]],
  Y: [[0,6,3.5,6.5], [5,14,3.5,6.5,0,3.5], [5,14,3.5,6.5,6.5,10]],
  Z: [top, base, [3,11,0,3.8,6.2,10]],
  0: ring,
  1: [[0,14,4,7], [9,14,1,4,4,6], base],
  2: [cap, [9,11,7,10], [3,9,0,5,7,10], base],
  3: [[11,14,0,10,0,8], [8.5,11,7,10], [7,8.5,3,8.5,3,10],
      [5.5,7,3,10,3,8.5], [3,5.5,7,10], [0,3,0,8,0,10]],
  4: [[0,14,6,9], [3,6,0,10], [6,14,0,3,3,6]],
  5: [top, [5.5,11,0,3], [5.5,8.5,0,10,0,8], [3,5.5,7,10], [0,3,0,8,0,10]],
  6: [[11,14,0,10,2,10], left, foot, [5.5,8.5,0,10,0,8], [3,5.5,7,10]],
  7: [top, [0,11,1,4.5,6.5,10]],
  8: [...ring, bar],
  9: [cap, right, [8.5,11,0,3], [5.5,8.5,2,10,0,10], [0,3,0,8,0,10]],
  '-': [[5.5,8.5,1,9]],
  '.': [[0,3,3.5,6.5]],
  '/': [[0,14,0,3,7,10]],
  '+': [bar, [2,12,3.5,6.5]],
}
