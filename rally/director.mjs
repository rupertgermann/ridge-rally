const clamp = (x, a, b) => Math.max(a, Math.min(b, x))
const ease = t => t*t*(3-2*t)

// Race seconds, so slow motion, a paused frame and the driver all share a clock.
const cuts = [0, 4, 6.8, 11.6, 15.4, 18.2, 22.6]
const period = cuts.at(-1)

export function createDirector() {
  let shot
  function reset() { shot = null }

  function update(game, dt) {
    const {track, player:car, time} = game
    const s = car.race.s
    const center = track.at(s)
    const offset = (car.x-center.x)*Math.cos(center.yaw)+(car.z-center.z)*Math.sin(center.yaw)
    const cycle = Math.floor(time / period)
    const phase = time - cycle*period
    const index = cuts.findIndex(end => end > phase) - 1
    const duration = cuts[index+1]-cuts[index]
    const t = (phase-cuts[index])/duration
    const u = ease(t)
    const flyby = index===1 || index===4

    // Pick a roadside position outside the approaching bend, then hold that
    // side through the pass even as steering and vehicle speed change.
    if (!shot || shot.index!==index || shot.cycle!==cycle || shot.track!==track || time<shot.time) {
      const reach = clamp(car.speed * duration / Math.PI, 7, 18)
      let side = (index===0 || index===4 ? -1 : 1) * (cycle%2 ? -1 : 1)
      if (flyby) {
        const curve = track.at(s + reach*Math.cos(t*Math.PI)).curvature
        if (Math.abs(offset)>1.3) side = -Math.sign(offset)
        else if (Math.abs(curve)>.012) side = -Math.sign(curve)
      }
      shot = {index,cycle,track,side,reach,time}
    }

    // Camera travel follows the graded road, staying inside the marker posts.
    let along, across, height, span, lead
    if (flyby) {
      const pass = Math.cos(t*Math.PI)
      along = shot.reach*pass*(.73+.27*pass*pass)
      across = track.halfWidth-.3
      height = index===1 ? 2.1 : 3.8
      span = 9.5 + .25*Math.hypot(along,2)
      lead = .75
    } else if (index===2) {
      along = -12 + 5*u
      across = -5.2*Math.cos(Math.PI*t)
      height = 10 + 7*Math.sin(Math.PI*t)
      span = 20 + 8*Math.sin(Math.PI*t)
      lead = 2.1
    } else if (index===3) {
      along = -7.5 + 2.2*u
      across = 2.1 + 3.2*u
      height = 2.5 - 1.3*u
      span = 10.1 - 1.4*u
      lead = .55
    } else {
      along = index===0 ? 5.7 + 2*u : 16 - 8*u
      across = 5.3 - 1.4*u
      height = index===0 ? 1.1 + .85*u : 4.8 - 3.6*u
      span = index===0 ? 8.3 + 1.9*u : 13 - 4.5*u
      lead = .45
    }
    let p = track.at(s+along, shot.side*across)
    // An unexpected slide can send the driver through the roadside camera.
    // Cut to a trailing shot for the rest of that pass before the pan flips.
    if (flyby && (shot.blocked || Math.hypot(p.x-car.x,p.z-car.z)<4)) {
      shot.blocked = true
      along = -8
      p = track.at(s+along,-shot.side*4)
      height = 3.6
      span = 12
    }
    // See over the flags and barriers during a run wide. Stay high until
    // the car is back on the road to avoid cutting twice at the same post.
    if (Math.abs(offset)>track.halfWidth+(shot.recovering ? -.7 : 1)) {
      shot.recovering = true
      along = -2.5
      p = track.at(s+along, Math.sign(offset)*track.halfWidth)
      height = 13
      span = 15
      lead = .75
    } else shot.recovering = false
    const dx = p.x-car.x, dz = p.z-car.z
    const distance = Math.hypot(dx,dz)
    const target = car.y+.86
    let y = p.y + height

    // Lift over crests and nearby competitors in the line of sight.
    for (const f of [.25,.5,.75]) {
      const ground = track.height(car.x+dx*f, car.z+dz*f)
      y = Math.max(y,target+(ground+.4-target)/f)
    }
    let lift = 0
    for (const other of game.field ?? game.cars) {
      if (other===car) continue
      const x = other.x-car.x, z = other.z-car.z
      const f = clamp((x*dx+z*dz)/Math.max(1,distance*distance), 0, 1)
      const gap = Math.hypot(x-dx*f,z-dz*f)
      const weight = ease(clamp((4-gap)/2.5,0,1))*ease(Math.min(1,f*4))
      const sightline = target+(other.y+2.2-target)/Math.max(.25,f)
      lift = Math.max(lift,weight*clamp(sightline-p.y-height,0,4))
    }
    const previous = shot.lift ?? lift
    const rate = lift>previous ? 12 : 4
    shot.lift = lift + (previous-lift)*Math.exp(-rate*(time-shot.time))
    shot.time = time
    y = Math.max(y,p.y+height+shot.lift)
    // Duck under the start banner rather than letting it cross the lens.
    const gate = Math.min(s,track.length-s)-Math.abs(along)
    const clear = ease(clamp((gate-2)/42,0,1))
    y = Math.min(y, p.y+3.75+15*clear)
    if (index===2) span *= .67+.33*clear

    const aimX = lead*Math.sin(car.yaw)-dx
    const aimZ = -lead*Math.cos(car.yaw)-dz
    const aspect = game.width/game.height || 16/9
    const half = (span+Math.max(0,5.5-distance)*1.5)*.5/Math.min(1.8,aspect)
    const range = Math.hypot(distance,y-target)
    return {
      x:p.x, y, z:p.z,
      yaw:Math.atan2(aimX,-aimZ),
      pitch:Math.atan2(target-y,distance)-Math.atan2(.085*half,range),
      roll:0,
      fov:2*Math.atan2(half,Math.max(2.5,range)),
    }
  }
  return {update,reset}
}
