import { createCar, stepCar } from './physics.mjs'
import { createRace } from './race.mjs'
import { createDriver } from './ai.mjs'
import { createCollisions } from './collisions.mjs'
import { createGhost } from './ghost.mjs'
import { createReplay } from './replay.mjs'
import { createClassification } from './classify.mjs'

export const liveries = [
  {name:'You', paint:'#f34413', accent:'#fff9e7', number:27},
  {name:'K. Sato', paint:'#1267d4', accent:'#e5f5ff', number:14},
  {name:'E. Weiss', paint:'#ffce20', accent:'#181c2a', number:81},
  {name:'M. Rossi', paint:'#039d82', accent:'#fff9e7', number:36},
]
export const step = 1/120
export const onCourse = (car,time) => !car.ai || !car.race.finished || time-car.race.finishTime < 2

function spawn(track,id,showcase,order) {
  const {name,paint} = liveries[id]
  const slot = order.indexOf(id)
  const pose = showcase ? track.at(22,0) : track.at([-7,-9,-15,-17][slot],slot%2?2.35:-2.35)
  if (showcase) pose.yaw -= 2.12
  const car = createCar(pose)
  const s = Math.sin(car.yaw), c = Math.cos(car.yaw)
  const ground = (forward, right) => track.height(car.x+s*forward+c*right,car.z-c*forward+s*right)
  const fl = ground(1.29,-.82), fr = ground(1.29,.82), bl = ground(-1.29,-.82), br = ground(-1.29,.82)
  car.groundY = car.y = (fl+fr+bl+br)*.25
  car.groundPitch = car.pitch = Math.atan((fl+fr-bl-br)/5.16)
  car.groundRoll = car.roll = Math.atan((fl+bl-fr-br)/3.28)
  if (showcase) car.steer = -.24
  return Object.assign(car,{id,name,color:paint,ai:id!==0,safe:0})
}

export function createSession(world) {
  let track, collide, ghost, obstacles
  const ghosts = new Map()
  const replay = createReplay()
  const g = {
    phase:'menu', mode:'race', difficulty:'club', quality:'auto', weather:'sunrise',
    muted:false, view:0, now:0, selection:0, hover:-1, touch:false,
  }
  let drivers, classification
  function select(id,weather,cup=null) {
    if (id!==track?.id) {
      const terrain = world.mount(id)
      g.track = track = terrain.track
      collide = createCollisions(terrain.colliders)
      g.obstacles = obstacles = terrain.obstacles
    }
    g.course = id
    g.weather = weather
    track.wet = Number(weather==='storm')
    const key = id+'-'+track.wet
    if (!ghosts.has(key)) ghosts.set(key,createGhost(track))
    ghost = ghosts.get(key)
    start(cup?'race':'menu',cup)
  }
  function start(mode,cup=null) {
    replay.reset()
    classification = null
    const menu = mode==='menu'
    const grid = cup?.grid ?? [1,2,0,3]
    const cars = Array.from({length:mode==='race' ? 4 : 1}, (_,i) => spawn(track,i,menu,grid))
    drivers = cars.map(car => car.ai ? createDriver(car.id,track,obstacles,g.difficulty) : null)
    Object.assign(g,{
      cars,field:cars,player:cars[0],phase:menu?'menu':'countdown',mode:menu?'race':mode,
      time:0,countdown:3,selection:0,hover:-1,hideHud:false,delta:null,best:ghost.best,
      cup,classifying:false,call:null,newBest:false,previousBest:ghost.best,phantom:null,replayReady:false,
      race:createRace(track,cars,cup?2:mode==='race'?3:1),
    })
    if (mode==='time') ghost.start()
    world.effects.reset()
  }
  function recover() {
    if (g.phase==='racing') g.race.resetCar(g.player)
  }
  function stepTraffic(field,race,time,input) {
    for (const car of field) {
      car.safe = Math.max(0,car.safe-step)
      if (car.race.finished) car.safe = 1
      const control = car.ai ? drivers[car.id](car,field,step) : input
      if (car.race.hold<=0) stepCar(car,control,track,step)
    }
    collide(field,step)
    race.update(step,time)
    for (const car of field) {
      if (car.y<.35 || Math.max(Math.abs(car.x),Math.abs(car.z))>183) race.resetCar(car)
    }
  }
  function classify(budgetMs) {
    if (!classification) return
    const results = classification(budgetMs)
    if (!results) return
    g.cup?.score(results)
    classification = null
    g.classifying = false
  }
  function tick(input) {
    const {player,cars,race} = g
    if (g.phase==='countdown') {
      g.countdown = Math.max(0,g.countdown-step)
      for (const car of cars) {
        const pedal = car.ai ? .48+.15*Math.sin(10*g.countdown+car.id) : input.throttle
        car.throttle = pedal
        car.shiftTime = Math.max(0,car.shiftTime-step)
        car.rpm += (1000+pedal*5100-car.rpm)*.09
        car.brake = 1
      }
      if (g.countdown < 1e-8) {
        g.phase='racing'
        replay.record(g)
      }
      return
    }
    if (g.phase!=='racing') return
    g.time += step
    // Keep classified finishers in the standings but out of the racing line.
    if (g.field.some(car => !onCourse(car,g.time))) g.field = g.field.filter(car => onCourse(car,g.time))
    stepTraffic(g.field,race,g.time,input)
    if (g.mode==='time') {
      ghost.record(player,g.time)
      g.delta = ghost.delta
      g.phantom = ghost.sample(g.time)
    }
    if (player.race.finished) {
      g.time = player.race.finishTime
      g.phase = 'finished'
      g.selection = 0
      g.hover = -1
      if (g.mode==='time') {
        g.newBest = ghost.finish(g.time)
        g.best = ghost.best
      }
    }
    replay.record(g)
    g.replayReady = replay.ready
    if (player.race.finished && g.mode==='race') {
      classification = createClassification(g,stepTraffic,step)
      g.classifying = true
    }
  }
  return {game:g,start,recover,tick,select,replay,classify}
}
