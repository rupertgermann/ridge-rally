import lake from './stages/lake.mjs'
import frost from './stages/frost.mjs'
import sun from './stages/sun.mjs'

const mix = (a,b,t) => a+(b-a)*t
const clamp = t => Math.max(0, Math.min(1,t))
const smooth = t => t*t*(3-2*t)
const shoulder = 8.5
const verge = 16

// Surveyed on the 385² Slimeworld grid. Interpolate elevation and grade
// independently of the terrain noise to keep the surface drivable.
function profile(length,course) {
  const [,height,grade] = course.stations[0]
  const stations = [...course.stations,[length,height,grade]]
  return s => {
    const i = stations.findIndex(([end]) => end > s)
    const [a,y,grade] = stations[i-1]
    const [b,h,slope] = stations[i]
    const t = (s-a)/(b-a)
    const rise = (b-a)*t*(1-t)*mix(grade,-slope,t)
    let elevation = mix(y,h,smooth(t)) + rise
    for (const [centre,lift,radius] of course.crests ?? []) {
      if (Math.abs(s-centre)<radius) elevation += lift*.5*(1+Math.cos((s-centre)*Math.PI/radius))
    }
    return elevation
  }
}

function survey(course) {
  const {start,bends} = course
  let [x,z] = start
  let length = 0
  const path = [{x,z,s:0}]
  for (const [ax,az,bx,bz,cx,cz] of bends) {
    const x0=x, z0=z
    for (let j=1; j<=256; j++) {
      const t=j/256, u=1-t
      const px=u**3*x0 + 3*u*u*t*ax + 3*u*t*t*bx + t**3*cx
      const pz=u**3*z0 + 3*u*u*t*az + 3*u*t*t*bz + t**3*cz
      length += Math.hypot(px-x,pz-z)
      x=px
      z=pz
      path.push({x,z,s:length})
    }
  }

  // Uniform half-metre stations make both lookahead and reversing inexpensive.
  const count = Math.ceil(length*2)
  const step = length/count
  const elevation = profile(length,course)
  let j=1
  const nodes = Array.from({length:count}, (_,i) => {
    const s=i*step
    while (path[j].s < s) j++
    const a=path[j-1], b=path[j], t=(s-a.s)/(b.s-a.s)
    return {x:mix(a.x,b.x,t), z:mix(a.z,b.z,t), y:elevation(s)}
  })
  const node = i => nodes[(i+count)%count]
  for (let i=0; i<count; i++) {
    const a=node(i-1), b=node(i+1)
    nodes[i].yaw = Math.atan2(b.x-a.x,a.z-b.z)
    nodes[i].pitch = Math.atan2(node(i+3).y-node(i-3).y,6*step)
  }
  for (let i=0; i<count; i++) {
    const turn = n => {
      const angle = node(i+n).yaw-node(i-n).yaw
      return Math.atan2(Math.sin(angle),Math.cos(angle))/(2*n*step)
    }
    nodes[i].curvature = turn(5)
    nodes[i].bank = .085*Math.tanh(19*turn(22))
  }
  return {length,step,nodes}
}

// Only nodes within one cell diagonal of the best distance at its centre
// can win a nearest-point query anywhere in that cell.
function spatialIndex(nodes) {
  const bins = []
  const all = nodes.map((_,i) => i)
  const distances = new Float64Array(nodes.length)
  for (let z=-188; z<192; z+=8) {
    for (let x=-188; x<192; x+=8) {
      let best = Infinity
      for (let i=0; i<nodes.length; i++) {
        const d = (x-nodes[i].x)**2+(z-nodes[i].z)**2
        distances[i] = d
        best = Math.min(d,best)
      }
      const limit = (Math.sqrt(best)+8*Math.SQRT2)**2
      const bin = []
      for (let i=0; i<nodes.length; i++) if (distances[i]<=limit) bin.push(i)
      bins.push({bin, distant: Math.sqrt(best) > verge+4*Math.SQRT2+1})
    }
  }
  const outside = {bin:all, distant:true}
  return (x,z) => x < -192 || x >= 192 || z < -192 || z >= 192 ? outside :
    bins[Math.floor((z+192)/8)*48+Math.floor((x+192)/8)]
}

export const courses = {lake,frost,sun}

export function createTrack(getRawHeight,course='lake') {
  if (typeof course==='string') course=courses[course]
  const {id,name,halfWidth=6.5} = course
  const {length,step,nodes} = survey(course)
  const candidates = spatialIndex(nodes)
  const count = nodes.length

  function surface(x,z,y,bank,offset,s) {
    const d = Math.abs(offset)
    if (d>=verge) return getRawHeight(x,z)
    const berm = .07*smooth(clamp(1-Math.abs(d-halfWidth+.1)))
    const crown = -.0016*offset*offset
    const gravel = .009*Math.sin(.63*x+.87*z) + .005*Math.cos(1.71*x-.77*z)
    const road = y-offset*Math.tan(bank)+crown+berm+gravel
    if (d<=shoulder) return road
    const end = course.verge?.(s,offset) ?? verge
    return mix(road,getRawHeight(x,z),smooth(clamp((d-shoulder)/(end-shoulder))))
  }

  function at(s,offset=0) {
    s = ((s%length)+length)%length
    const q=s/step, i=Math.floor(q), t=q-i
    const a=nodes[i%count], b=nodes[(i+1)%count]
    let angle=b.yaw-a.yaw
    if (Math.abs(angle)>Math.PI) angle -= Math.sign(angle)*2*Math.PI
    const yaw=a.yaw+angle*t, bank=mix(a.bank,b.bank,t)
    const x=mix(a.x,b.x,t)+Math.cos(yaw)*offset
    const z=mix(a.z,b.z,t)+Math.sin(yaw)*offset
    // A wide offset can cross onto the neighbouring leg of a switchback.
    const y=Math.abs(offset)>shoulder ? height(x,z) : surface(x,z,mix(a.y,b.y,t),bank,offset,s)
    return {x,y,z,yaw,s,curvature:mix(a.curvature,b.curvature,t),bank,pitch:mix(a.pitch,b.pitch,t)}
  }

  function nearest(x,z,cell=candidates(x,z)) {
    let best=Infinity, i=0
    for (const k of cell.bin) {
      const n=nodes[k], d=(x-n.x)**2+(z-n.z)**2
      if (d<best) { best=d; i=k }
    }
    // Interpolate between transverse sections so a wheel crossing a
    // station boundary follows the same grade on both sides.
    const along = n => (x-n.x)*Math.sin(n.yaw)-(z-n.z)*Math.cos(n.yaw)
    const a=along(nodes[i]), dir=a>0 ? 1 : -1
    const b=along(nodes[(i+dir+count)%count])
    const t=a===b ? 0 : clamp(a/(a-b))
    const p=at((i+dir*t)*step)
    const dx=x-p.x, dz=z-p.z
    p.offset=dx*Math.cos(p.yaw)+dz*Math.sin(p.yaw)
    p.distance=Math.hypot(dx,dz)
    return p
  }

  function height(x,z) {
    const cell=candidates(x,z)
    if (cell.distant) return getRawHeight(x,z)
    const p=nearest(x,z,cell)
    if (p.distance>=verge) return getRawHeight(x,z)
    const q=p.s/step, i=Math.floor(q)
    const y=mix(nodes[i%count].y,nodes[(i+1)%count].y,q-i)
    return surface(x,z,y,p.bank,p.offset,p.s)
  }

  return {id,name,length,halfWidth,at,nearest,height}
}
