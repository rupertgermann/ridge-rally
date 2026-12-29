import { mesh } from './mesh.mjs'

const paint = color => ({ color, material: 'paint' })
const lamp = color => ({ color, material: 'lamp' })
const ink = '#111a22', black = '#090e13', trim = '#29333b'
const glass = { color: '#132432', material: 'glass' }
const alloy = { color: '#b7bdc0', material: 'metal' }
const steel = { color: '#51575e', material: 'metal' }
const rubber = { color: '#191b20', material: 'rubber' }
const brake = { color: '#e41b0f', material: 'brake' }
const yellow = paint('#ffbb1b')
const white = paint('#fff9e7')
const sides = [-1, 1]

function cockpit(b, bezel, body) {
  const cage = '#91999c', fabric = '#282d34'
  const bar = (a,c) => b.tube(a,c,.025,cage,6)
  // Keep the backs of the painted panels out of sight through the glass.
  b.box([0,.824,.43],[1.516,.064,2.7],black)
  b.box([0,1.435,.523],[1.223,.028,1.455],ink)
  b.box([0,.929,-.643],[1.448,.12,.43],fabric)
  b.box([0,.905,1.515],[1.433,.068,.518],ink)
  b.box([0,1.327,-.324],[.229,.059,.046],black)
  b.box([0,1.38,-.31],[.018,.103,.015],ink)
  bar([-.56,1.396,.541],[.56,1.396,.541])
  bar([-.6,1.187,.541],[.6,1.187,.541])
  for (const s of sides) {
    b.box([s*.727,.886,.455],[.078,.151,2.594],ink)
    const top = [s*.56,1.396,.541], front = [s*.57,1.396,-.179]
    bar([s*.672,.91,-.764],front)
    bar(front,top)
    bar(top,[s*.666,.855,.541])
    bar(top,[s*.615,.885,1.557])
    bar([s*.6,1.187,.541],[-s*.615,.885,1.557])

    // Bucket seat, suit and harness. The co-driver sits slightly further back.
    const x = .351*s, z = s<0 ? 0 : .06
    bezel(x,.985,.329+z,.467,.36,.158,.062,black)
    bezel(x,1.2,.338+z,.291,.259,.126,.055,fabric)
    bezel(x,.98,.199+z,.381,.258,.233,.061,fabric)
    for (const hand of sides) {
      b.box([x+.098*hand,1.03,-.034+z],[.051,.174,.02],body,0,0,-.17*hand)
      b.tube([x+.159*hand,1.042,z],[x+.175*hand,.908,z-.156],.065,fabric,7)
      b.tube([x+.175*hand,.908,z-.156],[x+.139*hand,1.018,z-.316],.053,fabric,7)
      b.box([x+.139*hand,1.018,z-.316],[.073,.092,.084],body,0,.24)
    }

    // Helmet rings narrow under the chin. Only front segments form the visor.
    const rings = [[1.06,.68,-.042],[1.092,.875,-.037],[1.176,1,0],[1.255,.995,0],
      [1.27,.98,0],[1.324,.82,0],[1.361,.51,0],[1.375,0,0]]
    const shell = '#e9e7d7'
    function profile(angle) {
      const front = Math.cos(angle)
      return rings.map(([h,r,chin]) => [x+.137*r*Math.sin(angle),h-chin*(1-front)*.6,z+.044-.161*r*front+chin])
    }
    let prev = profile(-Math.PI)
    for (let i=-6; i<6; i++) {
      const next = profile((i+1)*Math.PI/6)
      const visor = i>=-3 && i<3 ? '#081422' : shell
      const colors = [ink,shell,visor,s<0 ? yellow : body,shell,shell,shell]
      for (let j=0;j<colors.length;j++) b.quad(prev[j],next[j],next[j+1],prev[j+1],colors[j])
      prev = next
    }
    b.tube([x+s*.131,1.219,z+.031],[x+s*.141,1.219,z+.031],.025,ink,8)
    b.box([x,1.119,z-.13],[.083,.019,.016],ink,0,-.083)
  }
  // Steering wheel and co-driver's pace notes.
  const rim = (angle,r) => [-.351+r*Math.cos(angle),1.008+r*Math.sin(angle),-.31-.038*Math.sin(angle)]
  for (let i=0;i<16;i++) {
    const a = i*Math.PI/8, c = (i+1)*Math.PI/8
    b.quad(rim(a,.159),rim(c,.159),rim(c,.133),rim(a,.133),black)
  }
  b.box([-.351,.999,-.311],[.283,.034,.039],ink)
  b.box([.351,1.009,-.254],[.247,.184,.023],'#92928e',0,-.467)
}

export function carBody({ paint: base = '#ef481d', accent = '#fff9e7', number = 27 } = {}) {
  const b = mesh(), body = paint(base), stripe = paint(accent)
  const [red,green,blue] = accent.slice(1).match(/../g).map(channel => parseInt(channel,16))
  const lettering = .299*red + .587*green + .114*blue > 128 ? ink : white
  const digits = String(number)

  // Connect two profiles, optionally changing material at each crease.
  function join(a, c, color) {
    for (let i = 1; i < a.length; i++) {
      b.quad(a[i-1], a[i], c[i], c[i-1], Array.isArray(color) ? color[i-1] : color)
    }
  }

  function panel(path, color) {
    for (let i = 2; i < path.length; i++) b.tri(path[0], path[i-1], path[i], color)
  }

  // A stamped rectangular housing seen from the front or the back.
  function bezel(x, y, z, width, height, depth, cut, color) {
    const w = width/2, h = height/2
    const path = [[-w+cut,-h], [w-cut,-h], [w,-h+cut], [w,h-cut], [w-cut,h],
      [-w+cut,h], [-w,h-cut], [-w,-h+cut], [-w+cut,-h]]
    const edge = d => path.map(([u,v]) => [x+u,y+v,z+d])
    const front = edge(0), back = edge(-Math.sign(z)*depth)
    join(front, back, color)
    panel(front.slice(1), color)
    panel(back.slice(1), color)
  }

  // Cut the diagonal stripes into each body panel. This keeps them continuous
  // over the blistered wheel arches without floating decals or depth fighting.
  const bands = [[.327, body], [.406, ink], [.44, yellow], [.638, stripe], [.662, ink]]
  function striped(...path) {
    for (const [height, color] of bands) {
      const lower = [], upper = []
      let p = path.at(-1), u = p[1] - .224*p[2] - height
      for (const q of path) {
        const v = q[1] - .224*q[2] - height
        if ((u < 0) !== (v < 0)) {
          const cross = p.map((a,i) => a + (q[i]-a)*u/(u-v))
          lower.push(cross)
          upper.push(cross)
        }
        if (v < 0) lower.push(q)
        else upper.push(q)
        p = q
        u = v
      }
      panel(lower, color)
      if (!upper.length) return
      path = upper
    }
    panel(path, body)
  }

  function fender(side, center) {
    const outer = [[.51,.22],[.51,.355],[.51,.49],[.51,.63],[.51,.76],[.51,.86],
      [.32,.86],[.15,.86],[0,.86]]
    const perimeter = [...outer, ...outer.slice(0,-1).reverse().map(([z,y]) => [-z,y])]
    let last
    for (const [z,y] of perimeter) {
      const t = Math.atan2(Math.max(0,y-.355), z)
      const point = (x,h,d) => [side*x, h, center+d]
      const arc = (x,r) => point(x, y < .355 ? y : .355+r*Math.sin(t), r*Math.cos(t))
      const row = [arc(.54,.399), arc(.966,.399), arc(.973,.411), arc(.973,.434),
        point(.954, Math.max(.22,y-.044), z*.935), point(.846,y,z)]
      if (y>.4 && Math.abs(z)!==.15) b.tube(arc(.972,.422),arc(.978,.422),.006,steel,6)
      if (last) {
        join(last.slice(0,3),row.slice(0,3),[black,rubber])
        for (let i=2; i<5; i++) striped(last[i],last[i+1],row[i+1],row[i])
      }
      last = row
    }
  }

  // The sill, bumper returns and shoulder share a single belt line.
  b.box([0,.52,0],[1.11,.58,3.83],black)
  b.box([0,.245,0],[1.682,.063,1.56],rubber)
  for (const s of sides) {
    const side = (y,z,x=.846) => [s*x,y,z]
    for (const sign of sides) {
      fender(s, sign*1.29)
      const rim = (z,x) => [side(.22,sign*z,x), side(.86,sign*z,x)]
      const a = rim(1.8,.846), c = rim(1.9,.83), d = rim(1.99,.74)
      striped(a[0], a[1], c[1], c[0])
      striped(c[0], c[1], d[1], d[0])
      b.box(side(.193,sign*1.29+.406,.819), [.237,.23,.015], rubber, 0, -.16)
      b.box(side(.123,sign*1.29+.428,.819), [.173,.019,.009], white, 0, -.16)
    }
    striped(side(.22,-.78), side(.86,-.78), side(.86,.78), side(.22,.78))
    b.box(side(.24,0,.836),[.143,.106,1.58],ink)
    b.box(side(.28,0,.865),[.087,.049,1.56],body)
    b.box(side(.205,0,.898),[.037,.018,1.58],white)
    // Door shut lines, handle and competition plate.
    for (const z of [-.741,.535]) b.box(side(.575,z), [.008,.55,.009], ink)
    b.box(side(.806,.373), [.025,.044,.18], black)
    b.box(side(.816,.373,.862), [.017,.017,.155], steel)
    b.box(side(.571,-.148,.848), [.009,.535,.674], ink)
    b.box(side(.534,-.148,.853), [.009,.441,.651], white)
    b.label('RIDGE RALLY', side(.794,-.148,.86), [0,0,-s*.554], [0,.051,0], white)
    b.label(digits, side(.536,-.148,.862), [0,0,-s*.536], [0,.35,0], black)
    // Rear brake cooling intake, its outer lip and vanes.
    const inlet = (x,z) => [side(.373,z,x),side(.786,z,x),side(.823,z,Math.max(.845,x-.026)),side(.834,z,.84)]
    join(inlet(.854,.56),inlet(.952,.757),[black,body,body])
    join(inlet(.952,.757),inlet(.958,.829),body)
    for (let j=0; j<4; j++) {
      const y = .4+j*.098
      b.quad(side(y,.565,.862), side(y,.756,.958), side(y+.022,.756,.958), side(y+.013,.565,.862), steel)
    }
    b.tri(side(.373,.56,.854),side(.373,.757,.952),side(.373,.829),ink)
  }

  // Crown of the bonnet, cabin rails and hatch shoulder.
  const deck = [[-1.99,.74,.681,.88],[-1.9,.83,.741,.889],[-1.8,.846,.765,.898],
    [-.895,.846,.777,.976],[1.8,.846,.777,.976],[1.9,.83,.776,.976],[1.99,.74,.688,.946]]
  for (const s of sides) {
    let last
    for (const [z,x,w,y] of deck) {
      const row = [[s*x,.86,z],[s*(x-.009),.86+(y-.86)*.58,z],[s*w,y,z]]
      if (last) join(last,row,body)
      last = row
    }
  }
  const hood = ([z,x,w,y]) => [-w,-.431,-.402,-.375,.375,.402,.431,w].map(u=>[u,y,z])
  for (let i=1;i<=3;i++) join(hood(deck[i-1]),hood(deck[i]),[body,ink,yellow,stripe,yellow,ink,body])
  for (let i=5;i<=6;i++) join(hood(deck[i-1]),hood(deck[i]),body)
  b.label('RIDGE',[0,.932,-1.47],[-.653,0,0],[0,.014,.162],lettering)
  for (const s of sides) {
    b.box([s*.557,.939,-1.365],[.199,.023,.469],ink,0,-.086)
    for (let j=0;j<6;j++) b.box([s*.557,.94+.006*j,-1.532+.068*j],[.192,.02,.036],steel,0,-.23)
    b.tube([s*.685,.89,-1.766],[s*.685,.909,-1.766],.026,alloy)
    b.box([s*.685,.912,-1.766],[.009,.008,.075],ink)
  }

  cockpit(b, bezel, body)

  // Window frames and sheet metal tile the same sloping surfaces.
  const height = t => .976 + .479*t
  const width = t => .777 - .152*t
  const frontZ = t => -.895 + .66*t
  const rearZ = t => 1.8 - .521*t
  for (const s of sides) {
    const windowRow = t => {
      const leading = frontZ(t), trailing = rearZ(t)
      const round = t <= .094 || t >= .9 ? .034 : 0
      return [leading, leading+.064+round, leading+.085+round, .424, .512,
        1.555-.444*t-round, 1.576-.444*t-round, trailing].map(z=>[s*width(t),height(t),z])
    }
    const rows = [0,.054,.094,.162,.842,.9,.937,1]
    for (let i=1;i<rows.length;i++) {
      const tint = i===2 || i===6 ? rubber : glass
      const colors = [body,rubber,tint,ink,tint,rubber,body]
      // Glass is rendered separately with backface culling.
      const a = windowRow(rows[i-1]), c = windowRow(rows[i])
      join(s<0 ? a : c,s<0 ? c : a,i===1 || i===7 ? body : colors)
    }
    b.label(digits,[s*(width(.63)+.005),height(.63),.769],[0,0,-s*.346],[-s*.061,.192,0],yellow)
    for (let i=0;i<3;i++) {
      const p = t => [s*(width(t)+.005),height(t),1.609-.478*t+i*.042]
      b.quad(p(.226), p(.748), [s*(width(.748)+.006),height(.748),p(.748)[2]+.021],
        [s*(width(.226)+.006),height(.226),p(.226)[2]+.021],ink)
    }
    b.tube([s*.796,.961,-.658],[s*.961,1.061,-.601],.025,rubber)
    bezel(s*.976,1.079,-.56,.205,.117,.086,.027,body)
    bezel(s*.976,1.079,-.469,.188,.104,.017,.024,ink)
    bezel(s*.976,1.079,-.465,.162,.079,.005,.017,steel)
  }
  for (const s of sides) {
    const zAt = s===-1 ? frontZ : rearZ
    const row = t => {
      const w = width(t), r = w-.046
      return [-w,-r,-r+.021,r-.021,r,w].map(x=>[x,height(t),zAt(t)])
    }
    const rows = [0,.038,.077,.797,.932,.967,1]
    for (let i=1;i<rows.length;i++) {
      const fill = i===2 || i===5 ? ink : i===4 && s<0 ? stripe : glass
      const a = row(rows[i-1]), c = row(rows[i])
      join(s>0 ? a : c,s>0 ? c : a,i===1 || i===6 ? body : [body,ink,fill,ink,body])
    }
  }
  b.label('RIDGE RALLY',[0,1.394,-.329],[-.832,0,0],[0,.046,.064],lettering)
  for (const x of [-.57,.087]) {
    b.tube([x,1.006,-.867],[x+.207,1.055,-.814],.009,black,5)
    b.tube([x+.046,1.048,-.814],[x+.52,1.072,-.782],.012,ink,5)
  }
  b.tube([-.365,1.039,1.747],[.376,1.094,1.687],.012,rubber,5)
  b.tube([.281,1.006,1.782],[-.125,1.063,1.731],.009,black,5)

  // Folded roof edges, air scoop and roof number facing the chase camera.
  const roof = (z,y) => {
    const edge = Math.max(1.455,y-.01)
    return [[-.625,1.455,z],[-.594,edge,z],[-.55,y,z],[.55,y,z],[.594,edge,z],[.625,1.455,z]]
  }
  const rows = [roof(-.235,1.455),roof(-.17,1.485),roof(-.057,1.499),roof(1.116,1.499),roof(1.279,1.455)]
  for (let i=1;i<rows.length;i++) join(rows[i-1],rows[i],[body,ink,stripe,ink,body])
  b.label(digits,[0,1.505,.666],[.754,0,0],[0,0,-.572],lettering)
  const scoop = (z,w,y) => [[-w,1.482,z],[-w+.029,y-.013,z],[-w+.053,y,z],[w-.053,y,z],[w-.029,y-.013,z],[w,1.482,z]]
  const lip = scoop(-.135,.268,1.606)
  join(lip,scoop(.018,.252,1.599),body)
  join(scoop(.018,.252,1.599),scoop(.31,.185,1.49),body)
  panel(lip,body)
  bezel(0,1.547,-.139,.436,.079,.006,.02,ink)
  for (const x of [-.116,0,.116]) b.box([x,1.548,-.143],[.009,.069,.009],trim)
  b.tube([.393,1.492,1.04],[.393,1.533,1.04],.029,rubber)
  b.tube([.393,1.53,1.04],[.393,1.97,1.318],.006,black,5)

  // A two-element wing with swept supports and painted end plates.
  for (const s of sides) {
    const mount = x => [[x,1.381,1.327],[x,1.47,1.263],[x,1.534,1.68],[x,1.48,1.68],[x,1.381,1.327]]
    const edge = x => [[x,1.475,1.407],[x,1.535,1.407],[x,1.591,1.753],[x,1.456,1.753],[x,1.475,1.407]]
    for (const [shape,x,color] of [[mount,.565,ink],[edge,.818,body]]) {
      const a = shape(s*x), c = shape(s*(x+.021))
      panel(a.slice(1),color)
      panel(c.slice(1),color)
      join(a,c,color)
    }
  }
  b.box([0,1.516,1.566],[1.646,.051,.283],body,0,-.106)
  b.box([0,1.544,1.708],[1.652,.038,.033],ink)
  b.box([0,1.491,1.695],[.494,.037,.039],black)
  b.box([0,1.492,1.718],[.47,.018,.008],brake)

  // Wrap the impact strip and valance around the chamfered corners.
  for (const s of sides) {
    const section = (x,z,dx,dz) => {
      const point = (y,d) => [x+dx*d,y,s*(z+dz*d)]
      return [point(.18,.064),point(.221,.066),point(.23,.04),point(.45,.071),
        point(.505,.067),point(.562,.039),point(.578,-.017)]
    }
    const left = [section(-.911,1.772,-1,0),section(-.858,1.875,-.95,.25),
      section(-.82,1.935,-.707,.707),section(-.742,1.987,0,1)]
    const right = left.map(row => row.map(([x,y,z])=>[-x,y,z])).reverse()
    const profile = [...left,...right]
    for (let i=1;i<profile.length;i++) {
      join(profile[i-1],profile[i],[rubber,ink,body,ink,trim,ink])
      b.tri(profile[i-1][0],profile[i][0],[0,.18,s*1.77],rubber)
    }
    for (const row of [profile[0],profile.at(-1)]) join(row,row.map(([x,y,z])=>[x*.86,y,z]),rubber)
    const [z,x,w,top] = s<0 ? deck[0] : deck.at(-1)
    b.quad([-.74,.22,s*1.99],[.74,.22,s*1.99],[.74,.86,s*1.99],[-.74,.86,s*1.99],body)
    const h = .86+(top-.86)*.58
    panel([[-x,.86,z],[x,.86,z],[x-.009,h,z],[w,top,z],[-w,top,z],[-x+.009,h,z]],body)
  }
  bezel(0,.692,-2.004,1.503,.242,.051,.041,ink)
  bezel(0,.693,-2.011,.842,.2,.018,.023,black)
  for (let i=0;i<6;i++) b.box([0,.61+.031*i,-2.016],[.816,.011,.016],trim)
  bezel(0,.333,-2.064,.827,.209,.054,.042,ink)
  for (let i=0;i<7;i++) b.box([0,.262+.022*i,-2.067],[.75,.008,.01],steel)
  for (const s of sides) {
    bezel(s*.596,.693,-2.017,.273,.193,.026,.023,steel)
    bezel(s*.581,.693,-2.023,.211,.157,.01,.018,lamp('#fff6d8'))
    bezel(s*.708,.693,-2.022,.031,.153,.008,.007,lamp('#ff921b'))
    for(let i=0;i<3;i++) b.box([s*(.525+i*.049),.694,-2.026],[.006,.149,.006],alloy)
    bezel(s*.594,.334,-2.065,.228,.151,.049,.028,black)
    for (let i=0;i<3;i++) b.box([s*.594,.291+i*.041,-2.067],[.206,.013,.012],ink)
    for (const i of [0,1]) {
      const x = s*(.112+.221*i), y = .692-.03*i
      b.box([x,.559,-2.069],[.044,.141,.04],steel)
      b.tube([x,y,-2.002],[x,y,-2.103],.108,rubber,20)
      b.tube([x,y,-2.103],[x,y,-2.122],.1,alloy,20)
      b.tube([x,y,-2.122],[x,y,-2.13],.089,i ? lamp('#ffbf36') : lamp('#fff5da'),20)
      b.box([x,y+.045,-2.134],[.095,.01,.006],white)
    }
  }

  // Tail lamp stacks, hatch escutcheon and heat-shielded exhaust.
  bezel(0,.732,2.008,1.516,.264,.058,.043,ink)
  b.label('RIDGE',[0,.757,2.014],[.502,0,0],[0,.088,0],white)
  b.box([0,.662,2.014],[.163,.031,.021],steel)
  for (const s of sides) {
    bezel(s*.54,.737,2.018,.397,.224,.029,.026,black)
    bezel(s*.54,.775,2.024,.369,.113,.015,.017,paint('#850f19'))
    for (let j=0;j<3;j++) {
      const x = s*(.421+.119*j)
      bezel(x,.777,2.031,.106,.083,.01,.009,brake)
      b.box([x,.801,2.034],[.093,.01,.006],lamp('#ff4a26'))
    }
    bezel(s*.416,.675,2.026,.117,.05,.011,.009,alloy)
    bezel(s*.604,.675,2.026,.233,.05,.011,.009,paint('#ff8312'))
    b.box([s*.612,.392,2.056],[.19,.042,.026],ink)
    b.box([s*.612,.394,2.072],[.167,.025,.008],paint('#ae1317'))
  }
  bezel(0,.361,2.068,.474,.177,.045,.02,ink)
  bezel(0,.361,2.074,.44,.144,.011,.012,yellow)
  b.label('RR-'+digits.padStart(3,'0'),[0,.362,2.081],[.376,0,0],[0,.087,0],black,.02)
  bezel(0,.214,2.044,1.413,.132,.179,.038,rubber)
  for (const x of [-.371,-.21,.21,.371]) b.box([x,.194,1.93],[.016,.138,.25],ink,0,-.153)
  b.tube([-.543,.212,1.654],[-.543,.212,2.097],.087,steel,16)
  b.tube([-.543,.212,2.083],[-.543,.212,2.109],.09,alloy,16)
  b.tube([-.543,.212,2.109],[-.543,.212,2.111],.076,black,16)
  return b.finish()
}
