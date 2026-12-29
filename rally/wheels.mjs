import { mesh } from './mesh.mjs'

const rubber = color => ({ color, material: 'rubber' })
const metal = color => ({ color, material: 'metal' })
const enamel = { color: '#fff8de', material: 'paint' }
const shadow = rubber('#15171a')
const tread = rubber('#373638')
const wall = rubber('#24252a')
const barrel = metal('#555458')
const alloy = metal('#aba99f')
const step = 2 * Math.PI / 28

export function wheel(side) {
  const b = mesh()
  // Mirror two axes so both wheels keep their winding and the print reads outwards.
  const point = (x, r, a) => [side * x, r * Math.cos(a), side * r * Math.sin(a)]
  function band(x, r, nextX, nextR, color, start = 0, end = 2 * Math.PI, count = 28) {
    for (let i = 0; i < count; i++) {
      const a = start + (end - start) * i / count
      const z = start + (end - start) * (i + 1) / count
      b.quad(point(x, r, a), point(x, r, z), point(nextX, nextR, z), point(nextX, nextR, a), color)
    }
  }

  // Follow the cross section from the inboard bead over the shoulder to the rim.
  band(-.09, .195, -.119, .29, shadow)
  band(-.119, .29, -.108, .337, wall)
  band(-.108, .337, .108, .337, shadow)
  band(.108, .337, .123, .309, tread)
  band(.123, .309, .125, .302, wall)
  band(.125, .302, .125, .234, rubber('#2d2d30'))
  band(.125, .234, .116, .21, wall)
  band(.116, .21, .122, .202, alloy)
  band(.122, .202, .122, .19, enamel)
  band(.122, .19, .107, .184, metal('#d7d1c0'))
  band(.107, .184, -.09, .184, barrel)
  band(-.09, .184, -.09, .195, barrel)

  // Offset the three rows of gravel blocks and sweep their edges across the tyre.
  function block(x, X, r, R, a, sweep) {
    const end = a + .78 * step
    const l = point(x, r, a), h = point(x, r, end)
    const L = point(X, R, a + sweep), H = point(X, R, end + sweep)
    const p = point(x, .331, a), q = point(x, .331, end)
    const P = point(X, .331, a + sweep), Q = point(X, .331, end + sweep)
    b.quad(l, h, H, L, tread)
    b.quad(p, q, h, l, wall)
    b.quad(L, H, Q, P, wall)
    b.quad(p, l, L, P, wall)
    b.quad(h, q, Q, H, wall)
  }
  for (let i = 0; i < 28; i++) {
    const a = i * step
    block(-.112, -.045, .345, .354, a, .065)
    block(-.037, .037, .355, .355, a + step / 2, i % 2 ? .014 : -.014)
    block(.045, .112, .354, .345, a + .065, -.065)
  }

  // Recessed brake disc and machined friction surface.
  const disc = (x, end, r, color, sides, offset = 0, a = 0) =>
    b.tube(point(x, offset, a), point(end, offset, a), r, color, sides)
  disc(-.023, .009, .154, barrel, 28)
  band(.01, .15, .01, .092, metal('#89857f'))
  disc(.009, .085, .072, enamel, 16)

  for (let i = 0; i < 8; i++) {
    const a = i * Math.PI / 4
    // Paired drill holes visible between the spokes.
    for (const [radius, angle] of [[.132, a + .31], [.115, a + .46]]) {
      const center = point(.011, radius, angle)
      const edge = t => [center[0], center[1] + .006 * Math.cos(t), center[2] + side * .006 * Math.sin(t)]
      for (let j = 0; j < 6; j++) b.tri(center, edge(j * Math.PI / 3), edge((j + 1) * Math.PI / 3), shadow)
    }
    // The spokes dish down towards the hub and flare into the lip.
    function spoke(r, x, width) {
      return [
        point(x, r, a - width), point(x, r, a + width),
        point(.042, r, a - width), point(.042, r, a + width),
      ]
    }
    const root = spoke(.062, .08, .31)
    const knee = spoke(.115, .107, .145)
    const tip = spoke(.19, .11, .135)
    for (const [inner, outer] of [[root, knee], [knee, tip]]) {
      const [l, h, p, q] = inner, [L, H, P, Q] = outer
      b.quad(l, L, H, h, enamel)
      b.quad(l, p, P, L, alloy)
      b.quad(h, H, Q, q, alloy)
      b.quad(p, q, Q, P, barrel)
    }
  }

  disc(.085, .096, .031, barrel, 12)
  disc(.096, .098, .023, metal('#e7441e'), 12)
  for (let i = 0; i < 4; i++) {
    const a = i * Math.PI / 2
    disc(.085, .087, .014, shadow, 8, .051, a)
    disc(.087, .098, .009, alloy, 6, .051, a)
  }

  const ink = '#f6cc61'
  for (const [i, letter] of [...'RIDGE'].entries()) {
    const a = (2 - i) * .156
    b.label(letter, point(.126, .268, a), [0, .034 * Math.sin(a), -side * .034 * Math.cos(a)],
      point(0, .043, a), ink)
  }
  for (const a of [Math.PI / 2, -Math.PI / 2]) {
    band(.126, .284, .126, .275, ink, a - .19, a + .19, 4)
    band(.126, .267, .126, .258, ink, a - .12, a + .12, 3)
  }
  return b.finish()
}
