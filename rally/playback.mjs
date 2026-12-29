import { createCamera, createOrbit } from './camera.mjs'
import { createDirector } from './director.mjs'
import { onCourse } from './session.mjs'

const rates = [.25,.5,1,2]
const views = ['Director','Chase','Far chase','Bonnet','Cockpit','Orbit']
const orbitView = views.length-2
function clock(seconds, precise=false) {
  const ms = Math.round(seconds*1000)
  const base = Math.floor(ms/60000)+':'+String(Math.floor(ms/1000)%60).padStart(2,'0')
  return precise ? base+'.'+String(ms%1000).padStart(3,'0') : base
}
const ink = '#101518e8', paper = '#fffae9', orange = '#ff5425'
const mint = '#79ffd2', gold = '#ffcf38'

// Show the sampled pose, so scrubbing and single steps need no extra history.
function instruments(ctx,car,x,y,scale,available) {
  const compact = available < 207*scale
  const height = compact ? 129 : 204
  const k = Math.min(scale,available/height)
  if (k<=0) return
  ctx.save()
  ctx.translate(x-224*k,y)
  ctx.scale(k,k)
  ctx.fillStyle = ink
  ctx.fillRect(0,0,224,height)
  function label(value,x,y,color=paper,align='left') {
    ctx.fillStyle = color
    ctx.textAlign = align
    ctx.font = 'bold 12px Arial,sans-serif'
    ctx.fillText(value,x,y)
  }
  function meter(name,y,value,color) {
    label(name,12,y)
    ctx.fillStyle = '#ffffff30'
    ctx.fillRect(94,y-4,75,8)
    ctx.fillStyle = color
    ctx.fillRect(94,y-4,75*value,8)
    label(Math.round(100*value)+'%',212,y,paper,'right')
  }
  label('GEAR  '+(car.gear<0?'R':car.gear),12,16,orange)
  label(Math.round(car.rpm)+' RPM',212,16,car.rpm>6900?gold:paper,'right')
  meter('THROTTLE',40,car.throttle,mint)
  meter('BRAKE',61,car.brake,orange)
  meter('HANDBRAKE',82,car.handbrake,gold)
  const angle = Math.round(car.steer*180/Math.PI)
  label('STEER  '+(angle<0?'L ':angle>0?'R ':'')+Math.abs(angle)+'°',12,109)
  const surface = !car.grounded?'AIRBORNE':car.offroad>.5?'OFF ROAD':'GRAVEL'
  label(surface,212,109,surface==='GRAVEL'?mint:gold,'right')
  if (!compact) {
    ctx.fillStyle = '#ffffff40'
    ctx.fillRect(12,126,200,1)
    label('TRAVEL · MM',12,143)
    label('LEFT',150,143,paper,'right')
    label('RIGHT',212,143,paper,'right')
    label('FRONT',12,165)
    label('REAR',12,186)
    car.wheelTravel.forEach((travel,i) => {
      const mm = Math.round(travel*1000)
      label((mm>0?'+':'')+mm,i%2?212:150,i<2?165:186,mm>0?gold:mint,'right')
    })
  }
  ctx.restore()
}

// All playback writes go into separate poses. The live race, the personal
// best and the active tyres' trails stay frozen until the viewer closes.
export function createPlayback(live,source,world,savePhoto) {
  const {start,end} = source
  const camera = createCamera(), director = createDirector(), orbit = createOrbit()
  const restore = world.effects.suspend()
  const cars = source.sample(start)
  const g = {...live,phase:'replay',cars,player:cars[0],view:-1,phantom:null,hover:-1}
  let playing = true, rate = 2, hidden = false, dirty = true, photo = false, telemetry = false
  let pending = live.phase==='paused' ? Math.max(start,end-18) : start

  function seek(t) {
    pending = Math.min(end,Math.max(start,t))
    dirty = true
  }
  function frameShot(dx=0,dy=0,zoom=0) {
    g.view = orbitView
    orbit.move(dx,dy,zoom)
    dirty = true
  }
  function act(key) {
    if (key==='play') {
      if (g.time>=end && pending===null) { seek(start); playing=true }
      else playing = !playing
    } else if (key==='pause') playing = false
    else if (key==='photo') {
      playing = false
      dirty = photo = true
    }
    else if (key==='right' || key==='left') seek((pending??g.time)+(key==='right'?5:-5))
    else if (key==='up') rate = (rate+1)%rates.length
    else if (key==='down') rate = (rate+rates.length-1)%rates.length
    else if (key==='hide') hidden = !hidden
    else if (key==='telemetry') telemetry = !telemetry
    else if (key==='show') hidden = false
    else if (key==='previousFrame'||key==='nextFrame') {
      playing = false
      seek((pending??g.time)+(key==='nextFrame'?1:-1)/30)
    } else if (key==='closer'||key==='farther') frameShot(0,0,key==='closer'?-.12:.12)
    else if (key==='camera'||key==='orbit') {
      g.view = key==='camera' ? (g.view+2)%views.length-1 : g.view===orbitView ? -1 : orbitView
      director.reset()
      camera.reset()
      dirty = true
    }
  }
  function pose(t,dt) {
    source.sample(t).forEach((next,i) => Object.assign(cars[i],next))
    g.time = t
    g.now = Math.max(0,live.now-(end-t))
    g.field = cars.filter(car => onCourse(car,t))
    world.effects.update(g.field,g.track,dt)
  }
  function update(dt) {
    const {width,height,muted,quality,reducedMotion} = live
    if (g.width!==width || g.height!==height || g.quality!==quality || g.reducedMotion!==reducedMotion) dirty = true
    Object.assign(g,{width,height,quality,muted,reducedMotion})
    let elapsed = 0
    if (pending!==null) {
      // Re-create the recent spray even when landing on a still frame.
      world.effects.reset()
      camera.reset()
      director.reset()
      for (let t=Math.max(start,pending-1.6);t<pending-1/60;t+=1/30) pose(t,1/30)
      pose(pending,1/30)
      pending = null
    } else if (playing) {
      elapsed = Math.min(dt*rates[rate],end-g.time)
      pose(g.time+elapsed,elapsed)
      dirty = true
    }
    if (g.time>=end) playing = false
    if (dirty) {
      const cam = (g.view<0 ? director : g.view===orbitView ? orbit : camera).update(g,elapsed)
      world.draw(g,cam,elapsed)
      if (photo) {
        savePhoto(g)
        photo = false
      }
      dirty = false
    }
    return playing ? g : {...g,phase:'paused'}
  }
  function draw(ctx,w,h,hover) {
    if (hidden) return [{x:0,y:0,w,h,action:'show'}]
    const zones = []
    const wide = w>=730
    const scale = Math.min(1.34, Math.max(.87, Math.min(w/1040,h/640)))
    const pad = Math.max(12, Math.min(48,w*.035))
    const y = h-Math.max(14,h*.04)-42*scale
    const line = y-16*scale
    const extent = w-2*pad
    const small = !wide || h<390
    ctx.save()
    ctx.textBaseline = 'middle'
    function text(value,x,y,size,color=paper,align='left',bold=false) {
      ctx.font = (bold?'italic 900 ':'700 ')+size*scale+'px '+(bold?'"Arial Black", Arial':'Arial')+',sans-serif'
      ctx.textAlign = align
      ctx.fillStyle = color
      ctx.fillText(value,x,y)
    }
    function bar(x,y,width,height,color) {
      ctx.fillStyle = color
      ctx.beginPath()
      ctx.moveTo(x+height*.18,y)
      ctx.lineTo(x+width,y)
      ctx.lineTo(x+width-height*.18,y+height)
      ctx.lineTo(x,y+height)
      ctx.fill()
    }
    const shade = ctx.createLinearGradient(0,line-78*scale,0,h)
    shade.addColorStop(0,'#07111500')
    shade.addColorStop(1,'#071115ed')
    ctx.fillStyle = shade
    ctx.fillRect(0,line-78*scale,w,h-line+78*scale)
    const top = Math.min(42,h*.05)
    const label = g.track.name.toUpperCase()
    const badge = (wide ? 258 : 106)*scale
    bar(pad,top,badge,33*scale,ink)
    bar(pad,top,105*scale,33*scale,orange)
    text('REPLAY',pad+52*scale,top+17*scale,16,ink,'center',true)
    if (wide) text(label,pad+178*scale,top+17*scale,13,paper,'center')
    bar(w-pad-127*scale,top,127*scale,33*scale,ink)
    text(Math.round(g.player.speed*3.6),w-pad-66*scale,top+17*scale,21,paper,'right',true)
    text('KM/H',w-pad-53*scale,top+17*scale,11)
    text(clock(g.time,!playing)+' / '+clock(end),pad,line-20*scale,15)
    text(views[g.view+1].toUpperCase(),w-pad,line-20*scale,14,paper,'right')
    if (!small) {
      const hint = g.view===orbitView ? 'DRAG TO ORBIT     +  −    ZOOM' : '←   →    SEEK 5 SEC     ·     DRAG TO ORBIT'
      text(playing ? hint : hint+'     ·     ,  .    FRAME',w*.5,line-19*scale,11,paper,'center')
    }
    const pos = extent*(g.time-start)/(end-start)
    ctx.fillStyle = '#fffae95c'
    ctx.fillRect(pad,line-2,extent,4)
    ctx.fillStyle = orange
    ctx.fillRect(pad,line-2,pos,4)
    ctx.beginPath()
    ctx.arc(pad+pos,line,(hover===0?8:6)*scale,0,Math.PI*2)
    ctx.fill()
    zones.push({x:pad,y:line-15*scale,w:extent,h:30*scale,action:'seek'})
    const buttons = [
      ['play',playing?'Pause':g.time>=end?'Restart':'Play','Space'],
      ['up',rates[rate]+'×','↑ ↓'],
      ['camera','Camera','C'],
      ['hide','Hide','H'],
      ['photo','Save JPG','F'],
      ['exit','Back','Esc'],
    ]
    const gap = 4*scale
    let x = pad
    for (const [action,label,key] of buttons) {
      const width = small ? (extent-(buttons.length-1)*gap)/buttons.length :
        (action==='play'?152:action==='camera'||action==='photo'?134:112)*scale
      const height = 40*scale
      if (action==='exit') x=w-pad-width
      const active = hover===zones.length
      bar(x,y,width,height,active ? orange : ink)
      const mid = y+height*.5
      if (small) text(action==='photo'?'JPG':label,x+width/2,mid+1,Math.min(13,width/5.5),active?ink:paper,'center')
      else {
        text(key,x+15*scale,mid+1,12,active?ink:orange)
        text(label.toUpperCase(),x+width-16*scale,mid+1,13,active?ink:paper,'right')
      }
      zones.push({x,y,w:width,h:height,action})
      x+=width+gap
    }
    const dataX = w-pad-224*scale
    const active = telemetry || hover===zones.length
    bar(dataX,top,94*scale,33*scale,active?orange:ink)
    text('T',dataX+16*scale,top+17*scale,12,active?ink:orange)
    text('DATA',dataX+57*scale,top+17*scale,13,active?ink:paper,'center')
    zones.push({x:dataX,y:top,w:94*scale,h:33*scale,action:'telemetry'})
    if (telemetry) instruments(ctx,g.player,w-pad,top+37*scale,scale,line-top-77*scale)
    ctx.restore()
    return zones
  }
  return {act,update,draw,restore,frameShot,scrub:fraction=>seek(start+fraction*(end-start))}
}
