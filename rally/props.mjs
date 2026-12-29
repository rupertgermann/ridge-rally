import { mesh } from './mesh.mjs'
import { addSpectators } from './spectators.mjs'

const ink = '#101518', orange = '#ff5425', white = '#fffae9', yellow = '#ffcf38'
const steel = { color: '#b0b9bb', material: 'metal' }
const gunmetal = '#53595a'

// Local x goes to the driver's right and positive z faces approaching cars.
function frame(p, yaw = p.yaw) {
  const c = Math.cos(yaw), s = Math.sin(yaw)
  const point = (x, y, z = 0) => [p.x + c*x - s*z, p.y + y, p.z + s*x + c*z]
  point.right = width => [c*width, 0, s*width]
  return point
}

export function buildProps(track, ground=track.height) {
  const b = mesh(), colliders = []
  const edge = track.halfWidth
  const winter = track.id === 'frost', farm = track.id === 'sun'
  const solid = ({ x, z }, r) => colliders.push({ x, z, r })

  // The timing hut faces the approaching cars. Fit its stone plinth to the
  // slope at all four corners, keeping the windows above the high side.
  function hut(s) {
    const roadSide = winter ? -1 : 1
    const p = track.at(s, -roadSide*10.65), baseAt = frame(p)
    const heights = []
    for (const x of [-1.4,1.4]) for (const z of [-1.7,1.7]) {
      const [u,,v] = baseAt(x,0,z)
      heights.push(ground(u,v))
    }
    const base = Math.min(...heights)-.65
    const floor = Math.max(...heights)
    const at = frame({...p,y:floor})
    for (const x of [-.79,.79]) for (const z of [-1,0,1]) {
      const [u,,v] = at(x,0,z)
      solid({x:u,z:v},.73)
    }
    const siding = farm ? '#a33620' : winter ? '#624035' : '#855535'
    const trim = farm ? '#f6edce' : '#e5c595'
    const roof = winter ? '#425064' : farm ? '#404441' : '#394945'
    const box = (x,y,z,w,h,d,c,roll=0) => b.box(at(x,y,z),[w,h,d],c,p.yaw,0,roll)
    box(0,(base-floor)/2,0,2.85,floor-base,3.44,'#736d65')
    box(0,1.22,0,2.8,2.44,3.4,siding)
    for (let i=1; i<12; i++) box(0,i*.2,0,2.815,.019,3.41,'#48291f')
    for (const side of [-1,1]) {
      for (const end of [-1,1]) box(side*1.36,1.24,end*1.66,.15,2.48,.15,trim)
      const z = 1.7*side
      b.tri(at(-1.4,2.44,z), at(1.4,2.44,z), at(0,3.29,z), siding)
      const slope = side*.546
      box(side*.87,2.79,0,2.09,.16,4.05,roof,slope)
      if (winter) box(side*.87,2.92,0,2.1,.14,4.08,'#f1f7ff',slope)
      box(side*.87,2.72,2.03,2.07,.15,.095,trim,slope)
    }
    // Recessed panes with projecting sills and individual mullions.
    const glass = {color:'#446486',material:'glass'}
    const interior = winter ? {color:'#bd752e',material:'lamp'} : '#235162'
    function windowBay(x,z,width,yaw) {
      const [u,y,v] = at(x,1.38,z)
      const center = frame({x:u,y,z:v},yaw)
      b.box(center(0,0),[width,.94,.035],interior,yaw)
      const pane = (x,y) => center(width*x,y,.035)
      b.quad(pane(-.5,-.47),pane(.5,-.47),pane(.5,.47),pane(-.5,.47),glass)
      for (const i of [-1,0,1]) b.box(center(i*width*.5,0,.06),[.085,1.04,.095],trim,yaw)
      for (const i of [-1,1]) b.box(center(0,i*.49,.08),[width+.22,.1,.16],trim,yaw)
    }
    windowBay(0,1.73,2.13,p.yaw)
    windowBay(roadSide*1.43,.68,1.21,p.yaw-roadSide*Math.PI/2)
    box(roadSide*1.425,.98,-.84,.09,1.96,1.04,trim)
    box(roadSide*1.48,.94,-.84,.05,1.88,.89,roof)
    box(roadSide*1.54,.9,-.51,.1,.08,.08,steel)
    box(roadSide*1.52,2.13,-.84,.25,.13,.32,{color:'#ffbe67',material:'lamp'})
    box(roadSide*1.52,2.22,-.84,.31,.06,.4,roof)
    const [u,,v] = at(roadSide*2.35,0,-.84)
    const rise = Math.max(.18,floor-ground(u,v))
    const steps = Math.min(5,Math.ceil(rise/.22))
    for (let i=0; i<steps; i++) {
      const x = roadSide*(1.59+.26*i), y = -i*rise/steps
      const height = y+floor-base
      box(x,y-height/2,-.84,.27,height,1.11,siding)
      box(x,y,-.84,.29,.05,1.16,trim)
    }
    const [stepX,,stepZ] = at(roadSide*(1.25+.26*steps),0,-.84)
    solid({x:stepX,z:stepZ},.47)
    box(0,2.24,1.76,2.42,.51,.1,ink)
    b.label(track.name ?? 'Lake Run',at(0,2.24,1.83),at.right(2.12),[0,.31,0],white)
    box(-.8,3.13,-.98,.39,1.32,.42,'#74574a')
    box(-.8,3.81,-.98,.5,.13,.54,winter ? white : gunmetal)
  }

  function gantry() {
    const start = track.at(0), at = frame(start)
    // The high chase camera must also clear the banner at full speed.
    const span = edge + 1.25, bottom = 5.2, top = bottom+1.65
    for (const side of [-1, 1]) {
      const x = side*span, foot = track.at(0, x)
      const floor = foot.y - start.y
      solid(foot, .69)
      // Square aluminium truss with a padded sleeve around each foot.
      for (const z of [-.35, .35]) {
        for (const dx of [-.35, .35]) {
          b.tube(at(x+dx, floor, z), at(x+dx, top, z), .063, steel, 6)
        }
        for (let i = 0; i < 8; i++) {
          const d = i % 2 ? -.35 : .35
          const y = .96+i*.73
          b.tube(at(x+d, y, z), at(x-d, y+.73, z), .044, steel, 5)
          b.tube(at(x+z, y, d), at(x+z, y+.73, -d), .044, steel, 5)
        }
      }
      b.box(at(x, floor+.48), [1.18, 1.48, 1.18], ink, start.yaw)
      b.box(at(x, floor+.96), [1.2, .27, 1.2], orange, start.yaw)
    }
    const half = span+.46
    b.box(at(0, (top+bottom)/2), [2*half, top-bottom, .92], ink, start.yaw)
    if (winter) b.box(at(0,top+.035),[2*half+.05,.09,1.01],'#f1f7ff',start.yaw)
    for (const side of [-1, 1]) {
      const face = (x, y) => at(side*x, y, side*.475)
      b.label('RIDGE', face(-2.33, bottom+.83), at.right(side*4.32), [0,1.14,0], white)
      b.label('RALLY', face(2.33, bottom+.83), at.right(side*4.32), [0,1.14,0], orange)
      for (const end of [-1, 1]) {
        const x = end*half
        for (let row = 0; row < 4; row++) {
          for (let col = 0; col < 5; col++) {
            if ((row+col)%2) continue
            const l = x - end*col*.4, r = l - end*.4, y = bottom+.025+row*.4
            b.quad(face(l,y), face(r,y), face(r,y+.4), face(l,y+.4), white)
          }
        }
        for (let i = 0; i < 3; i++) {
          const u = end*(half-2.7) + i*.27 - .43
          b.quad(face(u,bottom), face(u+.17,bottom), face(u+.56,top), face(u+.39,top), orange)
        }
      }
    }
  }

  function flag(s, side, dark) {
    const p = track.at(s, side*(edge+2.1)), yaw = p.yaw + side*.53
    const at = frame(p, yaw)
    solid(p, .13)
    b.tube(at(0,-.2), at(0,3.98), .041, gunmetal, 5)
    const cloth = dark ? ink : orange
    const a = (x, h) => at(side*x, h)
    b.quad(a(0,1.15), a(.85,.89), a(.85,3.48), a(0,3.48), cloth)
    b.quad(a(0,3.48), a(.85,3.48), a(.74,3.81), a(0,4.03), cloth)
    b.tri(a(0,4.03), a(.74,3.81), a(.45,3.99), cloth)
    b.label('RIDGE', at(side*.42,2.24,.014), [0,2.02,0], at.right(-.51), dark ? white : ink)
    for (let i = 0; i < 2; i++) {
      const y = 3.32+i*.17
      b.quad(at(-.34+side*.42,y,.014), at(.34+side*.42,y+.13,.014),
             at(.34+side*.42,y+.24,.014), at(-.34+side*.42,y+.11,.014), dark ? orange : white)
    }
  }

  function arrow(s, turn) {
    const p = track.at(s, -turn*(edge+1.94)), approach = track.at(s-22)
    const yaw = Math.atan2(p.x-approach.x, approach.z-p.z), at = frame(p, yaw)
    solid(p, .2)
    b.box(at(0,.67), [.115,1.92,.115], gunmetal, yaw)
    b.box(at(0,1.61,.09), [1.38,1.25,.085], ink, yaw)
    b.box(at(0,1.61,.14), [1.29,1.16,.025], yellow, yaw)
    if (winter) b.box(at(0,2.26,.09),[1.42,.07,.17],'#f1f7ff',yaw)
    const a = (x,y) => at(turn*x,1.61+y,.164)
    for (const end of [-.56,.56]) {
      b.quad(a(-.47,end), a(-.01,end), a(.49,0), a(.03,0), ink)
    }
  }

  function marker(s, side) {
    const p = track.at(s, side*(edge+.66)), at = frame(p)
    solid(p, .09)
    if (winter) {
      b.tube(at(0,-.2),at(0,1.84),.058,'#fb3318',5)
      b.tube(at(0,1.35),at(0,1.66),.063,white,5)
      b.tube(at(0,1.73),at(0,1.86),.066,'#172a46',5)
      return
    }
    b.box(at(0,.35), [.145,1.14,.11], white, p.yaw)
    b.box(at(0,.7), [.15,.28,.115], ink, p.yaw)
    b.box(at(0,.7,.062), [.079,.17,.015], side > 0 ? orange : white, p.yaw)
  }

  function tyres(s, side, color) {
    const p = track.at(s, side*(edge+1.29)), at = frame(p)
    solid(p, .41)
    const rubber = { color: '#28282a', material: 'rubber' }
    for (let i = 0; i < 10; i++) {
      const point = (angle, r, h) => at(r*Math.cos(angle), h, r*Math.sin(angle))
      const a = i*Math.PI/5, d = (i+1)*Math.PI/5
      function band(r, y, r2, y2, tint) {
        b.quad(point(a,r,y), point(d,r,y), point(d,r2,y2), point(a,r2,y2), tint)
      }
      for (let j = 0; j < 3; j++) {
        const y = j*.28-.06, tint = j === 1 ? color : rubber
        band(.36,y,.42,y+.05,tint)
        band(.42,y+.05,.42,y+.23,tint)
        band(.42,y+.23,.36,y+.28,tint)
      }
      band(.36,.78,.22,.78,rubber)
      band(.22,.78,.2,.6,ink)
      b.tri(at(0,.6), point(a,.2,.6), point(d,.2,.6), '#07090c')
    }
  }

  // A folded W-beam follows the road grade between driven steel posts.
  function rail(from, to, side) {
    const count = Math.ceil((to-from)/3.3)
    const section = [[0,.39],[-.09,.49],[0,.6],[-.09,.71],[0,.81]]
    const colors = [gunmetal,steel,gunmetal,steel]
    let prev, last
    for (let i = 0; i <= count; i++) {
      const p = track.at(from + (to-from)*i/count, side*(edge+1.33)), at = frame(p)
      b.box(at(side*.095,.29), [.16,1.06,.15], gunmetal, p.yaw)
      const points = section.map(([x,y]) => at(side*x,y))
      if (prev) {
        for (let j = 0; j < 4; j++) b.quad(prev[j], points[j], points[j+1], prev[j+1], colors[j])
        const n = Math.ceil(Math.hypot(p.x-last.x, p.z-last.z)/.9)
        for (let j = 0; j < n; j++) {
          solid({ x:last.x+(p.x-last.x)*j/n, z:last.z+(p.z-last.z)*j/n }, .31)
        }
      }
      prev = points
      last = p
    }
    solid(last, .31)
    tyres(from-.45,side,orange)
    tyres(to+.45,side,white)
  }

  function fence(from, to, side) {
    const count = Math.ceil((to-from)/2.5)
    let prev
    for (let i = 0; i <= count; i++) {
      const p = track.at(from + (to-from)*i/count, side*(edge+1.28)), at = frame(p)
      solid(p,.1)
      if (i && from > 0) solid(track.at(from+(to-from)*(i-.5)/count, side*(edge+1.28)),.1)
      b.box(at(0,.37), [.12,1.25,.12], '#776352', p.yaw)
      if (prev) {
        b.quad(prev(0,.23),at(0,.23),at(0,.85),prev(0,.85), i%2 ? ink : orange)
        b.quad(prev(0,.85),at(0,.85),at(0,.92),prev(0,.92), white)
      }
      prev = at
    }
  }

  // Open snow fencing lets the skyline show through the red weave.
  function net(from, to, side) {
    const n = Math.ceil((to-from)/2.65)
    let prev
    for (let i=0; i<=n; i++) {
      const p = track.at(from + (to-from)*i/n, side*(edge+1.29))
      b.box(frame(p)(0,.53), [.09,1.63,.09], '#284672', p.yaw)
      solid(p,.14)
      if (prev) {
        const point = (t,h) => [prev.x+(p.x-prev.x)*t,prev.y+(p.y-prev.y)*t+h,prev.z+(p.z-prev.z)*t]
        for (let j=0; j<6; j++) {
          const low = .14+j*.2, high = low+(j===5 ? .095 : .04)
          b.quad(point(0,low),point(1,low),point(1,high),point(0,high),'#ff3b0d')
        }
        for (let j=0; j<16; j++) {
          const t = j/16
          b.quad(point(t,.14),point(t+.012,.14),point(t+.012,1.2),point(t,1.2),'#ff3b0d')
        }
        for (const t of [1/3,2/3]) {
          const [x,,z] = point(t,0)
          solid({x,z},.14)
        }
      }
      prev = p
    }
  }

  // Round bales with binding twine, a bevel, and rings of cut straw.
  function bale(s, side) {
    const p = track.at(s,side*(edge+1.55)), at = frame(p,p.yaw+side*.24)
    solid(p,.72)
    const gold = '#dcad59', honey = '#be853b', straw = '#f2ce79', cord = '#674729'
    const rim = (i,x,r) => at(-side*x,.62+r*Math.cos(i*Math.PI/6),r*Math.sin(i*Math.PI/6))
    for (let i=0; i<12; i++) {
      function band(x,r,x2,r2,tint) {
        b.quad(rim(i,x,r),rim(i+1,x,r),rim(i+1,x2,r2),rim(i,x2,r2),tint)
      }
      for (const end of [-1,1]) {
        band(end*.56,.72,end*.64,.64,straw)
        band(end*.56,.72,end*.39,.72,gold)
        band(end*.39,.72,end*.355,.72,cord)
      }
      band(-.355,.72,.355,.72,i%3 ? gold : '#cda150')
      b.tri(at(side*.64,.62),rim(i,-.64,.64),rim(i+1,-.64,.64),honey)
      band(.64,.64,.65,.49,gold)
      band(.65,.49,.64,.44,honey)
      band(.64,.44,.655,.27,straw)
      band(.655,.27,.64,.22,honey)
      b.tri(at(-side*.65,.62),rim(i,.64,.22),rim(i+1,.64,.22),gold)
    }
  }

  gantry()
  hut(winter ? 29 : 33)
  for (const side of [-1,1]) {
    fence(-43,-27,side)
    fence(1.7,14,side)
    flag(-32,side,true)
    flag(-6,side,false)
    flag(14,side,true)
  }

  if (winter) {
    for (const s of [49,61,73,86,97,198,332,345,357,370,383,498,509,521,534,625,636,648,758,770,782]) arrow(s,1)
    for (const s of [148,164,177,236,251,438,449,461,473,678,690,703,715]) arrow(s,-1)
    for (const s of [54,63,82,92,198,207,343,351,370,381,504,518,532,637,649,765,777,789]) marker(s,1)
    for (const s of [149,163,175,239,252,443,454,465,476,681,692,704,714]) marker(s,-1)
    for (const s of [-40,-25,-12,7,21,36,221,269,308,412,558,592,734,805]) {
      marker(s,-1)
      marker(s,1)
    }
    for (const s of [109,124,139]) marker(s,1)
    rail(97,150,-1)
    net(50,85,-1)
    net(145,173,1)
    net(339,373,-1)
    net(496,529,-1)
    net(681,707,1)
    rail(442,468,1)
    rail(634,652,-1)
    flag(43,-1,false)
    flag(136,1,true)
    flag(322,-1,false)
    flag(429,1,false)
    flag(615,-1,true)
    flag(747,-1,false)
  } else if (farm) {
    for (const s of [71,86,101,132,147,162,233,245,256,351,362,373,384,395,452,467,482,497]) arrow(s,-1)
    for (const s of [265,275,287,299,310]) arrow(s,1)
    for (const s of [81,96,140,155,242,253,359,370,386,395,462,475,490]) marker(s,-1)
    for (const s of [273,285,299,310]) marker(s,1)
    for (const s of [27,53,117,181,219,338,423]) {
      marker(s,-1)
      marker(s,1)
    }
    for (const s of [75,138,238,365,387,471]) {
      for (const delta of [0,1.6,3.2]) bale(s+delta,1)
    }
    rail(98,116,1)
    rail(271,309,-1)
    flag(58,1,false)
    flag(174,-1,true)
    flag(228,1,false)
    flag(261,-1,true)
    flag(344,1,false)
    flag(446,1,true)
  } else {
    // Station metres on Lake Run. Leave the first view across the water open.
    rail(58,79,1)
    rail(224,251,1)
    rail(341,370,-1)
    rail(440,462,1)
    rail(628,651,-1)
    rail(738,769,1)
    for (const s of [54,67,81,213,226,240,264,431,441,452,467,559,729,739,751,765]) arrow(s,-1)
    for (const s of [136,334,344,355,369,620,631,642,655]) arrow(s,1)
    for (const s of [64,73,82,223,231,261,269,437,445,464,472,541,550,735,743,762,770]) marker(s,-1)
    for (const s of [138,147,343,351,366,374,627,635,651,659]) marker(s,1)
    for (const s of [35,110,178,300,402,497,579,690,784]) {
      marker(s,-1)
      marker(s,1)
    }
    flag(204,1,false)
    flag(323,-1,true)
    flag(421,1,false)
    flag(490,1,false)
    flag(605,-1,false)
    flag(719,1,true)
  }
  addSpectators(b,track,ground)
  return { mesh:b.finish(), colliders }
}
