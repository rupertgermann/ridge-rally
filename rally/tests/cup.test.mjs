import test from 'node:test'
import assert from 'node:assert/strict'
import { createCup } from '../cup.mjs'
import { createSession, liveries, step } from '../session.mjs'
import { createTrack } from '../track.mjs'
import { createDriver } from '../ai.mjs'

test('Cup starts with the selected event and breaks a points tie by wins, then elapsed time', () => {
  const cup = createCup('sun','night',liveries)
  assert.deepEqual(cup.current, {course:'sun',weather:'night'})
  assert.equal(cup.next,'Lake Run')
  const score = (order,times) => cup.score(order.map((id,i)=>({id,position:i+1,finishTime:times[i]})))
  score([1,0,2,3],[90,93,95,null])
  assert.equal(cup.standings[3].points,0)
  score([0,1,3,2],[80,85,87,89])
  assert.deepEqual(cup.standings.map(({id,points})=>[id,points]),[[0,16],[1,16],[2,6],[3,4]])
  assert.deepEqual(cup.grid,[0,1,3,2])
})

test('all Cup rounds retain the finish order as the next grid and score a frozen photo finish once', () => {
  const {game,select,start,tick,classify,replay} = createSession({
    mount(id) { return {track:createTrack(()=>12,id),colliders:[],obstacles:[]} },
    effects:{reset(){}},
  })
  const cup = createCup('lake','sunrise',liveries)
  for (let round=1; round<=3; round++) {
    cup.round=round
    const {course,weather} = cup.current
    select(course,weather,cup)
    if (round===2) start('race',cup)
    assert.equal(game.race.laps,2)
    assert.deepEqual(game.race.order.map(car=>car.id),cup.grid)
    const drive = createDriver(2,game.track,[],'pro')
    for (let i=0;i<180/step && game.phase!=='finished';i++) {
      tick(game.phase==='racing' ? drive(game.player,game.field,step) : {throttle:1})
    }
    assert.equal(game.phase,'finished')
    assert.equal(game.classifying,true)
    const poses = () => game.cars.map(({x,y,z})=>[x,y,z])
    const atFinish = poses()
    classify(Infinity)
    classify(Infinity)
    assert.equal(game.classifying,false)
    assert.deepEqual(poses(),atFinish)
    assert.equal(replay.end,game.time)
    assert.deepEqual(replay.sample(replay.end).map(({x,y,z})=>[x,y,z]),atFinish)
    assert.deepEqual(cup.grid,game.race.order.map(car=>car.id))
    assert.ok(game.race.order.every(car=>car.race.finished))
    assert.equal(cup.standings.reduce((n,row)=>n+row.points,0),round*22)
  }
  assert.equal(cup.next,'')
})
