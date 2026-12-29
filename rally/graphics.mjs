import { headlightsGLSL } from './lamps.mjs'

// The prefix of shaders/light/src/lib.slime's Frame. The host has already
// uploaded this pass to uniform binding 0, including the two shadow cameras.
export const frameGLSL = `
layout(std140) uniform Frame {
  vec4 eye, east, up, front, sun, source, across, high, center, focus;
  vec4 lantern, lantern_b, viewport, distant, axis, slope, pixel, motion;
  vec4 wake, trail, contact, origin, tool, plume, spray, plume_b, spray_b, world;
  vec4 body_a, axis_a, body_b, axis_b, body_c, axis_c, body_d, axis_d;
  vec4 climate, bolt;
};
vec4 project(vec3 p) {
  vec3 v = p - eye.xyz;
  float z = dot(v, front.xyz);
  return vec4(dot(v, east.xyz) * east.w, dot(v, up.xyz) * up.w, z - .14, z);
}
vec3 localLight(vec3 p) {
  vec3 v = p - center.xyz;
  return vec3(vec2(dot(v, across.xyz), dot(v, high.xyz)) * across.w,
              -.006 * dot(v, sun.xyz));
}
vec3 ridgeLight(vec3 p) {
  vec3 v = p - vec3(0,87,0);
  return vec3(dot(v, axis.xyz) * axis.w, dot(v, slope.xyz) * slope.w,
              -.00065 * dot(v, distant.xyz));
}
`

// Shared by the gravel, course furniture and vehicles. Match the engine's
// cascade blend, warm ground bounce, valley haze and linear-to-display curve.
export const lightGLSL = `
${headlightsGLSL}
uniform highp sampler2DShadow nearMap, ridgeMap;
float sunlight(vec3 p) {
  vec3 l = localLight(p);
  float fade = smoothstep(.81, .996, max(abs(l.x), abs(l.y)));
  vec3 q = l * .5 + vec3(.5,.5,.49981);
  vec3 a = vec3(.84,.34,0) * high.w;
  vec3 b = vec3(-.34,.84,0) * high.w;
  float light = .25 * (texture(nearMap, q+a) + texture(nearMap, q-a)
                     + texture(nearMap, q+b) + texture(nearMap, q-b));
  vec3 ridge = ridgeLight(p);
  float beyond = smoothstep(.93, 1., max(abs(ridge.x), abs(ridge.y)));
  vec3 uv = ridge * .5 + vec3(.5,.5,.49939);
  float peaks = texture(ridgeMap, uv - vec3(0,0,.02439));
  return mix(light * mix(peaks, 1., beyond), mix(texture(ridgeMap, uv), 1., beyond), fade);
}
vec3 bounce(float y) {
  vec3 sky = mix(vec3(.084,.133,.218), vec3(.226,.303,.401), sun.w);
  return (sky + vec3(.67,.81,1.16) * (.93 * climate.w)) * (.62 + .38 * y)
       + vec3(.056,.041,.023) * sun.w * max(0., .51-y);
}
vec3 mist(vec3 lit, vec3 p) {
  vec3 d = p - eye.xyz;
  float dist = length(d);
  if (dist <= 9.) return lit;
  vec3 dir = d / dist;
  float basin = exp(-.032 * max(0., .75 * p.y + .25 * eye.y));
  float fog = (dist - 9.) * (.00021 + .00109 * basin + .0033 * climate.x
                           + .00056 * smoothstep(16.,74.,eye.y));
  float low = smoothstep(96.,265.,dist) * exp(-.064*abs(p.y-3.1) - .029*max(0.,eye.y));
  vec3 air = mix(vec3(.019,.043,.098), vec3(.083,.196,.316), sun.w);
  float mu = max(0., dot(sun.xyz,dir));
  vec3 veil = air + source.xyz * (.039 * pow(mu,4.) + .246 * pow(mu,22.));
  vec3 sheet = mix(vec3(.139,.186,.231), vec3(.049,.074,.099), smoothstep(.08,.38,dir.y));
  vec3 scattered = mix(veil, sheet * (.12 + .88*sun.w), climate.x) + vec3(.67,.81,1.16) * climate.w * .34;
  return mix(scattered, lit, exp(-fog - low * .21));
}
vec3 develop(vec3 lit) {
  vec3 c = max(lit, vec3(0)) * 1.17;
  return sqrt(clamp(c * (c*2.51 + .03) / (c * (c*2.43 + .59) + .14), 0., 1.));
}
`

export function linkProgram(gl, vertex, fragment) {
  const program = gl.createProgram()
  for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
    const shader = gl.createShader(type)
    gl.shaderSource(shader, source)
    gl.compileShader(shader)
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader))
    gl.attachShader(program, shader)
    gl.deleteShader(shader)
  }
  gl.linkProgram(program)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program))
  const block = gl.getUniformBlockIndex(program, 'Frame')
  if (block !== gl.INVALID_INDEX) gl.uniformBlockBinding(program, block, 0)
  const previous = gl.getParameter(gl.CURRENT_PROGRAM)
  gl.useProgram(program)
  for (const [name, slot] of [['nearMap', 4], ['ridgeMap', 9], ['weatherMap', 1]]) {
    const loc = gl.getUniformLocation(program, name)
    if (loc !== null) gl.uniform1i(loc, slot)
  }
  gl.useProgram(previous)
  return program
}

const header = `#version 300 es
precision highp float;
${frameGLSL}
`
const transform = `
layout(location=0) in vec3 position;
uniform mat4 model;
`
const castVertex = header + transform + `
void main() {
  vec3 p = (model * vec4(position,1)).xyz;
  gl_Position = vec4(center.w > 0. ? ridgeLight(p) : localLight(p), 1.);
}
`
const castFragment = `#version 300 es
precision highp float;
void main() {}
`

const sceneVertex = header + transform + `
layout(location=1) in vec3 normal;
layout(location=2) in vec3 color;
uniform bool body;
out vec3 point, surface, local;
flat out vec3 pigment;
flat out int kind;
void main() {
  point = (model * vec4(position,1)).xyz;
  local = position;
  kind = int(floor(color.r * .5));
  vec3 rgb = color - vec3(float(kind) * 2.,0,0);
  pigment = rgb * rgb;
  // A slight crown on sheet metal and glass keeps reflections moving across
  // broad flat panels. Leave course objects in world space unmodified.
  vec3 n = normal;
  if (body && (kind == 1 || kind == 3)) {
    vec3 radial = position - vec3(0,.7,0);
    vec3 crown = kind == 1 ? vec3(.105,.112,.039) : vec3(.052,.073,.02);
    n += sign(dot(n,radial)) * radial * crown;
  }
  surface = mat3(model) * n;
  gl_Position = project(point);
}
`
const sceneFragment = header + lightGLSL + `
in vec3 point, surface, local;
flat in vec3 pigment;
flat in int kind;
uniform vec4 tint;
uniform vec4 deposit;
uniform float brake;
uniform bool body;
uniform highp sampler2D weatherMap;
out vec4 result;

// Approximate the skyline reflected in glass and lacquer. Parallax on the
// darker, nearer trees moves faster than the blue ridges behind them.
vec3 reflection(vec3 r) {
  vec2 farDir = r.xz + point.xz * .002;
  vec2 nearDir = r.xz + point.xz * .033;
  float hill = .36 + .127*sin(farDir.x*9. - farDir.y*3.) + .064*sin(farDir.y*19.);
  float trees = .5 + .5*sin(nearDir.x*117. + nearDir.y*94.);
  float forest = .265 + .13*sin(nearDir.x*13. + nearDir.y*7.)
                      + .049*sin(nearDir.y*64.) + .084*trees*trees;
  float glare = max(dot(sun.xyz,r),0.);
  vec3 sky = mix(vec3(.39,.61,.80), vec3(.03,.095,.21), smoothstep(.08,1.,r.y));
  sky += source.xyz * (1.-.94*climate.x) * (.17*pow(glare,12.) + .5*pow(glare,75.));
  // One slice of Slimeworld's moving cloud bank, softened by the clearcoat.
  vec2 q = r.xz / (max(.02,r.y) + .033);
  vec2 wind = vec2(.00051,.000134) * eye.w;
  vec2 warp = textureLod(weatherMap,q*.258+wind,1.).xz - .5;
  vec2 uv = q*.076 + wind + vec2(.295,.716) + warp * vec2(.021,.013);
  float mass = textureLod(weatherMap,uv,1.).x*.76
             + textureLod(weatherMap,uv*4.73+vec2(.297,.428),2.).x*.21;
  float cloud = smoothstep(.47,.67,mass) * smoothstep(.1,.34,r.y);
  sky = mix(sky,vec3(.39,.44,.49)+source.xyz*.13,cloud*.65);
  vec3 overcast = vec3(.13,.176,.22) * (.54 + .87*cloud);
  sky = mix(sky,overcast,climate.x) + vec3(.67,.81,1.16)*climate.w;
  vec3 rock = mix(vec3(.055,.108,.16), vec3(.45,.55,.62), smoothstep(.36,.51,r.y));
  vec3 ridge = mix(rock, sky, smoothstep(hill-.015,hill+.015,r.y));
  vec3 land = mix(vec3(.14,.081,.036), vec3(.019,.046,.039), smoothstep(-.4,.01,r.y));
  return mix(land,ridge,smoothstep(forest-.013,forest+.013,r.y)) * (.16+.84*sun.w);
}

// Sub-pixel water highlights stay attached to the moving panels. Spreading
// the centres within each cell keeps the wet finish from reading as a grid.
float droplets(vec2 uv) {
  vec2 grid = uv * vec2(27.,22.);
  vec3 seed = fract(floor(grid).xyx * vec3(.1031,.103,.0973));
  seed += dot(seed,seed.yzx + 33.33);
  vec3 jitter = fract((seed.xxy+seed.yzz)*seed.zyx);
  vec2 delta = fract(grid)-.5 + (jitter.xy-.5)*.51;
  float bead = 1.-smoothstep(.045,.11+.14*jitter.z,length(delta));
  return bead * smoothstep(.16,.83,jitter.z) * (.55-5.*delta.y);
}

// Deposits are anchored to the panel or rotating wheel. As the car travels,
// specks spread out from the tyres and coalesce into broader patches of dirt.
vec3 coated(vec3 lit, vec3 light, vec2 uv, float zone, float wet) {
  float load = deposit.a * zone;
  float lod = max(0.,log2(length(eye.xyz-point)*.26));
  vec4 streak = textureLod(weatherMap,uv * vec2(.93,.135),lod);
  vec4 dirt = textureLod(weatherMap,uv*.24 + .018*streak.xz,lod);
  float layer = .51*dirt.x + .26*dirt.y + .23*streak.z;
  float splatter = smoothstep(.49,.67,layer + load*.165);
  float veil = load * (.15 + .25*streak.x + .47*splatter);
  float flecks = smoothstep(.55,.74,dirt.y+.06*streak.z) * smoothstep(.0,.55,load);
  vec3 soil = deposit.rgb * (.48+.82*dirt.z) * (1.-.49*wet);
  return mix(lit,light*soil,min(.93,veil+.65*flecks));
}

void main() {
  if (tint.a <= 0.) { result = vec4(0); return; }
  if (kind == 1 && !gl_FrontFacing && tint.a == 1.) {
    result = vec4(.048,.076,.087,.73);
    return;
  }
  vec3 view = normalize(eye.xyz - point);
  vec3 n = normalize(surface);
  if (dot(n,view) < 0.) n = -n;
  float facing = max(dot(n,sun.xyz),0.);
  float shade = sunlight(point + n*.016) * (1.-.94*climate.x);
  vec3 beam = source.xyz * shade;
  vec3 diffuse = bounce(n.y) + beam * facing * (1.-.31*smoothstep(.61,.94,sun.y));
  if (body_a.w < 0.) {
    vec3 toward;
    vec3 lamps = headlights(point,toward);
    float incidence = max(0.,dot(n,toward));
    // Pale race panels and reflective sign faces flare towards an approaching car.
    float returnAngle = max(0.,dot(view,toward));
    float reflector = smoothstep(.47,.81,max(pigment.r,pigment.g)) * pow(returnAngle,32.);
    diffuse += lamps * (.12 + incidence*(.76 + .74*reflector));
  }
  vec3 lit = pigment * diffuse;
  float edge = pow(max(0.,1.-dot(view,n)),4.);
  vec3 ray = reflect(-view,n);
  float spec = max(0.,dot(ray,sun.xyz));
  float wet = clamp(climate.y,0.,1.);
  float opacity = tint.a;

  if (kind >= 1 && kind <= 3) {
    vec3 env = reflection(ray) * (.58 + .42*shade);
    vec3 flash = beam * (pow(spec,280.)*(2.7+wet) + pow(spec,36.)*.14);
    if (kind == 1) {
      float top = smoothstep(.98,1.43,local.y);
      lit = lit*.22 + env*(.096+.125*top+.52*edge+.094*wet) + flash;
      lit += bounce(1.) * (.017*top);
      if (tint.a == 1.) opacity = .52 + .31*edge + .06*wet;
      if (local.z > 1.) {
        float wire = abs(fract(local.y*17.)-.5);
        lit += vec3(.027,.013,.006) * (1.-smoothstep(.002,.059,wire));
      }
    } else if (kind == 2) {
      lit = lit*.49 + (.11 + pigment) * (env*(.76+.4*edge) + flash*1.35);
    } else {
      lit += env * (.064 + .36*edge + wet*.15) + flash + pigment * beam * pow(spec,11.) * .16;
      if (body) {
        vec2 uv = local.xy + local.z * vec2(.71,.34);
        float flake = textureLod(weatherMap,uv*.35,1.).y-.5;
        lit *= 1.+.093*flake;
        lit += bounce(1.) * edge * (.19+.2*wet) + pigment*bounce(.4)*.26;
      }
    }
    if (body && wet > .01) {
      float beads = droplets(local.xy + local.z*vec2(.73,.38));
      lit += (bounce(1.) + beam*.37) * (beads*wet*.42);
    }
  } else if (kind == 4) {
    lit += pigment * (2.2 + max(0.,-body_a.w)*1.3);
  } else if (kind == 5) {
    lit += pigment * (.085 + 3.4*brake);
  } else if (kind == 6) {
    lit += beam * (.018*pow(spec,14.)) + bounce(n.y)*(.035*edge);
  }
  if (body && sun.w < .5) {
    // The full moon is fixed in Slimeworld's sky. A blue edge on the
    // shoulders separates the unlit side of a car from the treeline.
    vec3 moon = vec3(.265,.348,-.899);
    float rim = max(0.,dot(n,moon));
    float glint = pow(max(0.,dot(ray,moon)),28.);
    lit += vec3(.102,.161,.247) * (1.-2.*sun.w)
         * (pigment*(.39+.65*rim) + edge*.25 + glint*.39);
  }
  if (body && brake > .01 && local.z > 1.4) {
    vec2 d = vec2(max(0.,abs(abs(local.x)-.54)-.151),local.y-.777);
    float tail = exp(-18.*length(d))*smoothstep(1.91,2.01,local.z);
    float stop = exp(-17.*length(vec2(max(0.,abs(local.x)-.22),local.y-1.49)));
    lit += vec3(.38,.014,.003) * brake * (tail + stop) * (1.+.48*wet);
  }
  if (body && local.y < .91) {
    // Road spray follows the rocker panels and the trailing edges of the arches.
    float arch = length(vec2(abs(local.z)-1.29,local.y-.355));
    float zone = max(1.-smoothstep(.2,.6,local.y),
                     (1.-smoothstep(.4,.6,arch))*smoothstep(.7,.95,abs(local.x)));
    vec2 uv = vec2(abs(local.x)+local.z,local.y-.18*local.z);
    float lod = max(0.,log2(length(eye.xyz-point)*.38));
    vec4 dust = textureLod(weatherMap,uv*vec2(.26,.41),lod);
    vec4 grit = textureLod(weatherMap,uv*1.14,lod+1.);
    float specks = smoothstep(.52,.75,.66*grit.y+.34*dust.x);
    float film = zone * (.08 + .21*dust.x + .46*specks);
    lit = mix(lit,vec3(.25,.136,.065)*diffuse,film) * mix(.65,1.,smoothstep(.1,.52,local.y));
    if (deposit.a > 0. && kind != 4 && kind != 5) {
      float rear = smoothstep(1.79,1.99,local.z);
      float fan = smoothstep(.12,.73,abs(local.x)+.31*local.y);
      float plume = rear * (.31+.69*fan) * (1.-smoothstep(.36,.9,local.y));
      float splash = max(zone,plume) * (1.-.4*smoothstep(1.64,1.97,-local.z));
      if (rear > 0. && abs(local.x)<.24 && abs(local.y-.361)<.091) splash *= .25;
      if (kind == 2) splash *= .42;
      vec2 side = vec2(local.y-.21*local.z,local.z+local.x);
      vec2 tail = vec2(local.x*(1.+.42*local.y),local.y+.35*local.z);
      lit = coated(lit,diffuse,local.z>1.977 ? tail : side,splash,wet);
    }
  } else if (!body && deposit.a > 0.) {
    float radius = length(local.yz);
    float tread = .21 + .36*smoothstep(.15,.31,radius);
    lit = coated(lit,diffuse,local.yz + local.x*vec2(.73,1.37),tread,wet);
  }
  vec3 rgb = develop(mist(lit, point));
  if (tint.a < 1.) rgb = mix(rgb, vec3(1), .36 + .46*edge);
  result = vec4(rgb * tint.rgb, opacity);
}
`

// Column-major basis: steer right around -Y, pitch about X, roll about -Z.
// Each wheel moves along the chassis up axis by its measured suspension travel.
export function setModel(m, pose) {
  const {x=0, y=0, z=0, yaw=0, pitch=0, roll=0, scale=1, wheel} = pose
  const cy = Math.cos(yaw), sy = Math.sin(yaw)
  const cp = Math.cos(pitch), sp = Math.sin(pitch)
  const cr = Math.cos(roll), sr = Math.sin(roll)
  m[0] = (cy*cr + sy*sp*sr)*scale
  m[1] = -cp*sr*scale
  m[2] = (sy*cr - cy*sp*sr)*scale
  m[4] = (cy*sr - sy*sp*cr)*scale
  m[5] = cp*cr*scale
  m[6] = (sy*sr + cy*sp*cr)*scale
  m[8] = -sy*cp*scale
  m[9] = -sp*scale
  m[10] = cy*cp*scale
  m[12] = x
  m[13] = y
  m[14] = z
  m[15] = 1
  if (!wheel) return
  const corner = (wheel[2] > 0 ? 2 : 0) + (wheel[0] > 0 ? 1 : 0)
  const hub = wheel[1] + (pose.wheelTravel?.[corner] ?? 0)
  const steer = wheel[2] < 0 ? pose.steer ?? 0 : 0
  const spin = -((wheel[2] > 0 ? pose.rearWheelSpin : undefined) ?? pose.wheelSpin ?? 0)
  const cs = Math.cos(steer), ss = Math.sin(steer)
  const co = Math.cos(spin), si = Math.sin(spin)
  for (let i=0; i<3; i++) {
    const right = m[i], up = m[i+4], back = m[i+8]
    m[i+12] += right*wheel[0] + up*hub + back*wheel[2]
    const turned = back*cs - right*ss
    m[i] = right*cs + back*ss
    m[i+4] = up*co + turned*si
    m[i+8] = turned*co - up*si
  }
}

export function createGraphics(gl) {
  function pipeline(vertex, fragment) {
    const program = linkProgram(gl, vertex, fragment)
    const location = name => gl.getUniformLocation(program, name)
    return {program, model:location('model'), tint:location('tint'), brake:location('brake'),
      body:location('body'), deposit:location('deposit')}
  }
  const scene = pipeline(sceneVertex, sceneFragment)
  const shadow = pipeline(castVertex, castFragment)
  const model = new Float32Array(16)
  const ghosts = []
  const windows = []
  let active, soil, distanceScale

  function upload({vertices}) {
    // Keep the windows at the end of one VBO. The shadow and replay passes
    // can still draw the whole car with one call.
    let opaque = 0
    for (let i=0; i<vertices.length; i+=27) {
      if (vertices[i+6] < 2 || vertices[i+6] >= 4) opaque += 27
    }
    if (opaque < vertices.length) {
      const sorted = new Float32Array(vertices.length)
      let a = 0, b = opaque
      for (let i=0; i<vertices.length; i+=27) {
        const glass = vertices[i+6] >= 2 && vertices[i+6] < 4
        sorted.set(vertices.subarray(i,i+27), glass ? b : a)
        if (glass) b += 27
        else a += 27
      }
      vertices = sorted
    }
    const vao = gl.createVertexArray()
    const buffer = gl.createBuffer()
    gl.bindVertexArray(vao)
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
    gl.bufferData(gl.ARRAY_BUFFER, vertices, gl.STATIC_DRAW)
    for (let i=0; i<3; i++) {
      gl.enableVertexAttribArray(i)
      gl.vertexAttribPointer(i, 3, gl.FLOAT, false, 36, i*12)
    }
    gl.bindVertexArray(null)
    gl.bindBuffer(gl.ARRAY_BUFFER, null)
    return {vao, buffer, opaque:opaque/9, count:vertices.length/9}
  }

  function dispose({vao, buffer}) {
    gl.deleteVertexArray(vao)
    gl.deleteBuffer(buffer)
  }

  function begin(frame, pass, game) {
    active = pass === 2 ? scene : shadow
    gl.useProgram(active.program)
    if (active === scene) {
      const id = game?.track?.id
      soil = id === 'frost' ? [.61,.65,.66] : id === 'sun' ? [.54,.255,.079] : [.34,.19,.091]
      // Replay snapshots include unwrapped race distance. Seeking or restarting
      // therefore needs no separate render history.
      distanceScale = game?.time > 0 ? 1/(3*game.track.length) : 0
    }
  }

  function render(handle, pose, tint, alpha, first=0, count=handle.count) {
    setModel(model, pose)
    gl.uniformMatrix4fv(active.model, false, model)
    if (active === scene) {
      gl.uniform4f(scene.tint, tint[0], tint[1], tint[2], alpha)
      gl.uniform1f(scene.brake, pose.brake ?? 0)
      gl.uniform1i(scene.body, !pose.cockpit && !pose.wheel && pose.yaw !== undefined)
      const distance = pose.cockpit ? 0 : Math.max(0,pose.race?.progress ?? 0)
      gl.uniform4f(scene.deposit, soil[0], soil[1], soil[2], Math.sqrt(Math.min(1,distance*distanceScale)))
    }
    gl.bindVertexArray(handle.vao)
    gl.drawArrays(gl.TRIANGLES, first, count)
  }

  function draw(handle, pose={}, tint=[1,1,1], alpha=1) {
    if (alpha >= 1 && active === scene && handle.opaque < handle.count) {
      render(handle, pose, tint, 1, 0, handle.opaque)
      windows.push({handle,pose,tint})
    } else if (alpha >= 1) render(handle, pose, tint, 1)
    else if (active === scene && alpha > 0) ghosts.push({handle,pose,tint,alpha})
  }

  function end() {
    if (windows.length) {
      // Tint the view through the far window before reflecting the sky in
      // the near one. The cabin, decals and wipers have already drawn depth.
      gl.enable(gl.BLEND)
      gl.blendFuncSeparate(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA,gl.ZERO,gl.ONE)
      gl.enable(gl.CULL_FACE)
      for (const side of [gl.FRONT,gl.BACK]) {
        gl.cullFace(side)
        for (const {handle,pose,tint} of windows) {
          render(handle, pose, tint, 1, handle.opaque, handle.count-handle.opaque)
        }
      }
      gl.disable(gl.CULL_FACE)
      gl.blendFunc(gl.ONE,gl.ZERO)
      gl.disable(gl.BLEND)
      windows.length = 0
    }
    if (ghosts.length) {
      // Keep just the front layer of a ghost, even where windows, interior,
      // wheels and body overlap. Preserve alpha for the water compositor.
      gl.colorMask(false,false,false,false)
      for (const g of ghosts) render(g.handle,g.pose,g.tint,0)
      gl.colorMask(true,true,true,true)
      gl.depthFunc(gl.EQUAL)
      gl.enable(gl.BLEND)
      gl.blendFuncSeparate(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA,gl.ZERO,gl.ONE)
      for (const g of ghosts) render(g.handle,g.pose,g.tint,g.alpha)
      gl.blendFunc(gl.ONE,gl.ZERO)
      gl.disable(gl.BLEND)
      gl.depthFunc(gl.LEQUAL)
      ghosts.length = 0
    }
    gl.bindVertexArray(null)
    gl.useProgram(null)
  }

  return {upload, dispose, begin, draw, end}
}
