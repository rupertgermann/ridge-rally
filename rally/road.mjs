import { frameGLSL, lightGLSL, linkProgram } from './graphics.mjs'
import { gripRatio } from './physics.mjs'

// Sample the cornering limit every two metres. Work backwards from each
// bend with v² = u² + 2ad, twice around to carry warnings across the line.
export function brakingGuide(track) {
  const count = Math.round(track.length/6), spacing = track.length/count
  const step = spacing/3, grip = gripRatio(track.wet)
  const limits = new Float32Array(count+11)
  let speed2 = Infinity
  for (let i=count*6-1; i>=0; i--) {
    const {curvature,pitch} = track.at(i*step)
    const braking = 7.6*grip + 9.81*Math.sin(pitch)
    speed2 = Math.min(8.6*grip/Math.max(.001,Math.abs(curvature)), speed2+2*braking*step)
    if (i%3===0 && i<count*3) limits[i/3] = Math.sqrt(speed2)
  }
  limits.copyWithin(count,0,11)
  return {limits,spacing,wet:track.wet}
}

// A worn line that cuts toward each apex and swings out on approach and exit.
function racingLine(track) {
  const count = Math.ceil(track.length)
  const turn = s => {
    const angle = track.at(s+8).yaw - track.at(s-8).yaw
    return Math.sin(angle)
  }
  const lane = new Float32Array(count+1)
  for (let i=0; i<count; i++) {
    const t = i/count, s = t*track.length
    const bend = 3.9*turn(s) - 1.7*turn(s-21) - 1.7*turn(s+21)
    lane[i] = 2.9*Math.tanh(bend/2.9) + .42*Math.sin(2*Math.PI*t*11) + .21*Math.sin(2*Math.PI*t*19)
  }
  lane[count] = lane[0]
  return s => {
    const t = s / track.length * count, i = Math.floor(t)
    return lane[i] + (lane[i+1] - lane[i])*(t-i)
  }
}

// Reuse terrain's exact metre grid and diagonal (src/mesh.slime). A ribbon
// between centreline samples would cut through the ground over a crest.
function roadMesh(track) {
  const lane = racingLine(track)
  const stride = 385, pad = Math.ceil(track.halfWidth+5)
  const cells = new Int32Array(stride*stride).fill(-1)
  const vertices = [], indices = []
  for (let s=0; s<track.length; s+=3) {
    const {x,z} = track.at(s)
    for (let j=Math.round(z)-pad; j<=Math.round(z)+pad; j++) {
      const row = (j+192)*stride + Math.round(x)+192
      cells.fill(-2, row-pad, row+pad+1)
    }
  }
  for (let k=0; k<cells.length; k++) {
    if (cells[k]!==-2) continue
    const x = k%stride - 192, z = Math.floor(k/stride) - 192
    const {s,distance,offset} = track.nearest(x,z)
    if (distance > track.halfWidth+3.4) continue
    cells[k] = vertices.length/9
    vertices.push(x,track.height(x,z),z, 0,1,0, offset,s,lane(s))
  }
  function triangle(a,b,c) {
    if (Math.min(a,b,c)<0) return
    const sa = vertices[a*9+7], sb = vertices[b*9+7], sc = vertices[c*9+7]
    if (Math.max(sa,sb,sc) - Math.min(sa,sb,sc) <= track.length/2) {
      indices.push(a,b,c)
      return
    }
    // Duplicate only vertices straddling the UV seam at the timing line.
    for (const i of [a,b,c]) {
      if (vertices[i*9+7] > track.length/2) indices.push(i)
      else {
        indices.push(vertices.length/9)
        vertices.push(...vertices.slice(i*9,i*9+9))
        vertices[vertices.length-2] += track.length
      }
    }
  }
  const y = (k,i) => vertices[(cells[k]<0 ? i : cells[k])*9+1]
  for (let k=0; k<cells.length; k++) {
    const i = cells[k]
    if (i<0) continue
    vertices[i*9+3] = .5*(y(k-1,i)-y(k+1,i))
    vertices[i*9+5] = .5*(y(k-stride,i)-y(k+stride,i))
  }
  for (let k=0; k<cells.length; k++) {
    if (cells[k]<0) continue
    triangle(cells[k],cells[k+stride],cells[k+1])
    triangle(cells[k+1],cells[k+stride],cells[k+stride+1])
  }
  return {vertices:new Float32Array(vertices),indices:new Uint32Array(indices)}
}

const roadVertex = `#version 300 es
precision highp float;
${frameGLSL}
layout(location=0) in vec3 position;
layout(location=1) in vec3 normal;
layout(location=2) in vec3 road;
out vec3 p, slopeNormal, path;
void main() {
  p = position;
  slopeNormal = normalize(normal);
  path = road;
  gl_Position = project(p);
}
`

const roadFragment = `#version 300 es
precision highp float;
${frameGLSL}
#define ROAD_HEADLIGHT_SHADOWS
${lightGLSL}
uniform highp sampler2D grain, relief;
uniform float halfWidth, lap;
uniform int region;
uniform vec4 guide;
uniform float limits[12];
in vec3 p, slopeNormal, path;
out vec4 color;

vec3 reliefNormal(vec3 n, float h) {
  vec3 u = dFdx(p), v = dFdy(p);
  vec3 a = cross(v,n), b = cross(n,u);
  float area = dot(u,a);
  vec3 grad = (a*dFdx(h) + b*dFdy(h)) * (sign(area)/max(1e-8,abs(area)));
  return normalize(n - grad / max(1., length(grad)*1.5));
}

// Follow the lake and meadow shader's drop scale and lifetime. Perturb the
// water normal so rings are visible only where they catch reflected light.
vec2 rainRings(vec2 q) {
  vec4 seed = textureLod(grain,(floor(q)+.5)/1024.,0.);
  float age = fract(eye.w*1.68 + seed.w);
  vec2 d = fract(q) - .3535 - .293*fract(seed.yz*vec2(6.91,9.34));
  float radius = length(d);
  float wave = radius - age*.417;
  float fade = (1.-smoothstep(.12,.97,age)) * exp(-abs(wave)*22.7);
  return d * (sin(wave*97.)*fade / max(.02,radius));
}

// A three-row chequer and four open-backed grid boxes. Paint wears off
// first where the gravel shows through and where tyres cross the line.
vec3 markings(vec3 dirt, float x, float s, float wear, out float reflector) {
  vec2 aa = clamp(fwidth(vec2(x,s))*.55, vec2(.003), vec2(.5));
  vec2 tile = vec2(x,s+.645)/.43;
  vec2 edge = abs(fract(tile)-.5);
  vec2 soft = smoothstep(vec2(0.),aa, (.5-edge)*.43);
  float check = mod(floor(tile.x)+floor(tile.y),2.);
  float value = mix(.5, check, soft.x*soft.y);
  float band = abs(s);
  float square = 1.-smoothstep(.645-aa.y,.645+aa.y,band);
  float stripe = 1.-smoothstep(.04-aa.y,.04+aa.y,abs(band-.755));
  float dx = abs(abs(x)-2.35);
  float dz = s + (x < 0. ? 7. : 9.) + (s < (x < 0. ? -11. : -13.) ? 8. : 0.);
  float bar = (1.-smoothstep(.065-aa.y,.065+aa.y,abs(dz-2.28))) *
              (1.-smoothstep(1.38-aa.x,1.38+aa.x,dx));
  float side = (1.-smoothstep(.06-aa.x,.06+aa.x,abs(dx-1.32))) *
               (1.-smoothstep(.62-aa.y,.62+aa.y,abs(dz-1.72)));
  float mask = max(max(bar,side),max(stripe,square));
  float white = mix(1.,value,square);
  vec3 paint = mix(vec3(.016,.014,.013),vec3(.86,.81,.68),white);
  reflector = mask*wear*white;
  return mix(dirt,paint,mask*wear);
}

void main() {
  float x = path.x, s = path.y;
  vec2 uv = p.xz + p.y*vec2(.20,.36);
  vec4 broad = texture(grain,uv*.011);
  vec4 soil = texture(grain,uv*.078 + .018*broad.xy);
  vec4 grit = texture(grain,uv*.34 + .009*soil.xz);
  float border = abs(x) - halfWidth + 1.27*(broad.x-.5) + .93*(soil.x-.5)
               + .62*(grit.x-.5) + .58*(grit.y-.5);
  float alpha = 1.-smoothstep(-.13,.68,border);
  float shoulder = smoothstep(-1.75,.22,border);

  // The elongated grain follows the racing line. Use a whole number of
  // periods per lap so wheel ruts meet up under the start arch.
  float u = x-path.z;
  vec4 tracks = texture(grain,vec2(.32*u, s*round(.009*lap)/lap));
  vec4 streak = texture(grain,vec2(1.19*u+.08*tracks.x, s*round(.047*lap)/lap));
  float grooves = tracks.x*.60 + tracks.z*.22 + streak.x*.18;
  float drift = (soil.x-.5)*.24 + (grit.x-.5)*.061;
  float wheel = abs(abs(u+drift)-.82);
  float rut = 1.-smoothstep(.06,.48,wheel+.18*(grooves-.5));
  float lip = 1.-smoothstep(.01,.17,abs(wheel-.33));
  float outer = abs(abs(abs(x+.39*path.z-drift)-2.38)-.83);
  float passing = (1.-smoothstep(.09,.48,outer))*smoothstep(.28,.65,broad.z);
  float worn = max(rut, .75*passing);
  float hard = 1.-smoothstep(1.25,5.3,abs(x-.44*path.z) + 1.9*(grooves-.5));
  float tread = abs(fract((s+wheel*.43)*round(lap*8.)/lap)-.5);
  float stamp = (1.-smoothstep(.10,.22,tread))*(1.-smoothstep(.015,.071,fwidth(s)))
              * (1.-smoothstep(.09,.14,wheel)) * smoothstep(.34,.62,soil.z);

  // The engine relief map stores distance from a fracture and mineral
  // colour in B/A. Bury individual cells to leave loose angular chips.
  vec4 chip = texture(relief,uv*.41 + .013*soil.xz + .002*grit.xy);
  vec4 sand = texture(relief,uv*1.27 + .018*grit.xz);
  float loose = clamp(.42 + .58*shoulder + .86*(soil.z-.5) - .41*worn,0.,1.);
  float footprint = max(length(dFdx(p)),length(dFdy(p)));
  float peak = chip.z + .13*(grit.y-.5) + .12*(chip.w-.5) - .57 + .27*loose;
  float pebble = smoothstep(0.,.13,peak) * (1.-smoothstep(.028,.12,footprint));
  float flake = smoothstep(.29,.50,sand.z) * (1.-smoothstep(.013,.05,footprint));
  float stone = max(.56*flake,pebble);
  float h = .016*soil.x + .005*grit.x + .0013*grit.y
          + .010*pebble + .003*flake + .004*streak.x
          + .013*lip - .026*worn - .003*stamp;

  float packing = clamp(.23+.56*hard+.81*(broad.x-.5)+.9*(soil.x-.5),0.,1.);
  vec3 clay = mix(vec3(.132,.071,.036),vec3(.30,.192,.109),packing);
  vec3 rock = mix(vec3(.059,.046,.039),vec3(.29,.23,.174),chip.w);
  float snow = 0.;
  if (region==1) {
    clay = mix(vec3(.055,.058,.063),vec3(.235,.242,.245),packing);
    rock = mix(vec3(.032,.036,.048),vec3(.39,.425,.45),chip.w);
    float alpine = smoothstep(13.,35.,p.y) + .35*smoothstep(35.,110.,-p.z);
    float driftLine = border + .99*alpine + 2.8*(broad.z-.5)
                    + 1.65*(soil.x-.5) + .37*(grit.x-.5) - .52;
    snow = smoothstep(-.19,.18,driftLine) * smoothstep(-1.9,-1.2,border);
    h = mix(h,.024 + .012*soil.x + .002*grit.y,snow);
  } else if (region==2) {
    clay = mix(vec3(.193,.047,.018),vec3(.47,.195,.065),packing);
    rock = mix(vec3(.093,.045,.029),vec3(.52,.315,.16),chip.w);
  }
  vec3 n = normalize(slopeNormal);
  vec3 norm = reliefNormal(n,h);
  clay *= 1. + .44*(grooves-.5) + .34*(streak.x-.5) + .38*(soil.z-.5);
  clay *= 1. - (.25+.28*tracks.z)*worn + .096*lip - .15*stamp;
  vec3 dirt = mix(clay,rock,stone*(.32+.54*loose));
  dirt *= 1. + .68*(grit.y-.5) + .44*(soil.y-.5) + .25*(sand.w-.5);
  dirt *= 1. - .24*loose*(1.-smoothstep(.0,.11,abs(peak)))*(1.-smoothstep(.025,.10,footprint));
  dirt = mix(dirt,vec3(.67,.756,.865)*(.77+.42*grit.x),snow);
  float wear = clamp(1.04-.19*worn-.48*stone+.77*(grit.y-.5),.05,.98);
  float reflector;
  dirt = markings(dirt,x,s-step(.5*lap,s)*lap,wear,reflector);

  float sh = sunlight(p + n*.059)*(1.-.94*climate.x);
  float diffuse = max(0.,dot(norm,sun.xyz)) * (1.-.31*smoothstep(.61,.94,sun.y));
  vec3 light = bounce(norm.y)*mix(.79,1.,min(1.,sh+.68*climate.x)) + source.xyz*(diffuse*sh);
  vec3 view = normalize(eye.xyz-p);
  vec3 halfway = normalize(view+sun.xyz);
  float sheen = pow(max(0.,dot(halfway,norm)),22.);
  vec3 lit = dirt*light + source.xyz*(sh*sheen*(.008+.026*worn));
  vec3 lamp = vec3(0.), toLamp = vec3(0,1,0);
  if (body_a.w<0.) {
    lamp = headlights(p,toLamp);
    // At low angles each stone casts a tiny shadow across the hardpack.
    // Glass beads in the remaining paint return light toward the driver.
    float grainLight = clamp(1.+1.9*dot(norm-n,toLamp),.36,1.72);
    float beads = smoothstep(.71,.99,dot(view,toLamp))*reflector;
    float shine = pow(max(0.,dot(reflect(-view,norm),toLamp)),17.);
    lit += lamp*(dirt*grainLight + .43*beads + shine*(.018+.046*worn+.027*stone));
  }
  if (climate.y>.001) {
    // On steep grades only a thin wet film survives. The last places to
    // drain on level stretches are compressed ruts and gaps between chips.
    float hollow = .57*soil.x + .26*broad.x + .17*grit.x - .118*worn + .05*stone + .035*lip;
    float level = smoothstep(.989,.999,n.y);
    float pool = smoothstep(.52,.90,climate.y)*level*(1.-smoothstep(.32,.435,hollow));
    float wet = climate.y*(1.-.87*snow)*clamp(1.26-.69*hollow,.45,1.);
    vec3 film = mix(norm,mix(n,vec3(0,1,0),pool),.18+.79*pool);
    if (pool>.01 && footprint<.065) {
      vec2 ripples = rainRings(p.xz*4.237);
      film.xz += ripples*(.37*pool*climate.x*(1.-smoothstep(.013,.065,footprint)));
    }
    film = normalize(film);
    vec3 ray = reflect(-view,film);
    float edge = pow(1.-clamp(dot(view,film),0.,1.),4.);
    vec3 sky = mix(vec3(.22,.35,.52),vec3(.149,.191,.216),climate.x)*(.12+.88*sun.w);
    sky += vec3(.67,.81,1.16)*climate.w;
    float gloss = (.05+.23*edge+pool*(.23+.46*edge))*smoothstep(-.13,.37,ray.y);
    float glint = pow(max(0.,dot(halfway,film)),mix(59.,187.,pool));
    lit *= 1.-wet*(.38+.10*worn);
    lit += wet*(sky*gloss + source.xyz*(sh*glint*(.16+.42*pool)));
    if (body_a.w<0.) {
      float streak = pow(max(0.,dot(ray,toLamp)),mix(12.,38.,pool));
      lit += wet*lamp*streak*(.16+.61*pool);
    }
  }
  color = vec4(develop(mist(lit,p)),alpha);
  if (guide.w>0.) {
    // Keep each chevron fixed on the gravel as the visible window advances.
    float along = mod(s-guide.x,lap);
    float ahead = along - guide.y;
    float index = round(along/guide.w);
    float stroke = abs(along-index*guide.w + abs(u)*.91 - .31);
    float aa = max(.01,.5*(fwidth(s)+fwidth(u)));
    if (ahead>3. && ahead<61. && abs(u)<1.5) {
      float ratio = guide.z/limits[clamp(int(index),0,11)];
      vec3 ink = mix(vec3(.43,.97,.79),vec3(1.,.75,.24),smoothstep(.82,.96,ratio));
      ink = mix(ink,vec3(1.,.26,.14),smoothstep(.97,1.08,ratio));
      float fade = smoothstep(3.,7.,ahead)*(1.-smoothstep(42.,61.,ahead));
      float edge = max(stroke-.19,abs(u)-.8);
      float line = 1.-smoothstep(-aa,aa,edge);
      float border = 1.-smoothstep(.08-aa,.08+aa,edge);
      float tone = .85+.15*smoothstep(.04,.50,color.g);
      color.rgb *= 1.-.48*fade*border;
      color.rgb = mix(color.rgb,ink*tone,.90*fade*line);
    }
  }
}
`

export function createRoad(gl,track) {
  const program = linkProgram(gl,roadVertex,roadFragment)
  const guide = gl.getUniformLocation(program,'guide')
  const limits = gl.getUniformLocation(program,'limits[0]')
  let profile, showing = false
  const {vertices,indices} = roadMesh(track)
  const count = indices.length
  const vao = gl.createVertexArray()
  const buffer = gl.createBuffer(), elements = gl.createBuffer()
  const previous = gl.getParameter(gl.CURRENT_PROGRAM)
  const previousVAO = gl.getParameter(gl.VERTEX_ARRAY_BINDING)
  const previousBuffer = gl.getParameter(gl.ARRAY_BUFFER_BINDING)
  gl.useProgram(program)
  gl.uniform1i(gl.getUniformLocation(program,'grain'),1)
  gl.uniform1i(gl.getUniformLocation(program,'relief'),10)
  gl.uniform1f(gl.getUniformLocation(program,'halfWidth'),track.halfWidth)
  gl.uniform1f(gl.getUniformLocation(program,'lap'),track.length)
  gl.uniform1i(gl.getUniformLocation(program,'region'),track.id==='frost' ? 1 : track.id==='sun' ? 2 : 0)
  gl.bindVertexArray(vao)
  gl.bindBuffer(gl.ARRAY_BUFFER,buffer)
  gl.bufferData(gl.ARRAY_BUFFER,vertices,gl.STATIC_DRAW)
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,elements)
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,indices,gl.STATIC_DRAW)
  for (let i=0; i<3; i++) {
    gl.enableVertexAttribArray(i)
    gl.vertexAttribPointer(i,3,gl.FLOAT,false,36,i*12)
  }
  gl.bindVertexArray(previousVAO)
  gl.bindBuffer(gl.ARRAY_BUFFER,previousBuffer)
  gl.useProgram(previous)
  return {
    dispose() {
      gl.deleteVertexArray(vao)
      gl.deleteBuffer(buffer)
      gl.deleteBuffer(elements)
      gl.deleteProgram(program)
    },
    draw(f,pass,game) {
      if (pass!==2) return
      gl.useProgram(program)
      const visible = game?.guide && !game.hideHud && (game.phase==='countdown' || game.phase==='racing')
      if (visible) {
        if (!profile || profile.wet!==track.wet) profile = brakingGuide(track)
        const {player} = game, {spacing} = profile
        const first = Math.floor(player.race.s/spacing)
        gl.uniform4f(guide,first*spacing,player.race.s-first*spacing,player.speed,spacing)
        gl.uniform1fv(limits,profile.limits,first,12)
      } else if (showing) gl.uniform4f(guide,0,0,0,0)
      showing = visible
      gl.bindVertexArray(vao)
      gl.enable(gl.POLYGON_OFFSET_FILL)
      gl.polygonOffset(-.2,-2)
      gl.depthMask(false)
      gl.enable(gl.BLEND)
      gl.blendFuncSeparate(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA,gl.ZERO,gl.ONE)
      gl.drawElements(gl.TRIANGLES,count,gl.UNSIGNED_INT,0)
      gl.disable(gl.BLEND)
      gl.blendFunc(gl.ONE,gl.ZERO)
      gl.depthMask(true)
      gl.polygonOffset(0,0)
      gl.disable(gl.POLYGON_OFFSET_FILL)
      gl.bindVertexArray(null)
      gl.useProgram(null)
    }
  }
}
