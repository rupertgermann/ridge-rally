// Fixed trackside poses, baked into the course mesh alongside the barriers.
const ink = '#151d29', white = '#fcf6db', orange = '#ff6117'
const jackets = ['#1e70bb','#ab2034','#f8be31','#197b67','#f4e3cb','#66529b']
const faces = ['#ca8255','#f2b58b','#85472c','#de9863','#ffcf9f','#ad6642']
const hair = ['#48291f','#c67a38','#19171c','#262125','#573726','#34211c']
const unit = a => a.map(x => x/Math.hypot(...a))
const cross = ([x,y,z],[u,v,w]) => [y*w-z*v,z*u-x*w,x*v-y*u]
const direction = (a,b) => unit(b.map((v,i) => v-a[i]))

function person(b, track, ground, s, side, pose, variant) {
  const winter = track.id === 'frost'
  const marshal = pose === 'radio' || pose === 'marshal'
  const photo = pose === 'photo'
  const jacket = marshal ? orange : photo ? '#f0e2b9' : jackets[variant]
  const sleeves = marshal || photo ? ink : jacket
  const pants = variant%2 ? '#303644' : '#283b51'
  const skin = faces[variant], cap = marshal ? orange : variant%2 ? ink : '#e82b29'
  const scale = [.94,1.04,.99,1.07,.91,1][variant]
  const p = track.at(s,side*(track.halfWidth+2.18))
  const target = track.at(s-(photo ? 17 : 5+variant*1.6))
  const yaw = Math.atan2(p.x-target.x,target.z-p.z)
  const c = Math.cos(yaw)*scale, d = Math.sin(yaw)*scale
  const y0 = ground(p.x,p.z)
  const at = (x,y,z=0) => [p.x+c*x-d*z, y0+scale*y, p.z+d*x+c*z]
  const box = (x,y,z,w,h,l,color,pitch=0,roll=0) =>
    b.box(at(x,y,z),[w*scale,h*scale,l*scale],color,yaw,pitch,roll)
  const tube = (a,m,r,color,n=6) => b.tube(at(...a),at(...m),scale*r,color,n)

  // Each cross section gives height, half-width, depth, forward offset and
  // the colour of the panel above it.
  function loft(rows) {
    const ring = angle => rows.map(([y,w,r,z]) => at(w*Math.sin(angle),y,z+r*Math.cos(angle)))
    let prev = ring(0)
    for (let i=1; i<=8; i++) {
      const row = ring(i*Math.PI/4)
      for (let j=0; j<row.length-1; j++) b.quad(prev[j],row[j],row[j+1],prev[j+1],rows[j][4])
      prev = row
    }
  }

  // Adjacent sleeve panels share a ring bisecting the elbow, so even the
  // raised arms keep a round joint with no caps showing through the fabric.
  function limb(a,joint,end,r1,r2,r3,fabric,cuff) {
    const upper = direction(a,joint), lower = direction(joint,end)
    const axis = unit(cross(upper,lower))
    const bisector = unit(upper.map((x,i) => x+lower[i]))
    function ring(center,along,r) {
      const radial = cross(axis,along)
      return Array.from({length:6}, (_,i) => {
        const co = r*Math.cos(i*Math.PI/3), si = r*Math.sin(i*Math.PI/3)
        return at(...center.map((x,j) => x+co*axis[j]+si*radial[j]))
      })
    }
    let prev = ring(a,upper,r1)
    function connect(next,color) {
      for (let i=0; i<6; i++) {
        const j=(i+1)%6
        b.quad(prev[i],prev[j],next[j],next[i],color)
      }
      prev = next
    }
    connect(ring(joint,bisector,r2),fabric)
    if (cuff) connect(ring(end.map((v,i) => v-.045*lower[i]),lower,r3),fabric)
    connect(ring(end,lower,r3),cuff || fabric)
  }

  for (const sign of [-1,1]) {
    const x = sign*(photo ? .235 : .164), z = sign*(photo ? .16 : .073)
    const [u,,v] = at(x,0,z+.044)
    const h = (ground(u,v)-y0)/scale
    const knee = [sign*.135,.5+h*.5,.055+z*.55]
    limb([sign*.094,.875,0],knee,[x,.075+h,z],.096,.088,.071,pants)
    box(x,.049+h,z+.044,.151,.135,.29,ink)
  }
  const torso = [[.845,.208,.15,0,ink],[.89,.215,.145,0,jacket],[1.04,.19,.132,.007,marshal ? white : jacket],
        [1.102,.196,.14,.012,jacket],[1.318,.229,.148,.018,jacket],[1.406,.217,.11,.015,jacket],
        [1.47,.081,.077,.022,skin],[1.55,.059,.068,.04]]
  loft(torso)
  // Project the zipper and reflective tape onto the jacket's octagonal panels.
  function strip(i,x,width,side,color) {
    function vertex(row,u) {
      const [y,w,r,z] = torso[row]
      return at(u,y,z+side*(r*(1-.4142*Math.abs(u)/w)+.004))
    }
    b.quad(vertex(i,x),vertex(i,x+width),vertex(i+1,x+width),vertex(i+1,x),color)
  }
  for (let i=1; i<=4; i++) {
    strip(i,-.008,.016,1,ink)
    if (marshal && i>=3) for (const side of [-1,1]) {
      strip(i,-.129,.048,side,white)
      strip(i,.081,.048,side,white)
    }
  }
  if (!marshal) {
    tube([0,1.405,.018],[0,1.477,.024],.126,variant%2 ? ink : white,8)
  }

  // Jaw, temples, and a wraparound pair of tinted glasses.
  loft([[1.496,.056,.06,.076,skin],[1.553,.092,.102,.049,skin],
        [1.669,.102,.113,.034,hair[variant]],[1.739,.089,.092,.028,hair[variant]],[1.767,0,0,.022]])
  box(0,1.625,.14,.167,.026,.027,ink,-.09)
  for (const sign of [-1,1]) {
    box(sign*.044,1.619,.145,.07,.044,.024,{color:'#152334',material:'metal'},-.09)
  }
  for (const sign of [-1,1]) tube([sign*.079,1.63,.133],[sign*.103,1.635,.021],.011,ink,4)
  b.tri(at(-.017,1.583,.15),at(.017,1.583,.15),at(0,1.612,.174),skin)
  b.tri(at(-.027,1.557,.155),at(.027,1.557,.155),at(0,1.547,.155),'#69372a')
  if (winter || variant === 5) {
    loft([[1.656,.113,.125,.032,cap],[1.707,.119,.132,.026,white],
          [1.727,.111,.121,.023,cap],[1.785,.073,.082,.007,cap],[1.795,0,0,.004]])
  } else if (marshal || photo || variant%2) {
    loft([[1.666,.11,.119,.028,cap],[1.732,.103,.106,.022,cap],[1.762,.061,.079,.023,cap],[1.762,0,0,0]])
    box(0,1.672,.158,.18,.018,.137,cap,.08)
  } else {
    tube([0,1.685,-.042],[0,1.53,-.093],.075,hair[variant])
    tube([0,1.58,-.095],[.04,1.368,-.15],.046,hair[variant])
  }

  // Elbows and wrists set the silhouette, particularly above the rail.
  for (const sign of [-1,1]) {
    let elbow = [sign*.284,1.094,-.028], wrist = [sign*.244,.831,.083]
    if (photo) {
      elbow = [sign*.26,1.343,.281]
      wrist = sign < 0 ? [-.097,1.586,.24] : [.03,1.545,.446]
    } else if (pose === 'phone') {
      elbow = [sign*.262,1.308,.29]
      wrist = [sign*.103,1.536,.46]
    } else if (pose === 'scarf') {
      elbow = [sign*.357,1.605,.021]
      wrist = [sign*.433,1.881,.105]
    } else if (pose === 'cheer' || (pose === 'fist' && sign > 0)) {
      elbow = [sign*.438,1.567,.07]
      wrist = [sign*(pose==='fist' ? .371 : .521),1.838,.14]
    } else if (pose === 'radio' && sign < 0) {
      elbow = [-.21,1.18,.241]
      wrist = [-.081,1.461,.225]
    } else if (sign > 0) {
      elbow = [.398,1.148,-.02]
      wrist = [.206,1.009,.12]
    }
    limb([sign*.178,1.354,.012],elbow,wrist,.091,.077,.06,sleeves,ink)
    const [x,y,z] = wrist
    const glove = winter ? ink : skin
    tube([x,y-.041,z],[x,y+.077,z+.02],.054,glove)
    box(x-sign*.04,y+.02,z+.039,.045,.052,.04,glove)
  }
  if (pose === 'scarf') {
    const point = (x,h) => at(x,1.842+.33*x*x+h,.097)
    for (let i=-5; i<5; i++) {
      const x = i*.11, u = x+.11
      b.quad(point(x,0),point(u,0),point(u,.115),point(x,.115),i===-4||i===3 ? white : '#f33919')
    }
    for (const sign of [-1,1]) {
      b.quad(point(sign*.55,.115),point(sign*.55,0),at(sign*.55,1.71,.091),at(sign*.67,1.73,.08),'#f33919')
    }
  }
  if (photo) {
    box(0,1.617,.222,.227,.14,.106,ink)
    box(0,1.697,.219,.087,.041,.086,ink)
    const lens = (a,z,r,tint) => tube([0,1.61,a],[0,1.61,z],r,tint,10)
    lens(.267,.594,.073,white)
    lens(.302,.36,.076,ink)
    lens(.481,.506,.077,'#b73b1b')
    lens(.567,.661,.086,ink)
    lens(.661,.665,.069,'#254260')
  }
  if (pose === 'phone') box(0,1.565,.471,.173,.091,.022,ink)
  if (pose === 'radio') {
    box(-.076,1.482,.218,.071,.168,.044,ink)
    tube([-.095,1.56,.214],[-.095,1.692,.214],.006,ink,4)
  }
}

export function addSpectators(b,track,ground) {
  const place = (s,side,pose,variant) => person(b,track,ground,s,side,pose,variant)
  place(4,-1,'radio',3)
  place(6.7,-1,'photo',2)
  place(11.6,-1,'watch',2)
  place(4.5,1,'fist',4)
  place(6.2,1,'phone',1)
  place(8.1,1,'scarf',0)
  place(11.3,1,'marshal',5)

  // Keep the crowds together between chevrons, on the back of the steel rail.
  const groups = track.id === 'frost' ? [[112,-1],[452,1],[641,-1]]
    : track.id === 'sun' ? [[107,1],[279,-1],[290.3,-1]]
    : [[62,1],[349,-1],[745,1]]
  const poses = [['phone','cheer','marshal'],['photo','fist','watch'],['marshal','watch','scarf']]
  groups.forEach(([s,side],i) => {
    poses[i].forEach((pose,j) => place(s+(j-1)*1.13,side,pose,(i*2+j+2)%6))
  })
}
