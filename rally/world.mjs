import { renderer } from '../web/device.mjs'
import { createTrack } from './track.mjs'
import { createGraphics } from './graphics.mjs'
import { carBody } from './car.mjs'
import { wheel } from './wheels.mjs'
import { buildProps } from './props.mjs'
import { createRoad } from './road.mjs'
import { createEffects } from './effects.mjs'
import { writeLamps } from './lamps.mjs'
import { createCockpit } from './cockpit.mjs'

const embedded = id => document.getElementById(id).textContent

async function load(id) {
  const packed = Uint8Array.from(atob(embedded(id)), c => c.charCodeAt(0))
  const stream = new Blob([packed]).stream().pipeThrough(new DecompressionStream('gzip'))
  const {instance:{exports:wasm}} = await WebAssembly.instantiate(await new Response(stream).arrayBuffer())
  const alloc = n => wasm.__slime_bump_alloc(n, 16)
  function slice(count, Type = Float32Array) {
    const at = alloc(count * 4), ref = alloc(8)
    new Uint32Array(wasm.memory.buffer, ref, 2).set([at, count])
    return { at, ref, count, get data() { return new Type(wasm.memory.buffer, at, count) } }
  }
  return {wasm, alloc, slice}
}

// Barycentric interpolation on the same triangles as sandbox.volume.ground.
function heightField(h) {
  return (x,z) => {
    const u = Math.min(384,Math.max(0,x+192)), v = Math.min(384,Math.max(0,z+192))
    const i = Math.min(383,Math.floor(u)), j = Math.min(383,Math.floor(v))
    const k = j*385+i, a = u-i, b = v-j
    return a+b <= 1 ? h[k]*(1-a-b) + h[k+1]*a + h[k+385]*b :
      h[k+386]*(a+b-1) + h[k+1]*(1-b) + h[k+385]*(1-a)
  }
}

export async function createWorld(view, liveries, progress) {
  const manifest = JSON.parse(embedded('manifest'))
  const [{wasm:x,alloc,slice},plants] = await Promise.all(['slimeworld','botany'].map(load))
  const state = alloc(manifest.bytes)
  const frame = slice(manifest.floats), camera = slice(14)
  const elevation = slice(385*385), proximity = slice(385*385), stems = slice(5200*4)
  const vertices = slice(12000010), indices = slice(3600000,Uint32Array)
  const pixels = plants.slice(1024*1024)
  if (!x.open_world(state,0,0)) throw Error('Cannot open the valley')
  const count = x.survey_route(state,elevation.ref,stems.ref)
  const original = elevation.data.slice(), forest = stems.data.slice()
  const rawHeight = heightField(original)
  const heights = elevation.data, distance = proximity.data
  await progress('Growing the forest', 35)
  const gpu = renderer(view,manifest)
  const gl = view.getContext('webgl2')
  const tile = new Uint8Array(plants.wasm.memory.buffer,pixels.at,4194304)
  gpu.sheet(3,4,2,8,i => { plants.wasm.paint(pixels.ref,i); return tile })
  for (const [slot,generate] of [[1,x.grain],[10,x.relief]]) {
    gpu.sheet(slot,1,1,1,() => {
      generate(vertices.ref)
      return new Uint8Array(x.memory.buffer,vertices.at,4194304)
    })
  }
  await progress('Raising the peaks', 55)
  function layer(id) {
    const size = id===7 ? x.geometry(state,id,vertices.ref,indices.ref)
      : x.route_mesh(state,id,proximity.at,proximity.count,vertices.ref,indices.ref)
    gpu.upload(id, vertices.data.subarray(0,vertices.data.at(-1)*10),indices.data.subarray(0,size))
  }
  layer(0)
  const gfx = createGraphics(gl)
  const ground = heightField(heights)
  const effects = createEffects(gl,ground)
  let course, road
  function mount(id) {
    const track = createTrack(rawHeight,id)
    heights.set(original)
    for (let i=0; i<heights.length; i++) {
      const px = i%385-192, pz = Math.floor(i/385)-192
      distance[i] = track.nearest(px,pz).distance
      if (distance[i]<18) heights[i] = track.height(px,pz)
    }
    const props = buildProps(track,ground)
    const trees = [], list = stems.data
    list.set(forest)
    for (let i=0; i<count*4; i+=4) {
      const x = list[i], z = list[i+1], h = list[i+2]
      if (list[i+3]) continue
      const p = track.nearest(x,z)
      const clearance = p.s < 44 || p.s > track.length-32 ? 13 : 9.2
      if (p.distance < clearance) list[i+3] = 1
      else trees.push({x,z,r:Math.max(.15,h*.019)})
    }
    x.grade_route(state,elevation.at,elevation.count,stems.at,stems.count)
    for (const id of [1,2,3,4]) layer(id)
    if (course) gfx.dispose(course)
    road?.dispose()
    course = gfx.upload(props.mesh)
    road = createRoad(gl,track)
    previousRes = ''
    return { track, obstacles:props.colliders, colliders:props.colliders.concat(trees) }
  }
  await progress('Warming up the grid', 78)
  const bodies = liveries.map(livery => gfx.upload(carBody(livery)))
  const cockpit = createCockpit(gfx)
  const wheels = [-1,1].flatMap(side => {
    const handle = gfx.upload(wheel(side))
    return [-1.29,1.29].map(z => ({handle, point:[side*.82,.355,z]}))
  })
  function drawCar(car,tint,alpha) {
    gfx.draw(bodies[car.id ?? 0],car,tint,alpha)
    for (const {handle,point} of wheels) gfx.draw(handle,{...car,wheel:point},tint,alpha)
  }

  let previousRes = '', workingScale = 1, elapsed = 0, frames = 0
  function draw(game,cam,dt) {
    game.camera = cam
    const {width:w, height:h, quality} = game
    if (gpu.lost() || w < 16 || h < 16) return
    if (game.phase === 'racing' && quality === 'auto' && dt>0) {
      elapsed += dt
      if (++frames >= 75) {
        const ms = elapsed*1000/frames
        if (ms > 26) workingScale = Math.max(.6,workingScale - .12)
        else if (ms < 17.8) workingScale = Math.min(1,workingScale + .06)
        frames = elapsed = 0
      }
    }
    const limit = quality==='high' ? 2304 : quality==='low' ? 1024 : 1664*workingScale
    const scale = Math.min(devicePixelRatio, limit/Math.max(w,h))
    const width = Math.round(w*scale), height = Math.round(h*scale)
    const shadow = quality==='low' ? 1024 : quality==='high' ? 3072 : 2048
    const samples = quality==='low' ? 1 : quality==='high' ? 4 : 2
    const res = [width,height,shadow,samples].join('/')
    gpu.resize(width,height,shadow,samples)
    // Day 0 has a storm over the lake at 16:06. Day 1 is clear at dusk.
    const hour = {storm:16.1,sunset:17.13,sunrise:7.68,night:22.4}[game.weather]
    camera.data.set([cam.x,cam.y,cam.z,cam.yaw,cam.pitch,cam.roll,1/Math.tan(cam.fov*.5),
      width,height,game.now,hour,shadow,Number(previousRes!==res),Number(game.weather==='sunset')])
    previousRes = res
    x.rally_frame(state,camera.at,camera.count,frame.ref)
    const f = frame.data
    // Slimeworld's eagle and flock follow the world clock over the lake.
    // Their positions are also deterministic when scrubbing the replay.
    const birds = game.weather==='sunrise' || game.weather==='sunset'
    if (birds) layer(7)
    const scenery = (game.track.id==='frost' ? 15 : 31) | (birds ? 128 : 0)
    writeLamps(f,game)
    game.gust = f[146]
    game.flash = f[147]
    if (game.reducedMotion) {
      f[67] = 0
      f[147] = 0
    } else if (['menu','paused','finished'].includes(game.phase)) f[147] = 0
    game.boltBearing = f[150]
    game.boltDistance = f[151]
    function objects(f,pass) {
      if (pass===2) road.draw(f,pass,game)
      gfx.begin(f,pass,game)
      gfx.draw(course)
      if (pass!==4) {
        for (const car of game.field) {
          if (cam.cockpit && pass===2 && car===game.player) {
            cockpit.draw(car,game)
            continue
          }
          if (car.ai && Math.hypot(car.x-cam.x,car.z-cam.z)>160) continue
          const opacity = car.ai && car.race.finished ? Math.min(1,2+car.race.finishTime-game.time)
            : car.safe>0 && car.ai ? .6 : 1
          drawCar(car,undefined,opacity)
        }
        if (game.phantom && pass===2) {
          const d = Math.hypot(game.phantom.x-game.player.x,game.phantom.z-game.player.z)
          if (d>1.5) drawCar(game.phantom,[.57,.96,1],.39*Math.min(1,(d-1.5)/2))
        }
      }
      gfx.end()
      if (pass===2) effects.draw(f,pass)
    }
    for (const pass of [4,0,1,6,2,3]) {
      const mask = x.pass(state,pass,frame.ref)
      if (mask >= 0) gpu.draw(pass,mask & scenery,f,objects)
    }
  }
  await progress('Cutting the gravel road', 90)
  return { draw, effects, mount }
}
