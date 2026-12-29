const RATE = 30
const WINDOW = 300
const CAPACITY = WINDOW * RATE + 1
const EPSILON = 1e-8

const continuous = [
  'x','y','z','pitch','roll','vx','vy','vz','yawRate','pitchRate','rollRate',
  'speed','forwardSpeed','rpm','steer','slip','wheelSpin','rearWheelSpin',
  'brake','throttle','impact','offroad','shiftTime','handbrake','acceleration',
  'groundY','groundPitch','groundRoll','safe',
]

// Pack the frequently changing values into a dense numeric array. Keep lap
// history and collision contacts independent of the live game and every seek.
const fields = [...continuous,'yaw','gear','reverseTime']
function snapshot(car) {
  const {id,ai,name,color,grounded,race,spark} = car
  const values = new Array(fields.length+4)
  for (let i=0;i<fields.length;i++) values[i] = car[fields[i]]
  for (let i=0;i<4;i++) values[fields.length+i] = car.wheelTravel?.[i] ?? 0
  return {
    id,ai,name,color,grounded,values,
    race:{...race,lapTimes:race.lapTimes?.slice()},
    spark:spark && {...spark},
  }
}

function unpack({values,race,spark,...car}) {
  for (let i=0;i<fields.length;i++) car[fields[i]] = values[i]
  car.wheelTravel = values.slice(fields.length)
  car.race = {...race,lapTimes:race.lapTimes?.slice()}
  car.spark = spark && {...spark}
  return car
}

function interpolate(a,b,t,time,dt,length) {
  if (b.race.resetAt !== a.race.resetAt) return time >= b.race.resetAt ? b : a
  // Also catch a discontinuity with no race reset marker.
  if (Math.hypot(b.x-a.x,b.y-a.y,b.z-a.z) > 2+dt*90) return a
  for (const key of continuous) {
    if (a[key] != null && b[key] != null) a[key] += (b[key]-a[key])*t
  }
  for (let i=0;i<4;i++) a.wheelTravel[i] += (b.wheelTravel[i]-a.wheelTravel[i])*t
  const turn = b.yaw-a.yaw
  a.yaw += Math.atan2(Math.sin(turn),Math.cos(turn))*t
  const race = a.race
  race.progress += (b.race.progress-race.progress)*t
  if (race.lap === b.race.lap && race.lapTime != null) race.lapTime += (b.race.lapTime-race.lapTime)*t
  let ds = b.race.s-race.s
  if (length) ds -= length*Math.round(ds/length)
  race.s += ds*t
  if (length) race.s = (race.s+length)%length
  return a
}

export function createReplay() {
  let frames, first, count, tail, length
  function reset() {
    frames = []
    first = count = 0
    tail = null
  }
  reset()

  const at = i => frames[(first+i)%CAPACITY]
  const start = () => tail ? Math.max(at(0).time,tail.time-WINDOW) : 0

  function record(game) {
    const player = game.player ?? game.cars[0]
    const time = player.race.finished ? player.race.finishTime : game.time
    if (tail && time < tail.time) reset()
    length = game.track?.length
    // Keep an exact endpoint between 30 Hz frames for pauses and photo finishes.
    tail = {time, cars:game.cars.map(snapshot)}
    if (count && time-at(count-1).time < 1/RATE-EPSILON) return
    frames[(first+count)%CAPACITY] = tail
    if (count === CAPACITY) first = (first+1)%CAPACITY
    else count++
  }

  function sample(time) {
    if (!tail) return []
    time = Math.max(start(),Math.min(time,tail.time))
    if (time >= tail.time-EPSILON) return tail.cars.map(unpack)
    let lo = 0, hi = count
    while (hi-lo > 1) {
      const mid = (lo+hi)>>1
      if (at(mid).time <= time+EPSILON) lo = mid
      else hi = mid
    }
    const a = at(lo), b = hi === count ? tail : at(hi)
    if (time-a.time <= EPSILON) return a.cars.map(unpack)
    const dt = b.time-a.time
    const t = (time-a.time)/dt
    return a.cars.map((car,i) => interpolate(unpack(car),unpack(b.cars[i]),t,time,dt,length))
  }

  return {
    reset,record,sample,
    get start() { return start() },
    get end() { return tail?.time ?? 0 },
    get ready() { return this.end-this.start >= 5-EPSILON },
  }
}
