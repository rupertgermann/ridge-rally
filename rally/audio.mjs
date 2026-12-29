import { calls, callAudio } from './calls.mjs'

// Bake the pressure pulses once. This four-stroke inline four fires twice per revolution.
// Every loop has the same firing count so its neighbours stay in phase as
// the revs climb. Different pipe resonances keep the pitch change believable.
function exhaust(ctx, rpm) {
  const hz = 24000, period = 30 * hz / rpm
  const buffer = ctx.createBuffer(1, period * 96, hz)
  const pcm = buffer.getChannelData(0), raw = new Float32Array(pcm.length)
  const power = [1, .36, .9, .43]
  for (let n = 0; n < 96; n++) {
    const start = n * period + Math.floor(Math.random() * (.042 * period + 4))
    const pressure = power[n % 4] * (.76 + .48 * Math.random())
    let turbulence = 0
    for (let j = 0; j < 340; j++) {
      const t = j / hz
      turbulence += .46 * (Math.random() * 2 - 1 - turbulence)
      const pulse = Math.exp(-780 * t) - Math.exp(-6500 * t)
      raw[(start + j) % raw.length] += pressure *
        (pulse + .30 * turbulence * Math.exp(-245 * t) + .36 * Math.sin(3800 * t) * Math.exp(-700 * t))
    }
  }
  let energy = 0, mean = 0
  for (let i = 0; i < pcm.length; i++) {
    const n = raw.length + i
    const pressure = raw[i] - .39 * raw[(n - 35) % raw.length] + .12 * raw[(n - 210) % raw.length]
    const v = Math.tanh(pressure * 1.65)
    pcm[i] = v
    energy += v * v
    mean += v
  }
  mean /= pcm.length
  const scale = (rpm === 1200 ? .2 : .26) / Math.sqrt(energy / pcm.length - mean * mean)
  for (let i = 0; i < pcm.length; i++) pcm[i] = (pcm[i] - mean) * scale
  return buffer
}

// Stones striking the wheel arches. Random stereo hits with short ringing tails.
function roadNoise(ctx, stones) {
  const buffer = ctx.createBuffer(2, 72000, 24000)
  for (let ch = 0; ch < 2; ch++) {
    const pcm = buffer.getChannelData(ch)
    if (!stones) {
      for (let i = 0; i < pcm.length; i++) pcm[i] = Math.random() * 2 - 1
      continue
    }
    for (let i = 0; i < pcm.length - 280; i += 20 + Math.floor(Math.random() * 310)) {
      const rate = .115 + Math.random() ** 1.5 * 1.35
      const strength = .12 + .8 * Math.random() ** 3
      for (let j = 0; j < 280; j++) {
        const grit = .46 * Math.sin(j * rate) + .25 * Math.sin(1.63 * j * rate) + Math.random() - .5
        pcm[i + j] += strength * Math.exp(-j * .023) * grit
      }
    }
  }
  return buffer
}

// Distant rain blends into a soft rush. Nearby drops ring briefly on the roof.
function rainfall(ctx) {
  const buffer = ctx.createBuffer(2, 96000, 24000)
  for (let ch = 0; ch < 2; ch++) {
    const pcm = buffer.getChannelData(ch)
    let hiss = 0
    for (let i = 0; i < pcm.length; i++) {
      hiss += .56 * (Math.random() * 2 - 1 - hiss)
      pcm[i] = hiss * .38
    }
    for (let i = 0; i < pcm.length - 220; i += 50 + Math.floor(Math.random() * 570)) {
      const pitch = .17 + Math.random() * .75
      const level = .12 + 1.05 * Math.random() ** 4
      for (let j = 0; j < 220; j++) {
        pcm[i + j] += level * Math.exp(-j * .026) * Math.sin(pitch * j * (1 + j * .002))
      }
    }
  }
  return buffer
}

// Each bend in the lightning channel contributes a short N-shaped pressure
// wave. Distant reflections arrive later, wider and softer than the crack.
function thunder(ctx) {
  const buffer = ctx.createBuffer(2, 44000, 12000)
  const l = buffer.getChannelData(0), r = buffer.getChannelData(1)
  for (let i = 0; i < 2800; i++) {
    const t = 3.5 * Math.random() ** 1.6
    const start = Math.floor(t * 12000)
    const width = Math.floor(12 + 44 * t + Math.random() * (69 + 40 * t))
    const pan = (Math.random() - .5) * Math.min(1.6, .5 + t)
    const level = (Math.random() - .5) * Math.exp(-.91 * t)
    const edge = 2 + 9 * t
    for (let j = 0; j <= width; j++) {
      const pulse = level * (1 - 2 * j / width) * Math.min(1, j / edge, (width - j) / edge)
      l[start + j] += pulse * (1 - pan)
      r[start + j] += pulse * (1 + pan)
    }
  }
  return buffer
}

function raceMix(ctx) {
  const white = roadNoise(ctx, false), stones = roadNoise(ctx, true)
  const samples = [1200, 3000, 6000].map(rpm => ({ rpm, buffer: exhaust(ctx, rpm) }))
  const start = ctx.currentTime + .008
  const gain = (out, level = 0) => {
    const g = ctx.createGain()
    g.gain.value = level
    g.connect(out)
    return g
  }
  const filter = (out, type, hz, q = .7) => {
    const f = ctx.createBiquadFilter()
    f.type = type
    f.frequency.value = hz
    f.Q.value = q
    f.connect(out)
    return f
  }
  const loop = (out, buffer, rate = 1, offset = 0) => {
    const level = gain(out)
    const source = ctx.createBufferSource()
    source.buffer = buffer
    source.loop = true
    source.playbackRate.value = rate
    source.connect(level)
    source.start(start, offset)
    return { level: level.gain, rate: source.playbackRate }
  }
  const master = gain(ctx.destination)
  const mix = ctx.createDynamicsCompressor()
  mix.threshold.value = -13
  mix.knee.value = 6
  mix.ratio.value = 5
  mix.attack.value = .003
  mix.release.value = .18
  const race = gain(master, 1)
  const cabin = filter(race, 'lowpass', 19000, -1.5)
  mix.connect(cabin)
  const outside = gain(mix, 1)
  // Two quiet early reflections from opposite sides of the valley.
  for (const side of [-1, 1]) {
    const pan = ctx.createStereoPanner()
    pan.pan.value = side * .75
    pan.connect(mix)
    const echo = ctx.createDelay(.3)
    echo.delayTime.value = side < 0 ? .127 : .213
    echo.connect(pan)
    outside.connect(filter(gain(echo, .105), 'lowpass', 1350))
  }

  const body = filter(outside, 'peaking', 114, 1.4)
  body.gain.value = 4.5
  const pipe = filter(body, 'lowpass', 850)
  const bands = samples.map(({ rpm, buffer }) => ({ rpm, ...loop(pipe, buffer, 1000 / rpm) }))
  const rivals = [0, 1, 2].map(i => {
    const pan = ctx.createStereoPanner()
    pan.connect(outside)
    const tone = filter(pan, 'lowpass', 1600)
    return { pan: pan.pan, tone: tone.frequency, ...loop(tone, samples[1].buffer, 1, .13 * (i + 1)) }
  })
  const wind = loop(filter(mix, 'lowpass', 600), white)
  const gravel = loop(mix, stones)
  const rumble = loop(filter(mix, 'lowpass', 215), white, .74, .25)
  const tyres = filter(mix, 'bandpass', 1050, 1.7)
  const slide = loop(tyres, white, 1, 1.1)
  const boost = loop(filter(pipe, 'bandpass', 3100, 1.2), white, 1, 2.4)
  const gearbox = gain(mix)
  const whine = ctx.createOscillator()
  whine.connect(gearbox)
  whine.start()

  // One-shot sounds share the same envelope. A zero end frequency selects noise.
  function hit(hz, endHz, level, duration, delay = 0) {
    const t = ctx.currentTime + delay
    const env = gain(outside)
    env.gain.setValueAtTime(0, t)
    env.gain.linearRampToValueAtTime(level, t + .005)
    if (hz === endHz) env.gain.setValueAtTime(level, t + duration * .29)
    env.gain.exponentialRampToValueAtTime(.0001, t + duration)
    let src
    if (endHz) {
      src = ctx.createOscillator()
      src.frequency.setValueAtTime(hz, t)
      src.frequency.exponentialRampToValueAtTime(endHz, t + duration)
      src.connect(env)
      src.start(t)
    } else {
      src = ctx.createBufferSource()
      src.buffer = white
      src.connect(filter(env, 'lowpass', hz))
      src.start(t, Math.random() * 2)
    }
    src.stop(t + duration)
  }

  let previous, light, gear, impact, throttle
  const set = (param, value, smooth = .032) => param.setTargetAtTime(value, ctx.currentTime, smooth)
  const heard = new Set()
  let speech, speaking
  const bytes = Uint8Array.from(atob(callAudio), c => c.charCodeAt(0))
  ctx.decodeAudioData(bytes.buffer).then(buffer => { speech = buffer })
    .catch(error => console.warn('Co-driver audio unavailable', error))

  function stopSpeech() {
    if (!speaking) return
    const now = ctx.currentTime
    set(speaking.volume, 0, .009)
    speaking.source.stop(now + .05)
    speaking = null
    race.gain.cancelScheduledValues(now)
    set(race.gain, 1, .07)
  }

  function intercom({ phase, muted, codriver, call }) {
    if (phase === 'countdown' || phase === 'menu') heard.clear()
    const now = ctx.currentTime
    if (speaking && now >= speaking.until) speaking = null
    if (phase !== 'racing' || !codriver || muted || document.hidden) return stopSpeech()
    if (!speech || !call || !calls[call.key] || heard.has(call.id) || speaking) return
    heard.add(call.id)
    const [offset, duration] = calls[call.key]
    const source = ctx.createBufferSource(), channel = gain(master, 1)
    source.buffer = speech
    source.connect(channel)
    source.start(now, offset, duration)
    speaking = { source, volume: channel.gain, until: now + duration }
    // Keep the intercom close and dry, with the road still audible underneath.
    set(race.gain, .54, .02)
    race.gain.setTargetAtTime(1, now + duration - .08, .11)
  }

  let rain, spray, roll, strike, lastFlash = 0
  function stopThunder() {
    if (!strike) return
    set(strike.level, 0, .015)
    strike.source.stop(ctx.currentTime + .09)
    strike = null
  }
  function storm(game, wet, contact, reset) {
    if (!rain) {
      if (!wet) return
      rain = loop(mix, rainfall(ctx))
      spray = loop(filter(mix, 'bandpass', 2100, .6), white, 1, .53)
      roll = thunder(ctx)
    }
    const { player: p, view, flash = 0, gust = .55, boltBearing, boltDistance } = game
    const now = ctx.currentTime
    set(rain.level, wet ? (.7 + .33 * gust + .007 * p.speed) * (view === 2 ? .33 : .27) : 0, .1)
    set(rain.rate, .91 + .003 * p.speed + .09 * gust)
    set(spray.level, wet ? contact * (.005 * p.speed + .18 * p.slip + .1 * p.offroad) : 0)

    // Slime's lightning flickers several times over 0.7 s for one strike.
    const bolt = wet && flash > .015 && lastFlash <= .015 && (!strike || now - strike.time > .8)
    lastFlash = wet ? flash : 0
    if (reset || !wet || bolt) stopThunder()
    if (bolt && game.phase !== 'finished') {
      // Compress the valley's 240–3340 m range into a perceptible 0.6–1.5 s delay.
      const near = boltDistance ? Math.max(0, Math.min(1, (3340 - boltDistance) / 3100)) : flash
      const source = ctx.createBufferSource()
      const envelope = gain(outside, .19 + .27 * near)
      const pan = ctx.createStereoPanner()
      source.buffer = roll
      source.playbackRate.value = .77 + .31 * near + .08 * Math.random()
      source.connect(pan)
      pan.connect(envelope)
      source.start(now + 1.5 - .9 * near)
      strike = { time: now, bearing: boltBearing ?? p.yaw, source, level: envelope.gain, pan: pan.pan }
    }
    if (strike) set(strike.pan, .52 * Math.sin(strike.bearing - p.yaw), .09)
  }

  function drive(game, resuming) {
    const { player: p, cars, phase, countdown, view, weather, time = 0 } = game
    const wet = weather === 'storm', now = ctx.currentTime
    const contact = p.grounded ? Math.min(1, p.speed / 7) : 0
    storm(game, wet, contact, resuming || (phase === 'countdown' && previous !== phase))
    const tick = Math.min(3, Math.ceil(countdown))
    if (phase === 'countdown' && (resuming || previous !== phase || tick !== light)) {
      hit(745, 745, .34, .29)
    } else if (phase === 'racing' && previous === 'countdown' && !resuming) {
      hit(1490, 1490, .39, .66)
    } else if (phase === 'finished' && previous === 'racing' && !resuming) {
      hit(780, 1580, .39, .65)
      hit(1580, 1580, .29, .72, .16)
    }
    if ((phase === 'racing' || phase === 'replay') && previous === phase && !resuming) {
      if (p.gear !== gear) {
        hit(165, 48, .42, .22)
        hit(2000, 0, .41, .115)
        if (p.gear > gear) hit(5200, 0, .26, .41, .035)
      }
      if (p.throttle < .42 && throttle >= .42 && p.rpm > 4750) {
        const heat = (p.rpm - 4750) / 2850
        hit(2150 + 1400 * heat, 0, .25 + .22 * heat, .16)
        hit(120 + 40 * heat, 43, .3, .25, .055)
        hit(1250, 0, .29, .12, .065 + .08 * Math.random())
      }
      if (p.impact > impact + .09) {
        hit(116, 31, .87 * p.impact, .48)
        hit(3200, 0, p.impact, .36)
        hit(570, 0, .78 * p.impact, .46, .06)
      }
    }
    previous = phase
    light = tick
    gear = p.gear
    impact = p.impact
    throttle = p.throttle

    const hood = view === 2, cockpit = view === 3, speed = p.speed
    // Inside, glass damps the high spray while the gearbox and chassis carry.
    set(cabin.frequency, cockpit ? 2700 : 19000, .055)
    set(body.gain, cockpit ? 6 : 4.5)
    const flutter = .48 * Math.sin(now * 16.9) + .32 * Math.sin(now * 7.7) + .2 * Math.sin(now * 31)
    const rpm = p.rpm + (19 + 14 * throttle) * flutter
    const limiter = Math.max(0, (p.rpm - 7330) / 270) * (.35 + .35 * Math.sin(now * 73))
    const load = p.shiftTime > 0 ? .05 : throttle * (1 - limiter)
    const low = Math.min(1, Math.max(0, (2650 - rpm) / 1100))
    const high = Math.min(1, Math.max(0, (rpm - 3350) / 1550))
    const level = (.225 + .06 * low + .36 * load + .115 * rpm / 7600) * (view === 1 ? .86 : 1)
    set(pipe.frequency, (840 + 2100 * load + .24 * rpm) * (hood ? 1.3 : 1) * (wet ? .78 : 1))
    for (let i = 0; i < bands.length; i++) {
      const weight = i === 0 ? low : i === 2 ? high : 1 - low - high
      set(bands[i].rate, rpm / bands[i].rpm, .022)
      set(bands[i].level, level * Math.sqrt(weight))
    }
    set(boost.level, load * rpm / 7600 * (cockpit ? .3 : hood ? .24 : .13), .09)
    set(whine.frequency, 45 + speed * (gear < 0 ? 44 : 23))
    set(gearbox.gain, Math.min(1, speed / 12) * (gear < 0 ? .047 : cockpit ? .037 : hood ? .025 : .012))
    set(wind.level, Math.min(1, (speed / 52) ** 1.6) * (cockpit ? .37 : hood ? .77 : .58))
    set(rumble.level, contact * ((cockpit ? .33 : .23) + .004 * speed + .15 * p.offroad + .12 * p.slip))
    set(gravel.rate, (.46 + .019 * speed) * (wet ? .78 : 1))
    set(gravel.level, contact * (.36 + .39 * p.offroad + .25 * p.slip) * (wet ? .6 : 1))
    set(tyres.frequency, (650 + 12 * speed + 310 * (p.handbrake ?? 0)) * (wet ? .7 : 1))
    set(slide.level, contact * (.07 + .5 * p.slip + .12 * p.brake) * (wet ? .67 : 1))

    for (let i = 0; i < rivals.length; i++) {
      const a = rivals[i], car = cars[i + 1]
      const afterFinish = car?.race?.finished ? time - (car.race.finishTime ?? 0) : 0
      if (!car || afterFinish >= 2) {
        set(a.level, 0)
        continue
      }
      const dx = car.x - p.x, dz = car.z - p.z, d = Math.hypot(dx, dz, 2)
      const closing = (dx * (p.vx - car.vx) + dz * (p.vz - car.vz)) / d
      set(a.rate, car.rpm / 3000 * (1 + closing / 343))
      set(a.pan, (dx * Math.cos(p.yaw) + dz * Math.sin(p.yaw)) / d)
      set(a.tone, 600 + 2600 / (1 + d * .09))
      const fade = Math.min(1, 2 - afterFinish)
      set(a.level, fade * (.16 + .16 * car.throttle) / (1 + (d / 6) ** 2))
    }
  }
  return { drive, intercom, stopSpeech, stopThunder, fade(level, smooth = .02) { set(master.gain, level, smooth) } }
}

export function createAudio() {
  let ctx, mix, timer, finishedAt, audible = false, disposed = false
  function wake() {
    if (disposed || !globalThis.AudioContext) return
    if (!ctx) {
      try {
        ctx = new AudioContext({ latencyHint: 'interactive' })
        mix = raceMix(ctx)
        document.addEventListener('visibilitychange', visibility)
      } catch (error) {
        console.warn('Race audio unavailable', error)
        dispose()
        return
      }
    }
    if (ctx.state !== 'running') ctx.resume().catch(() => {})
  }
  function silence() {
    audible = false
    mix.stopSpeech()
    mix.stopThunder()
    mix.fade(0)
    clearTimeout(timer)
    timer = setTimeout(() => {
      timer = undefined
      ctx.suspend().catch(() => {})
    }, 480)
  }
  function visibility() {
    if (document.hidden) silence()
  }
  function update(game) {
    if (!ctx || disposed) return
    mix.intercom(game)
    const finished = game.phase === 'finished'
    if (document.hidden || game.muted || !game.player || game.phase === 'paused' || game.phase === 'menu' ||
        (finished && (!audible || (finishedAt !== undefined && ctx.currentTime - finishedAt > 1.8)))) {
      if (audible || (!timer && ctx.state === 'running')) silence()
      return
    }
    if (!audible || (!finished && finishedAt !== undefined)) {
      finishedAt = undefined
      clearTimeout(timer)
      timer = undefined
      wake()
      mix.fade(.69)
    }
    mix.drive(game, !audible)
    audible = true
    if (finished && finishedAt === undefined) {
      finishedAt = ctx.currentTime
      mix.fade(0, .37)
    }
  }
  function dispose() {
    if (disposed) return
    disposed = true
    clearTimeout(timer)
    if (ctx) {
      document.removeEventListener('visibilitychange', visibility)
      ctx.close().catch(() => {})
    }
  }
  return { wake, update, dispose }
}
