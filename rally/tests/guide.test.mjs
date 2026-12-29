import test from 'node:test'
import assert from 'node:assert/strict'
import { brakingGuide } from '../road.mjs'
import { createTrack } from '../track.mjs'

test('a corner at the timing line gives advance warning on the previous lap', () => {
  const bend = pitch => brakingGuide({
    length: 240,
    at: s => ({pitch, curvature:s%240<12 ? -1/20 : 0}),
  })
  const {limits,spacing} = bend(0)
  const count = 240/spacing
  const approach = count-5
  assert.ok(Math.abs(limits[0]**2 - 8.6*20) < .001)
  assert.ok(Math.abs(limits[approach]**2 - limits[0]**2 - 2*7.6*30) < .001)
  assert.ok(bend(-.12).limits[approach] < limits[approach])
  assert.deepEqual(limits.slice(count),limits.slice(0,11))
})

test('wet gravel lowers the suggested speed at every marker on all stages', () => {
  for (const id of ['lake','frost','sun']) {
    const track = createTrack(()=>0,id)
    const dry = brakingGuide(track)
    const wet = brakingGuide({...track,wet:1})
    for (let i=0; i*dry.spacing<track.length; i++) {
      const speed = dry.limits[i], s = i*dry.spacing
      assert.ok(wet.limits[i]>0 && wet.limits[i]<speed, id+' at '+s)
      assert.ok(speed**2*Math.abs(track.at(s).curvature) <= 8.601)
    }
  }
})
