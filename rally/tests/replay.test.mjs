import test from 'node:test'
import assert from 'node:assert/strict'
import {createReplay} from '../replay.mjs'
import {createPlayback} from '../playback.mjs'
import {createCar} from '../physics.mjs'
import {createRace} from '../race.mjs'

const track = {
  length: 180, halfWidth: 6,
  nearest: (x,z) => ({s:(180-z)%180,distance:Math.abs(x)}),
}

function grid(count=4) {
  const cars = Array.from({length:count}, (_,id) => ({
    ...createCar({x:id,y:1,z:.5,yaw:Math.PI-.1}),
    id,ai:id!==0,name:'Driver '+id,
  }))
  return {time:0,cars,player:cars[0],track,race:createRace(track,cars,1)}
}

test('the grid and photo finish are independent snapshots, including contacts and lap times', () => {
  const replay = createReplay(), game = grid()
  replay.record(game)
  const {player} = game
  game.time = 10 + 1/120
  player.z = -180.1
  player.spark = {closing:12}
  Object.assign(player.race,{finished:true,finishTime:10.004})
  player.race.lapTimes.push(10.004)
  replay.record(game)
  player.spark.closing = 15
  const cars = replay.sample(100)
  assert.deepEqual(cars.map(c=>c.id),[0,1,2,3])
  assert.equal(cars[2].name,'Driver 2')
  assert.equal(replay.end,10.004)
  assert.equal(cars[0].spark.closing,12)
  cars[0].spark.closing = 3
  cars[0].race.lapTimes.pop()
  cars[0].z = 99
  assert.deepEqual(replay.sample(replay.end)[0].race.lapTimes,[10.004])
  assert.equal(replay.sample(replay.end)[0].spark.closing,12)
  assert.equal(replay.sample(replay.end)[0].z,-180.1)
  assert.deepEqual(replay.sample(0)[0].race.lapTimes,[])
})

test('interpolates telemetry through the timing line and rotation seam while keeping discrete gears', () => {
  const replay = createReplay(), game = grid()
  replay.record(game)
  game.time = 1/30
  for (const car of game.cars) Object.assign(car,{yaw:-Math.PI+.1,z:-.5,wheelSpin:6,gear:2,rpm:5000})
  game.race.update(game.time,game.time)
  replay.record(game)
  for (const car of replay.sample(1/60)) {
    assert.ok(Math.abs(car.yaw-Math.PI)<1e-8)
    assert.equal(car.race.s,0)
    assert.equal(car.race.progress,0)
    assert.equal(car.rpm,3000)
    assert.equal(car.gear,1)
    assert.equal(car.wheelSpin,3)
  }
})

test('recovery snaps just the affected car at the recorded reset time', () => {
  const replay = createReplay(), game = grid()
  replay.record(game)
  game.time = 1/30
  game.player.x = 2
  game.player.race.resetAt = 1/60
  game.cars[1].x = 2
  replay.record(game)
  assert.equal(replay.sample(1/120)[0].x,0)
  assert.equal(replay.sample(1/60)[0].x,2)
  assert.equal(replay.sample(1/60)[1].x,1.5)
})

test('all four suspension offsets are independent across physics ticks and playback seeks', () => {
  const replay = createReplay(), game = grid(1)
  const travel = game.player.wheelTravel = [0,0,0,0]
  replay.record(game)
  game.time = 1/30
  Object.assign(travel,[-.09,.02,-.04,.03])
  replay.record(game)
  travel.fill(0)
  const half = replay.sample(1/60)[0]
  assert.deepEqual(half.wheelTravel,[-.045,.01,-.02,.015])
  half.wheelTravel.fill(1)
  assert.deepEqual(replay.sample(1/30)[0].wheelTravel,[-.09,.02,-.04,.03])
  assert.deepEqual(replay.sample(0)[0].wheelTravel,[0,0,0,0])
})

test('a rolling five-minute window supports backward seeks and a last partial frame', () => {
  const replay = createReplay(), game = grid(1)
  for (let i=0;i<=36121;i++) {
    game.player.x = game.time = i/120
    replay.record(game)
    if (i===599) assert.equal(replay.ready,false)
    if (i===600) assert.equal(replay.ready,true)
  }
  assert.equal(replay.end,36121/120)
  assert.equal(replay.start,replay.end-300)
  for (const t of [replay.end,140.12,231.55,replay.start,0]) {
    assert.ok(Math.abs(replay.sample(t)[0].x-Math.max(replay.start,t))<1e-8)
  }
  replay.reset()
  assert.equal(replay.ready,false)
  assert.equal(replay.end,0)
  assert.deepEqual(replay.sample(5),[])
})

test('orbit, frame stepping and a photo leave the paused car and race clock unchanged', () => {
  const source = createReplay(), live = grid(1)
  live.track = {...track,height:() => 1}
  Object.assign(live,{width:1280,height:720,now:9,phase:'paused'})
  for (let i=0; i<=180; i++) {
    live.time=i/30
    live.player.z=-i/2
    source.record(live)
  }
  const original = structuredClone(live.player), photos = []
  let restored = false
  const world = {
    effects:{suspend:()=>()=>{restored=true},reset(){},update(){}},
    draw(frame,camera) {frame.camera=camera},
  }
  const playback = createPlayback(live,source,world,frame=>{
    photos.push([frame.time,frame.player.z,frame.camera.y])
  })
  playback.scrub(.5)
  playback.frameShot(.45,-1,-1)
  playback.act('nextFrame')
  playback.act('photo')
  assert.equal(playback.update(.1).phase,'paused')
  assert.equal(playback.update(.1).time,91/30)
  assert.equal(photos.length,1)
  assert.equal(photos[0][1],-45.5)
  assert.ok(photos[0][2]>=1.24)
  playback.act('previousFrame')
  assert.equal(playback.update(.1).time,3)
  playback.restore()
  assert.ok(restored)
  assert.equal(live.time,6)
  assert.deepEqual(live.player,original)
})
