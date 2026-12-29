// The gate looks north through the gap between the bluff and the east bench.
const start = [155,-72]
const bends = [
  [155,-92, 155,-111, 155,-131],
  // Sweep around the ridge and out onto the lakeside shelf.
  [155,-153, 140,-168, 117,-168],
  [95,-168, 81,-153, 81,-134],
  [81,-115, 86,-97, 86,-78],
  // Cut under the tower, then link the two opposing hairpins.
  [86,-67.5, 94.5,-59, 105,-59],
  [114.4,-59, 122,-51.4, 122,-42],
  [122,-32.6, 114.4,-25, 105,-25],
  [93,-25, 86,-19, 74,-19],
  [64.6,-19, 57,-11.4, 57,-2],
  [57,7.4, 64.6,15, 74,15],
  // Climb out of the basin and line up with the canyon.
  [90,15, 100,8, 117,8],
  [139,8, 155,-6, 155,-27],
  [155,-42, 155,-57, ...start],
]

export default {
  id: 'sun', name: 'Sunsteppe', halfWidth: 6.5,
  start, bends,
  stations: [
    // A gentle run-up and four-metre rounded lip feed the downhill landing.
    // The road flattens well before the first left around the ridge.
    [0,9.2,0], [16,9.45,.065], [23,9.9,.065], [27,9.63,-.2],
    [32,8.63,-.2], [40,7.8,-.02], [62,7.6,-.01], [96,7.3,0], [147,10.3,0],
    [179,7.7,-.12], [208,5.5,0], [226,6.6,.12], [264,11,.06],
    [293,12.1,0], [319,10.2,-.13], [351,5.6,-.13], [378,3.8,0],
    [397,4.2,0], [439,3.2,0], [462,4,.09], [500,7.7,.06],
  ],
  // A second, smaller rise on the shelf facing the lake.
  crests: [[188,.84,10]],
}
