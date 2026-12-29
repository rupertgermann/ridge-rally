import { createWorld } from './world.mjs'
import { createSession, liveries, step } from './session.mjs'
import { createControls, drawTouch } from './controls.mjs'
import { createCamera } from './camera.mjs'
import { createAudio } from './audio.mjs'
import { drawHud, paceCall } from './hud.mjs'
import { drawMenu } from './menu.mjs'
import { createPlayback } from './playback.mjs'
import { createCup } from './cup.mjs'
import { drawWindscreen } from './windscreen.mjs'
import { shiftGear } from './physics.mjs'

const view = document.querySelector('#view')
const canvas = document.querySelector('#hud')
const output = document.querySelector('output')
const ctx = canvas.getContext('2d')
function fail(error) {
  console.error(error)
  output.hidden = false
  output.textContent = error.message || String(error)
}

function progress(label, value) {
  output.querySelector('small').textContent = label
  output.querySelector('progress').value = value
  return new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
}

// Read the WebGL frame before the browser presents it. Keep the rain on
// the glass, but leave the replay buttons and speed readout out of the shot.
function savePhoto(game) {
  const photo = document.createElement('canvas')
  photo.width = view.width
  photo.height = view.height
  const ctx = photo.getContext('2d',{alpha:false})
  ctx.drawImage(view,0,0)
  drawWindscreen(ctx,photo.width,photo.height,game)
  const name = 'Ridge Rally - '+game.track.name+' - '+game.time.toFixed(3)+'s.jpg'
  photo.toBlob(blob => {
    if (!blob) return
    const link = document.createElement('a')
    link.download = name
    link.href = URL.createObjectURL(blob)
    link.click()
    setTimeout(() => URL.revokeObjectURL(link.href),30000)
  },'image/jpeg',.96)
}

async function launch() {
  const world = await createWorld(view, liveries, progress)
  const {game:g,start,tick,recover,select,replay,classify} = createSession(world)
  const controls = createControls(canvas,g)
  const camera = createCamera()
  const audio = createAudio()
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)')
  let zones = [], lag = 0, last = 0, beforePause = ''
  let playback, scrub, orbitDrag, staticFrame, loading = false, menuFrame = 0
  let dragged = false, startWhenReady
  let notice = '', until = 0
  const prefs = {
    quality:['auto','high','low'], difficulty:['rookie','club','pro'], muted:[false,true],
    course:['lake','frost','sun'], weather:['sunrise','sunset','storm','night'],
    codriver:[true,false], manual:[false,true], guide:[false,true],
  }
  g.course = 'lake'
  g.codriver = true
  g.manual = false
  g.guide = false
  for (const [key,options] of Object.entries(prefs)) {
    try {
      const value = JSON.parse(localStorage.getItem('ridge-rally:'+key))
      if (options.includes(value)) g[key] = value
    } catch { /* A private session can run without preferences. */ }
  }

  select(g.course,g.weather)

  // Paint a transition before Slime grades the road and re-plants trees.
  function changeStage(stage,cup=null,keepFocus=false) {
    function mount() {
      const {selection,hover} = g
      select(stage.course,stage.weather,cup)
      if (keepFocus) Object.assign(g,{selection,hover})
      camera.reset()
      canvas.style.cursor = 'default'
      loading = false
      lag = menuFrame = last = 0
      if (startWhenReady) {
        const action = startWhenReady
        startWhenReady = null
        act(action)
      }
    }
    if (g.track.id===stage.course) return mount()
    loading = true
    canvas.style.cursor = 'wait'
    requestAnimationFrame(() => requestAnimationFrame(mount))
  }
  function adjust(key,dir=1) {
    const values = prefs[key]
    g[key] = values[(values.indexOf(g[key])+dir+values.length)%values.length]
    try { localStorage.setItem('ridge-rally:'+key,JSON.stringify(g[key])) } catch {}
    if (key==='muted' && !g.muted) audio.wake()
    // The pending mount reads the latest selections. Rapid stage changes
    // need only one terrain rebuild, even if the driver already hit Enter.
    if (!loading && (key==='course' || key==='weather')) changeStage(g,null,true)
    notice = key==='muted' ? g.muted?'Sound off':'Sound on'
      : key==='codriver' ? g.codriver?'Co-driver on':'Co-driver off'
      : key==='guide' ? g.guide?'Racing line on':'Racing line off'
      : key==='manual' ? g.manual?'Manual · Z −  X +':'Automatic'
      : key+' · '+g[key]
    until = g.phase==='racing'||g.phase==='countdown'||g.phase==='menu' && ['manual','guide'].includes(key)
      ? performance.now()+1300 : 0
  }
  function act(action) {
    if (!action || (loading && g.phase!=='menu')) return
    if (loading && action==='pause') startWhenReady = null
    if (['mute','quality','codriver'].includes(action)) return adjust(action==='mute'?'muted':action)
    if (g.classifying) return
    if (playback) {
      if (action==='exit') {
        playback.restore()
        playback = scrub = orbitDrag = null
        zones = []
        g.hover = -1
        last = 0
      } else playback.act(action)
      return
    }
    if (action==='replay' && g.replayReady && ['paused','finished'].includes(g.phase)) {
      playback = createPlayback(g,replay,world,savePhoto)
      staticFrame = null
      zones = []
      g.hover = -1
      last = 0
      return
    }
    if (action==='confirm') return act(zones[g.hover>=0 ? g.hover : g.selection]?.action)
    if (loading && ['start','time','cup'].includes(action)) {
      startWhenReady = action
      return
    }
    if (action==='restart' && g.cup && g.phase==='finished') return
    if (['start','time','restart','menu','cup','advance'].includes(action)) {
      controls.clear(true)
      until=0
      if (action==='cup') {
        const opening = g.cup?.stages[0] ?? g
        const cup = createCup(opening.course,opening.weather,liveries)
        changeStage(cup.current,cup)
      } else if (action==='advance' && g.cup?.next) {
        g.cup.round++
        changeStage(g.cup.current,g.cup)
      } else if (action==='menu' && g.cup) changeStage(g.cup.stages[0])
      else if (action==='restart') start(g.mode,g.cup)
      else start(action==='start'?'race':action)
      camera.reset()
      lag=0
      menuFrame=last=0
    } else if (action==='pause' && ['countdown','racing'].includes(g.phase)) {
      beforePause = g.phase
      g.phase = 'paused'
      controls.clear(true)
      g.selection = 0
      g.hover = -1
      audio.update(g,0)
    } else if (action==='resume' && g.phase==='paused') {
      g.phase = beforePause
      g.hover = -1
      last = 0
    } else if (action==='reset') {
      recover()
      camera.reset()
    } else if (action==='shiftUp' || action==='shiftDown') {
      if (g.manual && !g.player.race.hold) shiftGear(g.player,action==='shiftUp'?1:-1)
    } else if (action==='hide') {
      g.hideHud = !g.hideHud
    } else if (action==='camera') {
      g.view = (g.view+1)%4
      camera.reset()
      notice = ['Chase','Far chase','Bonnet','Cockpit'][g.view]
      until = performance.now()+1150
    } else if (action in prefs) adjust(action)
    else if (zones.length && ['up','down','left','right'].includes(action)) {
      if (g.hover>=0) g.selection = g.hover
      const dir = action==='up'||action==='left' ? -1 : 1
      const horizontal = action==='left'||action==='right'
      if (horizontal && (g.phase==='menu'||g.phase==='paused')) {
        const key = zones[g.selection]?.action
        if (key==='mute') adjust('muted')
        else adjust(key in prefs ? key : g.phase==='menu'?'difficulty':'quality',dir)
      }
      else g.selection = (g.selection+dir+zones.length)%zones.length
      g.hover = -1
    }
  }

  const hit = e => zones.findIndex(({x,y,w,h}) =>
    e.clientX>=x && e.clientX<x+w && e.clientY>=y && e.clientY<y+h)
  canvas.addEventListener('pointerdown', e => {
    if (!e.isPrimary || e.button!==0) return
    dragged = false
    const zone = zones[hit(e)]
    if (playback && zone?.action==='seek') {
      scrub = zone
      canvas.setPointerCapture(e.pointerId)
      playback.scrub((e.clientX-scrub.x)/scrub.w)
    } else if (playback && (!zone || zone.action==='show')) {
      orbitDrag = {x:e.clientX,y:e.clientY}
      canvas.setPointerCapture(e.pointerId)
    }
  })
  canvas.addEventListener('lostpointercapture', e => {
    if (e.isPrimary) orbitDrag = scrub = null
  })
  canvas.addEventListener('wheel', e => {
    if (!playback || e.ctrlKey || e.metaKey) return
    e.preventDefault()
    const zoom = e.deltaY * (e.deltaMode ? .04 : .0018)
    playback.frameShot(0,0,Math.max(-.22,Math.min(.22,zoom)))
  },{passive:false})
  canvas.addEventListener('pointermove', e => {
    if (loading || !e.isPrimary) return
    if (orbitDrag) {
      const dx = e.clientX-orbitDrag.x, dy = e.clientY-orbitDrag.y
      if (!dragged && Math.abs(dx)+Math.abs(dy)<4) return
      playback.frameShot(dx/innerWidth,dy/innerHeight)
      orbitDrag = {x:e.clientX,y:e.clientY}
      dragged = true
      canvas.style.cursor = 'grabbing'
      return
    }
    if (scrub) {
      dragged = true
      playback.scrub((e.clientX-scrub.x)/scrub.w)
    }
    g.hover = hit(e)
    canvas.style.cursor = g.hover<0 ? playback?'grab':zones.length?'default':'none' : 'pointer'
  })
  canvas.addEventListener('pointerleave', () => {g.hover=-1})
  canvas.addEventListener('click', e => {
    if ((loading && g.phase!=='menu') || dragged) return
    const zone = zones[hit(e)]
    if (zone?.action==='course' && e.clientX < zone.x + zone.w*.15) adjust('course',-1)
    else act(zone?.action)
    g.hover = -1
  })
  function wake() { if (!g.muted) audio.wake() }
  window.addEventListener('pointerdown',wake)
  window.addEventListener('keydown',wake)
  window.addEventListener('blur', () => act('pause'))
  document.addEventListener('visibilitychange', () => { if (document.hidden) act('pause') })
  view.addEventListener('webglcontextlost', e => {
    e.preventDefault()
    act('pause')
    fail(Error('Graphics interrupted. Restoring the valley…'))
  })
  view.addEventListener('webglcontextrestored', () => location.reload())

  function animate(now) {
    if (view.getContext('webgl2').isContextLost()) return
    const dt = last ? Math.max(0,Math.min(.125,(now-last)/1000)) : 0
    last = now
    const width = g.width = innerWidth, height = g.height = innerHeight
    g.reducedMotion = reducedMotion.matches
    if (width<16 || height<16) return requestAnimationFrame(animate)
    const ratio = Math.min(2,devicePixelRatio)
    if (canvas.width!==Math.round(width*ratio) || canvas.height!==Math.round(height*ratio)) {
      canvas.width = Math.round(width*ratio)
      canvas.height = Math.round(height*ratio)
      ctx.setTransform(ratio,0,0,ratio,0,0)
    }
    const phase = playback?'replay':g.phase
    for (const action of controls.consume(phase)) {
      act(action)
      if ((playback?'replay':g.phase)!==phase) break
    }
    g.touch = controls.touch
    if (g.touch) g.manual = false
    const previous = g.phase
    if (!playback && g.phase!=='paused' && g.phase!=='finished') {
      g.now += dt
      lag += dt
      while (lag>=step) {
        const input = controls.sample()
        input.manual = g.manual
        tick(input)
        lag -= step
      }
      world.effects.update(g.field,g.track,dt)
    }
    if (g.classifying) classify()
    controls.feedback()
    g.call = paceCall(g)
    let display = g
    if (playback) {
      display = playback.update(dt)
      audio.update(display,dt)
    } else {
      const freeze = g.phase==='paused' || g.phase==='finished'
      const frame = freeze ? [g.phase,width,height,ratio,g.quality,g.view,g.reducedMotion].join('/') : null
      if (freeze ? frame!==staticFrame : g.phase!=='menu' || now-menuFrame>=32 || !menuFrame) {
        const cam = camera.update(g,dt,controls.lookBack)
        world.draw(g,cam,dt)
        if (g.phase==='menu') menuFrame = now
      }
      staticFrame = frame
      audio.update(g,dt)
    }
    ctx.clearRect(0,0,width,height)
    if (display.camera?.cockpit && display.weather==='storm') drawWindscreen(ctx,width,height,display)
    if (playback) {
      zones = playback.draw(ctx,width,height,g.hover)
    } else if (g.phase==='racing' || g.phase==='countdown') {
      if (zones.length) canvas.style.cursor='none'
      zones = []
      const {missed,wrongWay,hold} = g.player.race
      if (!g.hideHud || g.phase==='countdown' || g.time<1.1 || missed || wrongWay || hold>0) drawHud(ctx,width,height,g)
      drawTouch(ctx,width,height,g)
    } else {
      if (!zones.length || previous!==g.phase) canvas.style.cursor='default'
      zones = drawMenu(ctx,width,height,g)
      if (g.selection>=zones.length) g.selection=0
      if (g.hover>=zones.length) g.hover=-1
    }
    if (loading) {
      ctx.save()
      ctx.fillStyle = '#0b1116a6'
      ctx.fillRect(0,0,width,height)
      ctx.font = 'italic 900 19px "Arial Black",Arial,sans-serif'
      ctx.fillStyle = '#fffae9'
      ctx.textAlign = 'center'
      ctx.fillText('PREPARING STAGE…',width/2,height/2)
      ctx.restore()
    }
    if (now<until && (g.phase==='racing'||g.phase==='countdown'||g.phase==='menu')) {
      ctx.save()
      ctx.fillStyle = '#101518d9'
      ctx.fillRect(width/2-82,height*.72,164,32)
      ctx.fillStyle = '#fffae9'
      ctx.font = 'bold 13px Arial,sans-serif'
      ctx.textAlign = 'center'
      ctx.fillText(notice.toUpperCase(),width/2,height*.72+21)
      ctx.restore()
    }
    output.hidden = true
    requestAnimationFrame(animate)
  }
  requestAnimationFrame(animate)
}
window.addEventListener('error', e => fail(e.error||Error(e.message)))
launch().catch(fail)
