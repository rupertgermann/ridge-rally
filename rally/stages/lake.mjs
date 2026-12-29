// Lake Run, in metres. Each cubic is two handles and the next anchor (x, z).
// The timing line splits the downhill straight facing the north summit.
const start = [40, 74]
const bends = [
  [35,58, 32.5,50, 27.5,34],
  [21.25,14, 7,5, -11,5],
  [-29,5, -36,15, -55,15],
  [-80,15, -89,-4, -116,-4],
  [-134,-4, -146,6, -146,24],
  [-146,46, -125,52, -93,54],
  [-73,55.25, -65,63, -65,76],
  [-65,92, -78,98, -103,100],
  [-128,102, -136,112, -136,127],
  [-136,143, -122,150, -100,150],
  [-64,150, -51,131, -45,101],
  [-39,71, -32,62, -17,62],
  [3,62, 7,78, 10,106],
  [13,134, 20,146, 34,146],
  [51,146, 58.75,134, 53.125,116],
  [47.5,98, 45,90, ...start],
]

const stations = [
  // distance, height, slope
  [0,13,-.115], [65,5.8,-.07], [96,4.1,0], [133,5.5,.04],
  [170,8,.125], [220,14,.04], [265,13.3,-.025], [290,13.8,0],
  [325,12.8,0], [347,14.5,.13], [413,24,.13], [433,25.8,0],
  [470,22.4,0], [500,24,.01], [530,22.3,-.108], [582,16.2,-.064],
  [603,14.6,-.11], [642,10.6,0], [691,15.1,.13], [739,21.5,.06],
  [758,22.1,0], [793,17.95,-.12],
]

export default {
  id: 'lake', name: 'Lake Run', start, bends, stations,
  // Short launch off the high meadow, with a clear downhill landing.
  crests: [[505,1,12]],
  verge(s,offset) {
    // Preserve the jetty and the shared verge between two opposing hairpins.
    const gap = offset<0 ? Math.min(Math.abs(s-365),Math.abs(s-599)) : Math.abs(s-90)
    const t = Math.max(0,Math.min(1,(gap-6)/26))
    return 12+4*t*t*(3-2*t)
  },
}
