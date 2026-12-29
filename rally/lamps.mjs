// The rally has no wildlife. Reuse its four contact-shadow slots in Frame.
// Negative strength keeps Slimeworld's animal shadow test disabled.
export function writeLamps(f, game) {
  f.fill(0,112,144)
  const power = game.weather === 'night' ? 1 : game.weather === 'storm' ? .1 : 0
  if (!power) return
  const cars = game.field ?? game.cars
  for (let i=0; i<Math.min(4,cars.length); i++) {
    const car = cars[i], k = 112 + 8*i
    const s = Math.sin(car.yaw), c = Math.cos(car.yaw)
    // Keep the spot aimed down the road while the bonnet moves on the struts.
    const pitch = car.pitch ?? 0
    const aim = car.grounded === false ? pitch : pitch*.35 + (car.groundPitch ?? pitch)*.65
    const reach = 2.08*Math.cos(pitch) - .68*Math.sin(pitch)
    const fade = car.ai && car.race?.finished ? Math.max(0,Math.min(1,2+car.race.finishTime-game.time)) : 1
    f[k] = car.x + s*reach
    f[k+1] = car.y + .68*Math.cos(pitch) + 2.08*Math.sin(pitch)
    f[k+2] = car.z - c*reach
    f[k+3] = -power*fade
    f[k+4] = s
    f[k+5] = Math.tan(aim)
    f[k+6] = -c
    f[k+7] = car.brake ?? 0
  }
}

// Slime's generated fragment shader names the Frame instance. Our own shaders
// use an anonymous block, so they can refer to each field directly.
export function lampSource(prefix='') {
  return `
#ifdef ROAD_HEADLIGHT_SHADOWS
// Project a car's footprint onto the beam. The occluder is soft because
// each lamp pair has a wide baseline. This runs only on illuminated road.
float carShade(vec3 from, vec3 ray, float reach, vec4 other, vec4 axis) {
  if (other.w >= 0.) return 0.;
  vec3 center = other.xyz - from - axis.xyz*2.08;
  float along = dot(center.xz,ray.xz);
  if (along <= 0. || along >= reach) return 0.;
  vec2 side = vec2(-ray.z,ray.x);
  float width = .91 + 1.13*abs(dot(axis.xz,side));
  float penumbra = .14 + .5*(1.-along/reach);
  float lateral = abs(dot(center.xz,side));
  float cover = 1.-smoothstep(width-penumbra,width+penumbra,lateral);
  return cover * smoothstep(0.,1.4,reach-along)
       * (1.-smoothstep(.64,1.14,abs(center.y-ray.y*along)));
}
#endif
vec3 rallyBeam(vec3 p, vec4 origin, vec4 aim, inout vec3 toward) {
  if (origin.w >= 0.) return vec3(0);
  vec3 q = p-origin.xyz;
  float d = dot(q.xz,aim.xz);
  if (d < -8. || d > 78.) return vec3(0);
  float x = abs(dot(q.xz,vec2(-aim.z,aim.x)));
  float y = q.y - d*aim.y;
  if (d < 0.) {
    // The pair of rear clusters is just over four metres behind the lamps.
    vec3 rear = vec3((x-.54)*1.6, y, (d+4.35)*.76);
    float spill = (1.-smoothstep(-4.3,-3.95,d)) / (1. + 2.8*dot(rear,rear));
    float red = -origin.w*(.14 + 1.15*aim.w)*spill*spill;
    toward -= red*(q + 4.1*aim.xyz);
    return vec3(1.,.026,.006)*red;
  }
  if (x > 1.6 + .86*d || abs(y) > 1.3 + .32*d) return vec3(0);
  // Wide, warm dipped beams rake the gravel near the car. A narrower pair
  // of white driving lights reaches past them to illuminate the next gate.
  float lateral = x - .56 - min(.051*d,1.35);
  vec2 low = vec2(lateral/(.46+.47*d),(y+.105*d)/(.41+.21*d));
  vec2 highBeam = vec2(lateral/(.24+.185*d),(y+.024*d)/(.25+.125*d));
  float pool = max(0.,1.-.44*dot(low,low));
  float spot = max(0.,1.-.47*dot(highBeam,highBeam));
  float strength = -origin.w * smoothstep(.04,1.35,d) * (1.-smoothstep(51.,78.,d));
#ifdef ROAD_HEADLIGHT_SHADOWS
  if (d>1.8 && pool+spot>0. && body_b.w<0.) {
    float reach = length(q.xz);
    vec3 ray = q/reach;
    float cover = carShade(origin.xyz,ray,reach,body_a,axis_a);
    cover = max(cover,carShade(origin.xyz,ray,reach,body_b,axis_b));
    cover = max(cover,carShade(origin.xyz,ray,reach,body_c,axis_c));
    cover = max(cover,carShade(origin.xyz,ray,reach,body_d,axis_d));
    strength *= 1.-.88*cover;
  }
#endif
  float dipped = strength * 1.18*pool*pool/(1.+.005*d*d);
  float projector = strength * 1.08*spot*spot/(1.+.00091*d*d);
  toward -= q*((dipped+projector)*inversesqrt(max(.01,dot(q,q))));
  return dipped*vec3(1.,.687,.351) + projector*vec3(1.,.901,.69);
}
vec3 headlights(vec3 p, out vec3 toLamp) {
  toLamp = vec3(0,1,0);
  if (${prefix}body_a.w >= 0.) return vec3(0);
  vec3 direction = vec3(0);
  vec3 light = rallyBeam(p,${prefix}body_a,${prefix}axis_a,direction);
  light += rallyBeam(p,${prefix}body_b,${prefix}axis_b,direction);
  light += rallyBeam(p,${prefix}body_c,${prefix}axis_c,direction);
  light += rallyBeam(p,${prefix}body_d,${prefix}axis_d,direction);
  if (dot(direction,direction) > 1.e-9) toLamp = normalize(direction);
  // Preserve beam texture where several cars illuminate the same stretch.
  return light / (1. + .19*max(0.,light.r-1.4));
}
vec3 headlights(vec3 p) {
  vec3 toward;
  return headlights(p,toward);
}
`
}

export const headlightsGLSL = lampSource()
