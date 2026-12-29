import { frameGLSL, lightGLSL, linkProgram, setModel } from './graphics.mjs'

const SHADOW = 0, TRACK = 1, PLUME = 2, STONE = 3, SPARK = 4, DROP = 5, HALO = 6
const pigments = {
  lake: [.58, .352, .176],
  sun: [.69, .235, .085],
  frost: [.36, .399, .44],
}
const vertex = `#version 300 es
precision highp float;
${frameGLSL}
${lightGLSL}
uniform vec4 ground; // dry pigment, wetness
layout(location=0) in vec3 point;
layout(location=1) in vec2 corner;
layout(location=2) in vec4 material;
out vec2 uv;
out vec2 swirl;
out vec4 params;
out vec3 tint;
void main(){
  gl_Position = project(point);
  uv = corner;
  params = material;
  float turn = material.z * 6.28 + material.w * (material.z - .5) * 2.;
  swirl = mat2(cos(turn),sin(turn),-sin(turn),cos(turn)) * corner;
  tint = vec3(.07,.045,.03);
  if (material.x == 1.) {
    tint = mix(ground.rgb * .31, vec3(.068,.056,.049), ground.w);
  } else if (material.x == 2. || material.x == 3.) {
    // Suspended grit catches much more light when looking into the sun.
    float mu = max(0., dot(front.xyz, sun.xyz));
    float glow = .48 + .72 * pow(mu, 5.);
    vec3 light = bounce(.8) + source.xyz * (glow * (.18 + .82 * sunlight(point)) * (1.-.94*climate.x));
    light += .46 * min(vec3(.92), headlights(point));
    vec3 soil = material.x == 2.
      ? mix(ground.rgb, vec3(.47,.54,.60), ground.w)
      : mix(ground.rgb * vec3(.31,.25,.20), vec3(.049,.028,.017), ground.w);
    tint = develop(mist(light * soil * (.6 + .8 * material.z), point));
  } else if (material.x == 5.) {
    vec3 gleam = bounce(1.) * (1.3 + material.z) + source.xyz * .36 + headlights(point) * .58;
    tint = develop(mist(gleam,point));
  }
}
`

const fragment = `#version 300 es
precision highp float;
uniform sampler2D grain;
in vec2 uv;
in vec2 swirl;
in vec4 params;
in vec3 tint;
out vec4 color;
void main(){
  float a = params.y;
  vec3 rgb = tint;
  if (params.x < .5) {
    vec2 d = abs(uv);
    float chassis = length(max(d - vec2(.63,1.58), 0.) * vec2(1.37,1.));
    float wheels = length((d - vec2(.82,1.29)) * vec2(4.3,2.7));
    a *= max(.68 * (1. - smoothstep(.0,1.,chassis)), .94 * (1. - smoothstep(.1,1.5,wheels)));
  } else if (params.x < 1.5) {
    // Broken herringbone imprints blend into a continuous rut at distance.
    float across = abs(uv.x);
    float phase = uv.y * 44. + across * 2.6;
    float print = cos(phase) * (1. - smoothstep(.7,3.2,fwidth(phase)));
    float grit = texture(grain, uv * vec2(.033,.18)).r;
    a *= (1. - smoothstep(.52,1.,across)) * (.56 + .75 * grit + .12 * print);
  } else if (params.x < 2.5) {
    vec2 p = swirl * .39 + vec2(params.z,params.z * 7. + params.w * .15);
    // The red channel of Slimeworld's grain atlas is six octaves of noise.
    float coarse = texture(grain, p * .5).r;
    float fine = texture(grain, p * 1.15 - params.w * .105).r;
    float noise = 1.4 * mix(coarse, fine, .26) - .2;
    float r2 = dot(uv,uv);
    float cloud = max(0., 1. - r2) * smoothstep(.16,.76,noise - .21 * r2);
    a *= cloud * 1.65;
    rgb *= .97 + .16 * uv.y + .22 * (noise - .5);
  } else if (params.x < 3.5) {
    a *= 1. - smoothstep(.60,1.,abs(uv.x) * .67 + abs(uv.y));
    rgb *= .86 + .25 * uv.y;
  } else if (params.x < 4.5) {
    a *= max(0.,1. - uv.y*uv.y) * (1. + uv.x) * .5;
    rgb = mix(vec3(1.,.30,.025),vec3(1.,1.,.72),a);
  } else if (params.x < 5.5) {
    a *= 1. - smoothstep(.16,1.,dot(uv,uv));
    rgb += .28 * smoothstep(.2,.8,uv.x);
  } else {
    // Premultiplied light with zero coverage adds to the lens beneath it.
    float r2 = dot(uv,uv);
    float bloom = .53 * exp(-68.*r2) + .29 * exp(-13.*r2) + .14 * exp(-4.6*r2);
    float streak = .18 * exp(-4.*uv.x*uv.x - 315.*uv.y*uv.y);
    vec3 lamp = params.z > 1.5 ? vec3(1.,.049,.011) :
                params.z > .5 ? vec3(1.,.58,.11) : vec3(1.,.88,.65);
    color = vec4(lamp * (bloom + streak) * a, 0.);
    return;
  }
  a = clamp(a,0.,1.);
  color = vec4(rgb*a, a);
}
`

const unit = x => Math.max(0, Math.min(1, x))
const random = Math.random
const MAX_QUADS = 8192
const LIFETIME = 13
const STRIDE = 9

export function createEffects(gl, terrainHeight) {
  const program = linkProgram(gl, vertex, fragment)
  const ground = gl.getUniformLocation(program, 'ground')
  const previous = gl.getParameter(gl.CURRENT_PROGRAM)
  gl.useProgram(program)
  gl.uniform1i(gl.getUniformLocation(program, 'grain'), 1)
  gl.useProgram(previous)
  const vao = gl.createVertexArray()
  const buffer = gl.createBuffer()
  const data = new Float32Array(MAX_QUADS * 4 * STRIDE)
  const model = new Float32Array(16)
  const indices = new Uint16Array(MAX_QUADS * 6)
  for (let i = 0; i < MAX_QUADS; i++) {
    const k = i*4
    indices.set([k,k+1,k+2,k+2,k+1,k+3], i*6)
  }
  const prevVAO = gl.getParameter(gl.VERTEX_ARRAY_BINDING)
  const prevBuffer = gl.getParameter(gl.ARRAY_BUFFER_BINDING)
  gl.bindVertexArray(vao)
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer())
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW)
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
  gl.bufferData(gl.ARRAY_BUFFER, data.byteLength, gl.DYNAMIC_DRAW)
  for (const [i,n,start] of [[0,3,0],[1,2,3],[2,4,5]]) {
    gl.enableVertexAttribArray(i)
    gl.vertexAttribPointer(i,n,gl.FLOAT,false,STRIDE*4,start*4)
  }
  gl.bindVertexArray(prevVAO)
  gl.bindBuffer(gl.ARRAY_BUFFER, prevBuffer)

  let marks = [], particles = [], wheels = new Map()
  let cars = [], track, height, wet = 0, time = 0, count = 0
  // The replay reuses the GPU buffers, but never changes the paused tyre marks.
  function suspend() {
    const saved = {marks,particles,wheels,cars,time}
    marks = []
    particles = []
    wheels = new Map()
    reset()
    return () => { ({marks,particles,wheels,cars,time} = saved) }
  }
  function reset() {
    time = marks.length = particles.length = 0
    cars = []
    wheels.clear()
  }

  function spray(car,x,y,z,c,s,side,force,speed,born) {
    // The snowline in road.mjs reaches farther in on high, northern bends.
    const snow = track.id === 'frost' && track.nearest(x,z).distance >
      track.halfWidth + .5 - unit((y-13)/22) - .35*unit((-z-35)/75)
    const kick = .55 + 1.3 * speed + 1.7 * force
    const back = (1 + wet + random() * 2.6) * kick * (car.forwardSpeed < 0 ? -1 : 1)
    const out = side * (.92 + random() * 1.6) * kick + (car.vx*c + car.vz*s) * .21
    const vx = out*c - back*s, vz = out*s + back*c
    particles.push({
      type:PLUME, x,y,z,vx,vy:(.72 + random() * .82) * kick,vz,
      born, life:(1.13 + random() * .69) * (1-.55*wet), tone:random() + (snow ? 1 : 0),
      size:(.34 + random() * .26) * (1-.28*wet),
      alpha:(.23 + .31 * speed + .32 * force) * (car.ai ? 1 : .95) * (1-.15*wet)
    })
    if (random() < .28 + .48 * force + .18 * speed + .22 * wet) {
      particles.push({
        type:STONE, x,y:y+.07,z,vx:vx*1.6,vy:(1 + random()*1.8)*kick,vz:vz*1.6,
        born, life:.3 + random()*.37, tone:random(), size:.012 + random()*.026 + .008*wet, alpha:.96
      })
    }
    // The finer spray fans out above the heavier clods. On a dry snowbank
    // larger, slower flakes briefly catch the light instead.
    const drops = snow ? 3 : Math.round(wet * (1 + speed*2 + force*2))
    for (let i=0; i<drops; i++) {
      const spread = (random()-.5) * kick * 2.5
      const launch = snow ? .68 : 1
      particles.push({
        type:DROP, x,y:y+.12,z,vx:(vx+spread*c)*launch,vy:(.7 + random()*1.9)*kick,vz:(vz+spread*s)*launch,
        born, life:.21 + random()*.28, tone:random(), size:snow ? .027 : .009+random()*.01, alpha:.86
      })
    }
  }

  function updateCar(car,dt) {
    const c = Math.cos(car.yaw), s = Math.sin(car.yaw)
    const x = car.x - s*1.29, z = car.z + c*1.29
    const last = wheels.get(car)
    if (!dt) return
    if (car.spark) {
      const {x,z,closing} = car.spark
      car.spark = null
      const side = Math.sign((x-car.x)*c + (z-car.z)*s)
      for (let i = 0; i < Math.min(20,closing); i++) {
        const out = side*2 + (random()-.5)*8
        const back = 1 + random()*8
        particles.push({
          type:SPARK, x,y:car.y+.45,z,
          vx:c*out-s*back,vy:1 + random()*4,vz:s*out+c*back,
          born:time, life:.15 + random()*.34, tone:random(), size:.021, alpha:1
        })
      }
    }
    if (!car.grounded) {
      wheels.delete(car)
      return
    }
    const distance = last ? Math.hypot(last.x-x,last.z-z) : 0
    if (last && distance < .55) return
    const force = unit(car.slip + car.brake*.43 + car.offroad*.5 + car.throttle*unit(1-car.speed/10)*.6)
    const speed = unit(car.speed/30)
    const steps = last && distance < 1.5 + car.speed*dt*1.5 ? Math.ceil(distance/.95) : 0
    for (let j = steps ? 1 : 0; j <= steps; j++) {
      const t = steps ? j/steps : 1
      const xx = steps ? last.x + (x-last.x)*t : x
      const zz = steps ? last.z + (z-last.z)*t : z
      const cos = steps ? last.c + (c-last.c)*t : c
      const sin = steps ? last.s + (s-last.s)*t : s
      const old = wheels.get(car)
      const next = { x:xx,z:zz,c:cos,s:sin, path:steps ? old.path+distance/steps : 0,
        alpha:.20 + force*.35, born:time, edges:[] }
      for (const side of [-1,1]) {
        const wx = xx + cos*side*.82, wz = zz + sin*side*.82
        const y = height(wx,wz)
        const width = .162 + force*.045
        for (const sign of [-1,1]) {
          const px = wx+cos*width*sign, pz = wz+sin*width*sign
          next.edges.push(px,height(px,pz)+.018,pz)
        }
        if (steps && car.speed > 2) spray(car,wx,y,wz,cos,sin,side,force,speed,time-(1-t)*dt)
      }
      if (steps) marks.push({from:old,to:next})
      wheels.set(car,next)
    }
  }

  function update(active,course,dt) {
    cars = active
    track = course
    wet = unit(course.wet ?? 0)
    height = terrainHeight ?? course.height
    time += dt
    let expired = 0
    while (expired < marks.length && marks[expired].to.born + LIFETIME < time) expired++
    if (expired) marks.splice(0,expired)
    let alive = 0
    for (const p of particles) if (p.born+p.life > time) particles[alive++] = p
    particles.length = alive
    for (const car of cars) updateCar(car,dt)
  }

  function put(x,y,z,u,v,kind,alpha,tone=0,age=0) {
    data[count++] = x
    data[count++] = y
    data[count++] = z
    data[count++] = u
    data[count++] = v
    data[count++] = kind
    data[count++] = alpha
    data[count++] = tone
    data[count++] = age
  }

  // Follow the same metre grid and triangle diagonal as the ground, including
  // on the uneven shoulder where a flat projected blob would hang in the air.
  function shadow(car) {
    const c = Math.cos(car.yaw), s = Math.sin(car.yaw)
    const alpha = unit(1 - (car.y - (car.groundY ?? car.y))*.93)
    const x0 = Math.floor(car.x) - 3, z0 = Math.floor(car.z) - 3
    for (let z = z0; z < z0+7; z++) for (let x = x0; x < x0+7; x++) {
      const u = (x+.5-car.x)*c + (z+.5-car.z)*s
      const v = (z+.5-car.z)*c - (x+.5-car.x)*s
      if (Math.abs(u) > 2.1 || Math.abs(v) > 3.3) continue
      for (let i = 0; i < 4; i++) {
        const px = x+(i&1), pz = z+(i>>1)
        put(px,height(px,pz)+.006,pz,(px-car.x)*c+(pz-car.z)*s,
          (pz-car.z)*c-(px-car.x)*s,SHADOW,alpha)
      }
    }
  }

  function trail(mark,index,u,fade) {
    const e = mark.edges
    put(e[index],e[index+1],e[index+2],u,mark.path,TRACK,mark.alpha*fade)
  }

  // Match the glass faces in car.mjs. Test at the depth of the lamp, biased
  // slightly toward the camera so the bezel doesn't cut the halo in half.
  function lamp(f,x,y,z,width,height,tone,power) {
    const m = model
    const px = m[12]+x*m[0]+y*m[4]+z*m[8]
    const py = m[13]+x*m[1]+y*m[5]+z*m[9]
    const pz = m[14]+x*m[2]+y*m[6]+z*m[10]
    const dx = f[0]-px, dy = f[1]-py, dz = f[2]-pz
    const depth = -(dx*f[12]+dy*f[13]+dz*f[14])
    if (depth < .75 || depth > 120 || count === data.length) return
    const facing = Math.sign(z)*(dx*m[8]+dy*m[9]+dz*m[10])/Math.hypot(dx,dy,dz)
    if (facing < .06) return
    const alpha = power * unit((facing-.06)*2.8) * (.44+.56*facing*facing) * unit((120-depth)/45)
    const radius = 1 + .009*depth
    for (let i=0; i<4; i++) {
      const u = (i&1)*2-1, v = (i>>1)*2-1
      const a = u*width*radius, b = v*height*radius
      put(px + a*f[4] + b*f[8] - .14*f[12],
          py + a*f[5] + b*f[9] - .14*f[13],
          pz + a*f[6] + b*f[10] - .14*f[14],u,v,HALO,alpha,tone)
    }
  }

  function lamps(f,car,strength) {
    setModel(model,car)
    const brake = car.brake ?? 0
    for (const side of [-1,1]) {
      lamp(f,side*.581,.693,-2.028,.77,.58,0,strength*.88)
      lamp(f,side*.112,.692,-2.13,.69,.56,0,strength*.64)
      lamp(f,side*.333,.662,-2.13,.62,.47,1,strength*.62)
      lamp(f,side*.54,.777,2.037,.61,.41,2,strength*(.38+.66*brake))
    }
    if (brake > .01) lamp(f,0,1.492,1.722,.68,.22,2,strength*.64*brake)
  }

  function sprite(f,p) {
    const age = time-p.born, t = age/p.life
    const plume = p.type === PLUME
    const flight = plume ? (1-Math.exp(-3.45*age))*.29 : age
    const x = p.x + p.vx*flight + (plume ? age*.77 : 0), z = p.z + p.vz*flight
    const y = p.y + p.vy*flight + (plume ? .26+age*.56-wet*age*age*2.1 : -7.5*age*age)
    const depth = (x-f[0])*f[12] + (y-f[1])*f[13] + (z-f[2])*f[14]
    if (depth < .5 || depth > 125) return
    let alpha = p.alpha * unit((125-depth)/38)
    let w = p.size, h = w, dx = 1, dy = 0
    if (plume) {
      // Rapid expansion behind the tyre, then a soft low plume that lifts
      // clear of its own ground plane instead of slicing through it.
      w += age*(1.8 + p.tone) + .28*(1-Math.exp(-9*age))
      h = Math.min(w*.82, y-p.y+.015)
      if (h <= 0) return
      alpha *= (1-t)**1.75 * unit((depth-1.6)/2.3) * unit(age*32+.35)
      alpha *= 1 - .78*unit(age*4)*unit((10-depth)/6)
    } else {
      const vy = p.vy-15*age
      const sx = f[4]*p.vx + f[5]*vy + f[6]*p.vz
      const sy = f[8]*p.vx + f[9]*vy + f[10]*p.vz
      const length = Math.hypot(sx,sy) || 1
      dx = sx/length
      dy = sy/length
      w += length * (p.type === SPARK ? .017 : p.type === DROP ? .006 : .0027)
      alpha *= unit((1-t)*3)
    }
    if (alpha < .008) return
    for (let i = 0; i < 4; i++) {
      const u = (i&1)*2-1, v = (i>>1)*2-1
      const a = u*w*dx - v*h*dy, b = u*w*dy + v*h*dx
      put(x+a*f[4]+b*f[8],y+a*f[5]+b*f[9],z+a*f[6]+b*f[10],u,v,p.type,alpha,p.tone,t)
    }
  }

  function draw(f,pass) {
    if (pass !== 2 || !height) return
    count = 0
    for (const car of cars) shadow(car)
    const markLimit = data.length - particles.length*4*STRIDE
    for (let i = marks.length-1; i >= 0 && count+8*STRIDE <= markLimit; i--) {
      const {from,to} = marks[i]
      const dx = to.x-f[0], dz = to.z-f[2]
      const d2 = dx*dx + dz*dz
      if (d2 > 8100 || dx*f[12]+dz*f[14] < -4) continue
      const fade = unit((LIFETIME-time+to.born)/6) * unit((8100-d2)/4800)
      for (let k = 0; k < 12; k += 6) {
        trail(from,k,-1,fade)
        trail(from,k+3,1,fade)
        trail(to,k,-1,fade)
        trail(to,k+3,1,fade)
      }
    }
    for (const p of particles) {
      if (count === data.length) break
      sprite(f,p)
    }
    // writeLamps stores each car's negated light intensity in Frame.body_*.w.
    for (let i=0; i<cars.length; i++) {
      const power = -f[115+i*8]
      if (power > 0) lamps(f,cars[i],Math.sqrt(power))
    }
    if (!count) return
    const oldProgram = gl.getParameter(gl.CURRENT_PROGRAM)
    const oldVAO = gl.getParameter(gl.VERTEX_ARRAY_BINDING)
    const oldBuffer = gl.getParameter(gl.ARRAY_BUFFER_BINDING)
    gl.useProgram(program)
    gl.uniform4f(ground, ...(pigments[track.id] ?? pigments.lake), wet)
    gl.bindVertexArray(vao)
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
    gl.bufferSubData(gl.ARRAY_BUFFER,0,data,0,count)
    // Pass 2 retains the surface alpha channel for the water composite.
    gl.depthMask(false)
    gl.colorMask(true,true,true,false)
    gl.enable(gl.BLEND)
    gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_ALPHA)
    gl.drawElements(gl.TRIANGLES,count / (4*STRIDE)*6,gl.UNSIGNED_SHORT,0)
    gl.disable(gl.BLEND)
    gl.blendFunc(gl.ONE,gl.ZERO)
    gl.colorMask(true,true,true,true)
    gl.depthMask(true)
    gl.bindBuffer(gl.ARRAY_BUFFER,oldBuffer)
    gl.bindVertexArray(oldVAO)
    gl.useProgram(oldProgram)
  }
  return {update, draw, reset, suspend}
}
