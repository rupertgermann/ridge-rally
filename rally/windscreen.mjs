import { screenPoint } from './cockpit.mjs'
import { setModel } from './graphics.mjs'

// Distances on the glass, in metres from the middle of the bottom seal.
const bottom = screenPoint(1,0), top = screenPoint(1,1)
const height = Math.hypot(top[1]-bottom[1],top[2]-bottom[2])
const pivots = [-.555,.09]
const rest = .085, travel = 1.49
const period = 1.42, stroke = 1.24
const lifetime = 1.5
const car = new Float64Array(16), eye = new Float64Array(16)
let bead

// The dark rim and the reflected sky sit on opposite sides of a water bead.
function droplet() {
  const tile = document.createElement('canvas')
  tile.width = tile.height = 32
  const c = tile.getContext('2d')
  const light = c.createLinearGradient(0,2,0,30)
  light.addColorStop(0,'#0513249c')
  light.addColorStop(.52,'#23354620')
  light.addColorStop(.82,'#d7f0ff88')
  light.addColorStop(1,'#e6f4ff20')
  c.fillStyle = light
  c.beginPath()
  c.ellipse(16,16,13,14,0,0,2*Math.PI)
  c.fill()
  c.strokeStyle = '#08142364'
  c.lineWidth = 2
  c.stroke()
  c.fillStyle = '#f1faffdd'
  c.beginPath()
  c.ellipse(11,8,4,2.1,-.54,0,2*Math.PI)
  c.fill()
  return tile
}

// Invert the crank motion so replay seeks need no history or simulated wipes.
function cleared(x,v,age,phase) {
  for (const pivot of pivots) {
    const dx = x-pivot, dy = v+.012
    const radius = Math.hypot(dx,dy)
    if (radius<.065 || radius>.61) continue
    const fraction = (Math.atan2(dy,dx)-rest)/travel
    if (fraction<0 || fraction>1) continue
    const up = stroke*Math.acos(1-2*fraction)/(2*Math.PI)
    const down = stroke-up
    const last = phase>=down ? down : phase>=up ? up : down-period
    if (age>=phase-last) return true
  }
  return false
}

export function drawWindscreen(ctx,w,h,g) {
  if (g.weather!=='storm' || !g.camera?.cockpit) return
  const time = g.now, phase = time-Math.floor(time/period)*period
  setModel(car,g.player)
  setModel(eye,g.camera)
  const lens = .5*h/Math.tan(g.camera.fov*.5)
  function project(x,v) {
    const y = bottom[1]+(top[1]-bottom[1])*v/height
    const z = bottom[2]+(top[2]-bottom[2])*v/height
    const dx = x*car[0]+y*car[4]+z*car[8]+car[12]-eye[12]
    const dy = x*car[1]+y*car[5]+z*car[9]+car[13]-eye[13]
    const dz = x*car[2]+y*car[6]+z*car[10]+car[14]-eye[14]
    const k = -lens/(dx*eye[8]+dy*eye[9]+dz*eye[10])
    return [.5*w+k*(dx*eye[0]+dy*eye[1]+dz*eye[2]),
            .5*h-k*(dx*eye[4]+dy*eye[5]+dz*eye[6]), k]
  }

  ctx.save()
  ctx.beginPath()
  for (const [x,v] of [[-bottom[0],0],[bottom[0],0],[top[0],height],[-top[0],height]]) {
    const [u,y] = project(x,v)
    ctx.lineTo(u,y)
  }
  ctx.clip()
  bead ??= droplet()
  // Stagger impacts and seed each generation independently of frame rate.
  for (let i=0;i<720;i++) {
    const tick = time/lifetime + i*.61803399
    const age = (tick-Math.floor(tick))*lifetime
    const key = Math.imul(i+1,17431)+Math.imul(Math.floor(tick),98137)
    let seed = Math.imul(key^(key>>>16),0x45d9f3b)
    const random = () => ((seed = Math.imul(seed,1664525)+1013904223)>>>0)/4294967296
    const x = (random()*2-1)*bottom[0]
    const size = .0016+.0057*random()**3
    const v = random()*height-age*age*size*1.6
    if (cleared(x,v,age,phase)) continue
    const [u,y,k] = project(x,v)
    const d = size*k
    if (u < -d || u > w+d) continue
    ctx.globalAlpha = .78*Math.min(1,age*22,(lifetime-age)*6)
    ctx.drawImage(bead,u-d*.5,y-d*.54,d,d*1.08)
  }

  const angle = rest + travel*.5*(1-Math.cos(2*Math.PI*Math.min(1,phase/stroke)))
  const c = Math.cos(angle), s = Math.sin(angle)
  ctx.globalAlpha = .93
  ctx.lineCap = 'round'
  for (const pivot of pivots) {
    function line(r1,r2,offset,width,color) {
      const [x,y,a] = project(pivot+c*r1-s*offset,s*r1+c*offset-.012)
      const [u,v,b] = project(pivot+c*r2-s*offset,s*r2+c*offset-.012)
      ctx.strokeStyle = color
      ctx.lineWidth = Math.max(.6,width*(a+b)*.5)
      ctx.beginPath()
      ctx.moveTo(x,y)
      ctx.lineTo(u,v)
      ctx.stroke()
    }
    line(.065,.61,0,.009,'#0c1118')
    line(.077,.596,.002,.0016,'#52606a')
    line(0,.325,-.009,.008,'#161d25')
    line(.28,.361,-.003,.018,'#242f39')
    line(.29,.352,.002,.003,'#667381')
  }
  ctx.restore()
}
