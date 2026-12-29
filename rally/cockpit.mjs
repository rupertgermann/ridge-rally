import { mesh } from './mesh.mjs'
import { setModel } from './graphics.mjs'

const driver = -.29
const basis = new Float32Array(16)

// Shared by the steel surround and the wet-weather windscreen overlay.
export function screenPoint(side,t) {
  return [side*(.725-.126*t),.991+.403*t,-.875+.555*t]
}

function local(car,x,y,z,turn=0) {
  setModel(basis,car)
  return {
    x: car.x + x*basis[0] + y*basis[4] + z*basis[8],
    y: car.y + x*basis[1] + y*basis[5] + z*basis[9],
    z: car.z + x*basis[2] + y*basis[6] + z*basis[10],
    yaw: car.yaw, pitch: car.pitch, roll: car.roll + turn,
  }
}

export function cockpitView(car,aspect,bounce=0,lead=0) {
  const view = local(car,driver,1.235+bounce*.22,.124)
  view.yaw += lead*.18
  view.pitch -= .12
  view.fov = 2*Math.atan(.54*Math.max(1,Math.min(1.36,1.2/aspect)))
  view.cockpit = true
  return view
}

const dark = '#171a20', lining = '#363b43', padding = '#494e56', steel = '#777c80'
const enamel = { material:'paint', color:'#f34413' }
const white = { material:'paint', color:'#fff9e7' }
const metal = { material:'metal', color:'#8f979d' }
const lamp = color => ({material:'lamp',color})
const ivory = lamp('#99a7a5'), orange = lamp('#ff2811'), amber = lamp('#fa770c')
const sides = [-1,1]
const tachY = .9, dialZ = -.588, wheelY = .91, wheelZ = -.387
const rpmAngle = rpm => (rpm/8000-.5)*4.65
const speedAngle = speed => (speed/240-.5)*4.65

// The driver's side of each chamfered housing faces positive Z.
function panel(b,x,y,z,w,h,d,r,color) {
  const a = w*.5, c = h*.5
  const p = [[-a+r,c],[a-r,c],[a,c-r],[a,-c+r],[a-r,-c],[-a+r,-c],[-a,-c+r],[-a,c-r]]
  const point = (i,t) => [x+p[i%8][0],y+p[i%8][1],z-t]
  for(let i=0;i<8;i++) {
    b.quad(point(i,0),point(i+1,0),point(i+1,d),point(i,d),color)
    b.tri([x,y,z],point(i,0),point(i+1,0),color)
  }
}

function bonnet() {
  const b = mesh()
  // The bonnet uses the same seams, centre stripe, vents and pins as the exterior.
  const row = (z,y,w) => [-w,-.431,-.402,-.375,.375,.402,.431,w].map(x=>[x,y,z])
  const a = row(-.895,.976,.777), c = row(-1.99,.88,.681)
  const colors = [enamel,dark,'#ffbb1b',white,'#ffbb1b',dark,enamel]
  for(let i=0;i<colors.length;i++) b.quad(a[i],a[i+1],c[i+1],c[i],colors[i])
  b.label('RIDGE',[0,.932,-1.47],[-.653,0,0],[0,.014,.162],dark)
  for(const s of sides) {
    b.quad(a[s<0?0:7],c[s<0?0:7],[s*.748,.86,-1.99],[s*.846,.86,-.895],enamel)
    b.box([s*.557,.939,-1.365],[.199,.023,.469],dark,0,-.086)
    for(let j=0;j<6;j++) b.box([s*.557,.94+.006*j,-1.532+.068*j],[.192,.02,.036],metal,0,-.23)
    b.tube([s*.685,.89,-1.766],[s*.685,.909,-1.766],.026,metal)
    b.box([s*.685,.912,-1.766],[.009,.008,.075],dark)
  }
  return b.finish()
}

function surround(b) {
  const extend = (s,t,d) => {
    const [x,y,z] = screenPoint(s,t)
    return [x+s*d,y,z]
  }
  for(const s of sides) {
    const side = (a,c,color) => b.quad(extend(s,0,a),extend(s,1,a),extend(s,1,c),extend(s,0,c),color)
    side(0,.019,dark)
    side(.019,.066,enamel)
    side(.066,.084,lining)
    // The cage follows the inside of the A-pillar down to the passenger cell.
    const bottom = [s*.735,.892,-.805], top = [s*.59,1.416,-.227]
    b.tube(bottom,top,.026,enamel,12)
    b.tube(top,[s*.61,1.415,.8],.026,enamel,12)
    for(const t of [.21,.57,.88]) {
      const p = u => bottom.map((v,i)=>v+(top[i]-v)*u)
      b.tube(p(t),p(t+.033),.028,dark,12)
      b.tube(p(t+.008),p(t+.021),.029,steel,12)
    }
    b.box([s*.782,.813,.07],[.125,.34,1.84],lining)
    b.box([s*.784,.978,.07],[.139,.035,1.84],dark)
    b.box([s*.786,.956,.07],[.145,.012,1.84],enamel)
  }
  b.quad(extend(-1,1,.08),extend(1,1,.08),[.7,1.512,-.16],[-.7,1.512,-.16],dark)
  b.box([0,1.492,.248],[1.43,.086,.98],dark)
  b.tube([-.616,1.419,-.258],[.616,1.419,-.258],.027,lining,12)
  b.quad(extend(-1,0,.09),extend(1,0,.09),[.815,.965,-.921],[-.815,.965,-.921],dark)
}

function gauge(b,x,y,r,n,stride) {
  const large = stride===1
  const disc = (z,size,color) => b.tube([x,y,z-.007],[x,y,z],r*size,color,48)
  disc(dialZ-.009,1.084,metal)
  disc(dialZ-.004,1.035,padding)
  disc(dialZ,1,dark)
  const point = (a,d) => [x+Math.sin(a)*r*d,y+Math.cos(a)*r*d,dialZ+.0015]
  for(let i=0;i<=n*5;i++) {
    const a = (i/(n*5)-.5)*4.65, big = i%5===0, w = big ? .022 : .009
    const hot = large && i>=34
    const d = big ? .763 : .862
    b.quad(point(a-w,d),point(a+w,d),point(a+w,.949),point(a-w,.949),hot?orange:ivory)
    if(big) {
      const label = String(i/5*stride)
      const h = r*(large ? .187 : .175)
      b.label(label,point(a,.599),[h*.76*label.length,0,0],[0,h,0],hot?orange:ivory,.025)
    }
  }
  b.label(large?'RPM':'KM/H',[x,y-(large ? .342 : .616)*r,dialZ+.002],[r*.52,0,0],[0,r*.139,0],ivory)
  if(large) b.label('X1000',[x,y-.511*r,dialZ+.002],[r*.56,0,0],[0,r*.081,0],ivory)
  b.tube([x,y,dialZ+.005],[x,y,dialZ+.01],.008,metal,12)
}

function dashboard() {
  const b = mesh()
  surround(b)
  b.tube([driver,.703,-.616],[driver,wheelY,wheelZ],.034,dark,16)
  // Soft cover over a riveted competition dash. The cowl shelters the dials.
  b.box([0,.451,-.731],[1.596,.428,.216],dark)
  b.box([0,.777,-.78],[1.596,.397,.296],lining)
  b.box([0,.778,-.647],[1.597,.363,.094],dark)
  b.box([0,.977,-.809],[1.542,.016,.129],padding)
  for(const s of sides) {
    b.box([s*.418,.986,-.813],[.452,.008,.071],dark)
    for(let i=0;i<10;i++) b.box([s*(.226+.043*i),.992,-.813],[.008,.008,.065],padding)
  }
  b.box([0,.96,-.637],[1.514,.011,.059],enamel)
  panel(b,driver,.883,-.598,.537,.247,.113,.048,padding)
  panel(b,driver,.881,-.593,.511,.229,.02,.041,dark)
  b.box([driver,1.005,-.639],[.445,.012,.162],lining)
  for(const s of sides) for(const t of sides) {
    const x = driver+s*.225,y=.882+t*.08
    b.tube([x,y,-.6],[x,y,-.589],.005,metal,6)
  }
  gauge(b,driver,tachY,.070,8,1)
  gauge(b,driver-.132,.89,.05,4,60)
  panel(b,driver+.13,.897,-.587,.094,.1,.012,.01,lining)
  panel(b,driver+.13,.897,-.584,.087,.094,.01,.009,'#080e13')
  b.label('GEAR',[driver+.13,.931,-.582],[.044,0,0],[0,.01,0],ivory)
  // A row of protected toggles and slatted heater outlets on the centre stack.
  for(const x of [.082,.268]) {
    panel(b,x,.9,-.587,.172,.089,.022,.012,padding)
    panel(b,x,.9,-.584,.164,.081,.013,.01,dark)
    for(let i=0;i<5;i++) b.box([x,.87+.015*i,-.58],[.147,.006,.014],steel,0,-.34)
    b.box([x,.897,-.573],[.017,.061,.012],lining)
  }
  panel(b,.175,.776,-.58,.364,.121,.037,.015,lining)
  for(let i=0;i<6;i++) {
    const x = .037+.055*i
    b.tube([x,.792,-.582],[x,.792,-.572],.018,dark,12)
    b.tube([x,.792,-.571],[x,.811,-.546],.006,metal)
    b.box([x,.811,-.545],[.021,.01,.011],i===0?enamel:steel)
  }
  b.label('RIDGE',[.528,.903,-.597],[.22,0,0],[0,.042,0],white)
  b.box([.528,.867,-.596],[.216,.006,.009],enamel)
  return b.finish()
}

function steering() {
  const b = mesh()
  const at = (a,r,z) => [Math.sin(a)*r,Math.cos(a)*r,z]
  const rim = (a,t) => at(a,.177+.017*Math.cos(t),.02*Math.sin(t))
  const step = Math.PI/40
  for(let i=-40;i<40;i++) {
    const a = i*step
    for(let j=0;j<10;j++) {
      const t = j*Math.PI/5, u = (j+1)*Math.PI/5
      b.quad(rim(a,t),rim(a+step,t),rim(a+step,u),rim(a,u),i===-1||i===0?'#ffc42d':'#47484a')
    }
    for(let j=0;j<2;j++) {
      const start = a+j*step/2
      b.quad(at(start,.16,.006),at(start+.026,.16,.006),at(start+.026,.162,.011),at(start,.162,.011),enamel)
    }
  }
  for(const s of sides) {
    b.quad([s*.038,.026,.004],[s*.17,.037,.004],[s*.17,-.017,.004],[s*.038,-.03,.004],steel)
    b.box([s*.108,.004,.002],[.117,.035,.012],lining)
    b.tube([s*.112,.003,.008],[s*.112,.003,.011],.017,metal,12)
    b.tube([s*.112,.003,.011],[s*.112,.003,.018],.013,s<0?enamel:'#ffcd29',12)
  }
  b.box([0,-.099,0],[.048,.151,.02],steel)
  b.tube([0,0,0],[0,0,.022],.047,dark,28)
  b.tube([0,0,.022],[0,0,.028],.049,metal,28)
  b.tube([0,0,.028],[0,0,.033],.044,lining,28)
  for(let i=0;i<6;i++) b.tube(at(i*Math.PI/3,.038,.033),at(i*Math.PI/3,.038,.037),.004,metal,6)
  b.label('RIDGE',[0,0,.035],[.058,0,0],[0,.015,0],white)
  for(const s of sides) {
    // Cross sections follow the glove from cuff to the four curled fingertips.
    const ring = (x,y,z,w,d) => Array.from({length:11},(_,i)=>{
      const a = i*Math.PI/5
      return [s*(x+w*Math.cos(a)),y,z+d*Math.sin(a)]
    })
    let last = ring(.251,-.179,.197,.068,.066)
    function band(x,y,z,w,d,color) {
      const next = ring(x,y,z,w,d)
      for(let i=0;i<10;i++) b.quad(last[i],last[i+1],next[i+1],next[i],color)
      last = next
    }
    band(.212,-.068,.088,.05,.05,lining)
    band(.209,-.059,.08,.051,.05,white)
    band(.197,-.037,.059,.046,.048,enamel)
    band(.192,-.027,.049,.043,.045,dark)
    band(.188,-.012,.03,.044,.047,enamel)
    band(.185,.008,.023,.043,.045,enamel)
    band(.181,.032,.019,.046,.041,enamel)
    band(.175,.044,.013,.046,.038,white)
    band(.174,.047,.012,.046,.037,dark)
    band(.172,.053,.009,.045,.036,white)
    band(.167,.074,-.005,.037,.033,enamel)
    band(.166,.084,-.014,.026,.024,lining)
    band(.165,.084,-.014,0,0,dark)
    // The thumb lies over the leather while the fingertips wrap behind it.
    b.tube([s*.175,.004,.046],[s*.144,.033,.044],.021,lining,9)
    b.tube([s*.144,.033,.044],[s*.131,.061,.023],.019,enamel,9)
    b.tube([s*.131,.061,.023],[s*.13,.071,.016],.016,lining,9)
    for(let j=0;j<4;j++) {
      const y = .07-j*.021, x = .16+j*.007
      b.tube([s*x,y,-.021],[s*(x-.027),y-.003,-.014],.011,dark,7)
      const px = s*(.165+j*.012)
      b.tube([px,.056,-.004],[px-s*.004,.077,.003],.01,lining,7)
    }
  }
  return b.finish()
}

function needle() {
  const b = mesh()
  b.quad([-.064,-.19,0],[.064,-.19,0],[.018,.92,0],[-.018,.92,0],orange)
  return b.finish()
}

export function createCockpit(gfx) {
  const hood = gfx.upload(bonnet()), dash = gfx.upload(dashboard()), wheel = gfx.upload(steering())
  const pointer = gfx.upload(needle())
  const gears = {}
  for(const n of [-1,0,1,2,3,4,5,6]) {
    const b = mesh()
    b.label(n<0?'R':n===0?'N':String(n),[driver+.13,.887,-.58],[.043,0,0],[0,.055,0],amber,.036)
    gears[n] = gfx.upload(b.finish())
  }
  const lamps = []
  for(let i=0;i<=7;i++) {
    const b = mesh()
    for(let j=0;j<7;j++) {
      const color = j>=i ? '#363b40' : j<3 ? lamp('#20ea8a') : j<5 ? amber : orange
      b.box([driver+(j-3)*.016,.983,-.584],[.012,.008,.007],color)
    }
    lamps.push(gfx.upload(b.finish()))
  }
  return {
    draw(car) {
      gfx.draw(hood,car)
      const cabin = local(car,0,0,0)
      cabin.cockpit = true
      gfx.draw(dash,cabin)
      gfx.draw(gears[car.gear]??gears[0],cabin)
      gfx.draw(lamps[Math.max(0,Math.min(7,Math.floor((car.rpm-3700)/465)))],cabin)
      function dial(x,y,r,turn) {
        const pose = local(car,x,y,dialZ+.004,turn)
        pose.cockpit = true
        pose.scale = r
        gfx.draw(pointer,pose)
      }
      dial(driver,tachY,.07,rpmAngle(car.rpm))
      dial(driver-.132,.89,.05,speedAngle(car.speed*3.6))
      const hub = local(car,driver,wheelY,wheelZ,Math.atan(car.steer*3.4))
      hub.cockpit = true
      gfx.draw(wheel,hub)
    },
  }
}
