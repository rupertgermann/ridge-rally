const keys = {
  ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right',
  ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down',
  Space: 'handbrake', KeyV: 'rear', KeyR: 'reset', KeyC: 'camera',
  Escape: 'back', KeyP: 'pause', KeyM: 'mute', KeyQ: 'quality',
  Enter: 'confirm', NumpadEnter: 'confirm', KeyT: 'time', KeyB:'course', KeyF:'weather',
  KeyE: 'replay', KeyH: 'hide', KeyG: 'cup', KeyN:'codriver', KeyL:'guide',
  KeyO: 'orbit', Comma: 'previousFrame', Period: 'nextFrame',
  Equal: 'closer', Minus: 'farther', NumpadAdd: 'closer', NumpadSubtract: 'farther',
  // Both physical positions let the labelled Z work on QWERTY and QWERTZ.
  KeyJ: 'manual', KeyZ: 'shiftDown', KeyY: 'shiftDown', KeyX: 'shiftUp',
}
const driving = phase => phase === 'racing' || phase === 'countdown'
const stickDeadZone = .08

function action(key, phase) {
  if (key === 'mute' || key === 'quality' || key === 'codriver') return key
  if (phase === 'replay') {
    if (key === 'replay' || key === 'back') return 'exit'
    if (key === 'weather') return 'photo'
    if (key === 'time') return 'telemetry'
    if (['handbrake','confirm','pause'].includes(key)) return 'play'
    if (['camera','hide','up','down','right','left','orbit','closer','farther','previousFrame','nextFrame'].includes(key)) return key
    return
  }
  if (key === 'manual' || key === 'guide') return key
  if (driving(phase)) {
    if (key === 'shiftDown' || key === 'shiftUp') return key
    if (key === 'pause' || key === 'back') return 'pause'
    if (key === 'reset' || key === 'camera' || key === 'hide') return key
    return
  }
  if (key === 'back') return phase === 'paused' ? 'resume' : phase === 'finished' ? 'menu' : null
  if (key === 'replay' && (phase === 'paused' || phase === 'finished')) return key
  if (key === 'pause' && phase === 'paused') return 'resume'
  if (key === 'reset' && phase !== 'menu') return 'restart'
  if (phase === 'menu' && ['time','cup','course','weather'].includes(key)) return key
  if (key === 'handbrake') return 'confirm'
  if (['up', 'down', 'left', 'right', 'confirm'].includes(key)) return key
}

let gamepadBlocked = false
function gamepad() {
  if (gamepadBlocked) return
  try {
    const pads = navigator.getGamepads?.()
    if (pads) for (const pad of pads) if (pad?.connected) return pad
  } catch (error) {
    // Embedded previews may disallow gamepads via Permissions Policy.
    if (error.name !== 'SecurityError') throw error
    gamepadBlocked = true
  }
}

// Drawing and pointer hit testing share CSS pixel bounds.
const touches = new WeakMap()
function buttons(w, h) {
  const size = Math.min(84, (w - 12) / 7)
  const y = h - 98
  return [
    ['left', '◀', 6, y, size, 86],
    ['right', '▶', 6 + size, y, size, 86],
    ['reset', 'RESET', (w - 3 * size) / 2, y, size, 43],
    ['pause', 'Ⅱ', (w - size) / 2, y, size, 43],
    ['camera', 'CAM', (w - 3 * size) / 2, y + 43, size, 43],
    ['rear', 'REAR', (w - size) / 2, y + 43, size, 43],
    ['handbrake', 'SLIDE', w - 6 - 3 * size, y, size, 86],
    ['down', 'BRAKE', w - 6 - 2 * size, y, size, 86],
    ['up', 'GAS', w - 6 - size, y, size, 86],
  ]
}

export function drawTouch(ctx, w, h, game) {
  const held = touches.get(ctx.canvas)
  if (!game.touch || !driving(game.phase)) return
  ctx.save()
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.lineWidth = 1.5
  for (const [key, label, x, y, width, height] of buttons(w, h)) {
    const pressed = held?.has(key)
    ctx.fillStyle = pressed ? '#ff5425' : '#101518c4'
    ctx.strokeStyle = key === 'up' ? '#ff5425' : '#fffae964'
    ctx.beginPath()
    ctx.roundRect(x + 3, y + 3, width - 6, height - 6, 9)
    ctx.fill()
    ctx.stroke()
    ctx.fillStyle = '#fffae9'
    ctx.font = '900 ' + (label.length === 1 ? 21 : Math.min(14, width * .22)) + 'px system-ui'
    ctx.fillText(label, x + width / 2, y + height / 2, width - 10)
  }
  ctx.restore()
}

export function createControls(canvas, game) {
  let touch = window.matchMedia?.('(pointer: coarse)').matches ?? false
  let padHeld = new Set()
  let pad, padUntil = 0, lastStick = 0, lastPedal = 0
  let previousGear, previousImpact = 0, nextPulse = 0, nextRough = 0
  const held = new Set(), edges = [], taps = [], fingers = new Map(), touchHeld = new Set()
  touches.set(canvas, touchHeld)

  function clear(keepKeys = false) {
    if (!keepKeys) held.clear()
    fingers.clear()
    touchHeld.clear()
    edges.length = 0
    taps.length = 0
  }

  function press(key) {
    edges.push(key)
    if (driving(game.phase)) taps.push(key)
  }

  window.addEventListener('blur', () => {
    padUntil = 0
    clear()
  })
  window.addEventListener('keydown', e => {
    // The printed zoom keys move between US and German keyboards.
    const key = e.key==='+' ? 'closer' : e.key==='-' ? 'farther' : keys[e.code]
    if (!key || e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return
    e.preventDefault()
    padUntil = 0
    if (e.repeat || held.has(e.code)) return
    touch = false
    held.add(e.code)
    press(key)
  })
  window.addEventListener('keyup', e => held.delete(e.code))

  canvas.style.touchAction = 'none'
  function point(e) {
    const rect = canvas.getBoundingClientRect()
    const px = e.clientX - rect.left, py = e.clientY - rect.top
    const key = buttons(rect.width, rect.height).find(([, , x, y, w, h]) =>
      px >= x && px < x + w && py >= y && py < y + h)?.[0]
    if (e.type === 'pointerdown' && key) press(key)
    fingers.set(e.pointerId, key)
    syncTouches()
  }
  function syncTouches() {
    touchHeld.clear()
    for (const key of fingers.values()) if (key) touchHeld.add(key)
  }
  canvas.addEventListener('pointerdown', e => {
    padUntil = 0
    if (e.pointerType !== 'touch') return
    touch = true
    if (!driving(game.phase)) return
    canvas.setPointerCapture(e.pointerId)
    point(e)
  })
  canvas.addEventListener('pointermove', e => {
    if (fingers.has(e.pointerId)) point(e)
  })
  for (const event of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    canvas.addEventListener(event, e => {
      if (fingers.delete(e.pointerId)) syncTouches()
    })
  }

  function consume(phase = game.phase) {
    if (!driving(phase)) {
      taps.length = 0
      fingers.clear()
      touchHeld.clear()
    }
    const connected = gamepad()
    if (connected?.index !== pad?.index || !connected) {
      padHeld.clear()
      padUntil = lastStick = lastPedal = 0
    }
    pad = connected
    if (pad) {
      const current = new Set()
      const [x, y] = pad.axes
      // A held trigger must not reclaim feedback from the keyboard.
      const stick = Math.abs(x) > stickDeadZone ? x : 0
      const pedal = (pad.buttons[7]?.value || 0) - (pad.buttons[6]?.value || 0)
      let moved = Math.abs(stick - lastStick) > .08 || Math.abs(pedal - lastPedal) > .08
      if (moved) { lastStick = stick; lastPedal = pedal }
      for (const [button, key, axis = 0] of [
        [0, 'handbrake'], [1, 'back'], [2, 'reset'], [3, 'camera'],
        [4, 'shiftDown'], [5, 'shiftUp'], [9, 'pause'],
        [12, 'up', -y], [13, 'down', y], [14, 'left', -x], [15, 'right', x],
      ]) {
        if (pad.buttons[button]?.pressed || axis > (padHeld.has(key) ? .35 : .65)) {
          current.add(key)
          if (padHeld.has(key)) continue
          moved = true
          if (key === 'back' && driving(phase)) continue
          edges.push(key === 'pause' && (phase === 'menu' || phase === 'finished') ? 'confirm' : key)
        }
      }
      if ((moved || padUntil) && (stick || Math.abs(pedal) > .08 || current.size)) {
        padUntil = performance.now() + 1200
      }
      padHeld = current
    }
    const actions = []
    for (const key of edges) {
      const command = action(key, phase)
      if (command) actions.push(command)
    }
    edges.length = 0
    return actions
  }

  function feedback() {
    const car = game.player
    const active = game.phase === 'racing'
    // Physics folds landing speed into impact along with collision impulses.
    const shock = car.impact > previousImpact + .1 ? car.impact : 0
    const shift = previousGear != null && previousGear !== car.gear
    previousGear = active ? car.gear : null
    previousImpact = active ? car.impact : 0
    const motor = pad?.vibrationActuator
    if (!active || !pad?.connected || !motor?.playEffect || document.hidden || !document.hasFocus()) return
    const now = performance.now()
    if (now >= padUntil || now < nextPulse || held.size || fingers.size) return
    const rough = car.grounded && car.speed > 5 ? Math.max(car.offroad, car.slip) : 0
    if (!shock && !shift && (rough < .35 || now < nextRough)) return
    const duration = shock ? 72 : shift ? 38 : 28
    if (shock || shift) nextPulse = now + (shock ? 150 : 85)
    nextRough = now + 110
    try {
      motor.playEffect('dual-rumble', {
        duration, startDelay: 0,
        strongMagnitude: shock ? .75 * shock : shift ? .19 : .05 * rough,
        weakMagnitude: shock ? .45 * shock : shift ? .11 : .21 * rough,
      })?.catch(() => {})
    } catch { /* Some controllers expose an actuator without dual-rumble. */ }
  }

  function sample() {
    const axis = pad?.axes[0] || 0
    const analog = Math.abs(axis) <= stickDeadZone ? 0 :
      Math.sign(axis) * (Math.abs(axis) - stickDeadZone) / (1 - stickDeadZone)
    const input = {
      steer: pad?.buttons[14]?.pressed ? -1 : pad?.buttons[15]?.pressed ? 1 : analog,
      throttle: pad?.buttons[7]?.value || 0,
      brake: pad?.buttons[6]?.value || 0,
      handbrake: !!pad?.buttons[0]?.pressed,
    }
    function apply(key) {
      if (key === 'left') input.steer = -1
      else if (key === 'right') input.steer = 1
      else if (key === 'up') input.throttle = 1
      else if (key === 'down') input.brake = 1
      else if (key === 'handbrake') input.handbrake = true
    }
    // Sets retain press order, so the latest direction wins during overlap.
    for (const code of held) apply(keys[code])
    for (const key of touchHeld) apply(key)
    // Even a tap that began and ended between frames gets one physics tick.
    for (const key of taps) apply(key)
    taps.length = 0
    return input
  }

  return {
    clear, consume, sample, feedback,
    get lookBack() { return held.has('KeyV') || touchHeld.has('rear') || !!gamepad()?.buttons[1]?.pressed },
    get touch() { return touch },
  }
}
