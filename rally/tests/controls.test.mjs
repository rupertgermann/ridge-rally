import test from 'node:test'
import assert from 'node:assert/strict'
import { createControls } from '../controls.mjs'

function setup(t) {
  const pulses = []
  const pad = {
    index: 0, connected: true, axes: [0, 0],
    buttons: Array.from({length: 16}, () => ({pressed: false, value: 0})),
    vibrationActuator: {playEffect: (_, pulse) => { pulses.push(pulse) }},
  }
  const win = new EventTarget()
  const doc = {hidden: false, hasFocus: () => true}
  for (const [key, value] of Object.entries({window: win, document: doc, navigator: {getGamepads: () => [pad]}})) {
    const saved = Object.getOwnPropertyDescriptor(globalThis, key)
    Object.defineProperty(globalThis, key, {configurable: true, value})
    t.after(() => saved ? Object.defineProperty(globalThis, key, saved) : delete globalThis[key])
  }
  const game = {phase:'racing'}
  const canvas = Object.assign(new EventTarget(), {
    style: {}, setPointerCapture() {},
    getBoundingClientRect: () => ({left:0,top:0,width:844,height:390}),
  })
  const controls = createControls(canvas, game)
  const key = (code, type = 'keydown', key) => win.dispatchEvent(Object.assign(new Event(type), {code,key}))
  return {controls, pad, pulses, key, doc, game, canvas}
}

test('overlapping steering keys follow the latest press and restore the held key on release', t => {
  const {controls,key} = setup(t)
  controls.consume('racing')
  const steer = () => controls.sample().steer
  key('KeyA')
  assert.equal(steer(),-1)
  key('ArrowRight')
  assert.equal(steer(),1)
  assert.equal(steer(),1)
  key('ArrowLeft')
  assert.equal(steer(),-1)
  key('ArrowLeft','keyup')
  assert.equal(steer(),1)
  key('ArrowRight','keyup')
  assert.equal(steer(),-1)
  key('KeyA','keyup')
  assert.equal(steer(),0)
})

test('a tap between frames reaches one physics step and never survives focus loss', t => {
  const {controls,key} = setup(t)
  controls.consume('racing')
  for (const code of ['KeyD','Space','KeyS']) {
    key(code)
    key(code,'keyup')
  }
  controls.consume('racing')
  const tick = () => controls.sample()
  assert.deepEqual(tick(), {steer:1, throttle:0, brake:1, handbrake:true})
  assert.deepEqual(tick(), {steer:0, throttle:0, brake:0, handbrake:false})
  key('KeyW')
  window.dispatchEvent(new Event('blur'))
  assert.equal(tick().throttle,0)
})

test('a keyboard or touch tap just after resuming reaches the first driving tick', t => {
  const {controls,game,canvas,key} = setup(t)
  game.phase = 'paused'
  controls.consume('paused')
  game.phase = 'racing'
  key('ArrowRight')
  key('ArrowRight','keyup')
  for (const type of ['pointerdown','pointerup']) {
    canvas.dispatchEvent(Object.assign(new Event(type), {
      pointerType:'touch', pointerId:1, clientX:800, clientY:340,
    }))
  }
  controls.consume('racing')
  assert.deepEqual(controls.sample(), {steer:1, throttle:1, brake:0, handbrake:false})
  assert.deepEqual(controls.sample(), {steer:0, throttle:0, brake:0, handbrake:false})
})

test('a small stick correction registers past the dead zone without steering at rest', t => {
  const {controls,pad} = setup(t)
  for (const axis of [-1,-.1,-.06,.06,.1,1]) {
    pad.axes[0] = axis
    controls.consume('racing')
    const {steer} = controls.sample()
    if (Math.abs(axis)<.08) assert.equal(steer,0)
    else if (Math.abs(axis)===1) assert.equal(steer,axis)
    else assert.ok(steer*axis>0 && Math.abs(steer)<.05)
  }
})

test('shifting is edge-triggered and replay ignores gearbox controls', t => {
  const {controls, pad, key} = setup(t)
  key('KeyJ')
  assert.deepEqual(controls.consume('menu'), ['manual'])
  key('KeyJ', 'keyup')
  key('KeyX')
  assert.deepEqual(controls.consume('countdown'), ['shiftUp'])
  key('KeyX', 'keyup')
  key('KeyZ')
  pad.buttons[5].pressed = true
  assert.deepEqual(controls.consume('racing'), ['shiftDown', 'shiftUp'])
  assert.deepEqual(controls.consume('racing'), [])
  key('KeyX')
  key('KeyJ')
  pad.buttons[4].pressed = true
  assert.deepEqual(controls.consume('replay'), [])
})

test('German zoom keys follow their labels in replay and leave the driving controls alone', t => {
  const {controls, key} = setup(t)
  key('BracketRight','keydown','+')
  key('Slash','keydown','-')
  assert.deepEqual(controls.consume('replay'), ['closer','farther'])
  controls.clear()
  key('Slash','keydown','-')
  key('KeyF')
  assert.deepEqual(controls.consume('racing'), [])
  controls.clear()
  key('KeyF')
  key('KeyO')
  assert.deepEqual(controls.consume('replay'), ['photo','orbit'])
})

test('T starts a trial from the menu and toggles telemetry only during replay', t => {
  const {controls, key} = setup(t)
  for (const [phase,expected] of [['menu',['time']],['racing',[]],['replay',['telemetry']]]) {
    key('KeyT')
    assert.deepEqual(controls.consume(phase), expected)
    key('KeyT','keyup')
  }
})

test('rumble follows pad activity, prioritizes impacts and stays quiet after keyboard input', t => {
  const {controls, pad, pulses, key, doc, game} = setup(t)
  let now = 0
  t.mock.method(performance, 'now', () => now)
  const player = game.player = {gear: 2, speed: 20, grounded: true, offroad: 1, slip: 0, impact: 0}
  function frame(dt, phase = 'racing') {
    now += dt
    game.phase = phase
    controls.consume()
    controls.feedback()
  }
  frame(20)
  assert.equal(pulses.length, 0)
  pad.buttons[7].value = 1
  frame(20)
  frame(20)
  assert.equal(pulses.length, 1)
  player.impact = .8
  frame(20)
  assert.ok(pulses[1].strongMagnitude > pulses[0].strongMagnitude)
  player.gear++
  frame(200)
  assert.equal(pulses.length, 3)
  frame(200, 'paused')
  doc.hidden = true
  frame(200)
  doc.hidden = false
  doc.hasFocus = () => false
  frame(200)
  doc.hasFocus = () => true
  key('KeyW')
  key('KeyW', 'keyup')
  frame(200)
  assert.equal(pulses.length, 3)
  pad.buttons[7].value = .5
  frame(200)
  assert.equal(pulses.length, 4)
  pad.connected = false
  frame(200)
  assert.equal(pulses.length, 4)
  pad.connected = true
  pad.vibrationActuator = undefined
  frame(200)
  pad.vibrationActuator = {playEffect: () => Promise.reject(new Error('unsupported'))}
  frame(200)
})
