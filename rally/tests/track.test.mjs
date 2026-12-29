import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { createTrack } from '../track.mjs'

// Read the playable valley from Slimeworld's terrain mesh, independent of
// the private Client layout or any saves in the browser.
async function valley() {
  const engine = new URL('../../engine/compiled/', import.meta.url)
  const {bytes} = JSON.parse(readFileSync(new URL('graphics.json', engine), 'utf8'))
  const module = gunzipSync(readFileSync(new URL('slimeworld.wasm.gz', engine)))
  const {instance:{exports:wasm}} = await WebAssembly.instantiate(module)
  const alloc = n => wasm.__slime_bump_alloc(n,16)
  const slice = n => {
    const at = alloc(n*4), ref = alloc(8)
    new Uint32Array(wasm.memory.buffer,ref,2).set([at,n])
    return {at,ref}
  }
  const state = alloc(bytes)
  const vertices = slice(385*385*10+1), indices = slice(384*384*6)
  wasm.open_world(state,0,0)
  wasm.geometry(state,1,vertices.ref,indices.ref)
  const mesh = new Float32Array(wasm.memory.buffer,vertices.at,385*385*10+1)
  assert.equal(mesh.at(-1),385*385)
  return (x,z) => mesh[10*((Math.round(z)+192)*385+Math.round(x)+192)+1]
}

const raw = await valley()

for (const [id,maxGrade,maxEarthworks] of [['lake',.20,6],['frost',.24,14],['sun',.24,11]]) {
  const track = createTrack(raw,id)
  const {length,halfWidth} = track

  test(track.name + ': every racing lane projects back to its station, including the timing line', () => {
    for (let s=-40; s<length+2; s+=.75) {
      for (const offset of [-halfWidth,0,halfWidth]) {
        const p=track.at(s,offset)
        const n=track.nearest(p.x,p.z)
        const gap=Math.abs(n.s-p.s)
        assert.ok(n.s>=0 && n.s<length && Math.min(gap,length-gap)<.001)
        assert.ok(Math.abs(n.offset-offset)<.001)
        assert.ok(Math.abs(n.distance-Math.abs(offset))<.001)
        assert.ok(Math.abs(track.height(p.x,p.z)-p.y)<.001)
      }
    }
  })

  test(track.name + ': the grid is straight and the course stays within grade and radius limits', () => {
    const start=track.at(0)
    if (id==='lake') {
      const summit=Math.atan2(-179-start.x,627+start.z)
      assert.ok(Math.abs(start.yaw-summit)<.02)
    }
    for (let s=-42; s<=32; s++) assert.ok(Math.abs(track.at(s).yaw-start.yaw)<.001)
    for (let s=0; s<length; s+=.5) {
      const p=track.at(s), q=track.at(s+.5)
      assert.ok(Math.abs(Math.hypot(q.x-p.x,q.z-p.z)-.5)<.001)
      assert.ok(Math.abs(p.curvature)<1/13)
      assert.ok(Math.abs(p.y-q.y)<.5*maxGrade && p.y>1)
      assert.ok(Math.abs(p.bank)<.1)
    }
  })

  test(track.name + ': wheel contacts follow the rendered dirt and grading preserves distant terrain', () => {
    // engine/src/mesh.slime splits each metre square along its NE–SW diagonal.
    function triangle(x,z) {
      const i=Math.floor(x), j=Math.floor(z), u=x-i, v=z-j
      const a=track.height(i+1,j), b=track.height(i,j+1)
      return u+v<=1 ? u*a+v*b+(1-u-v)*track.height(i,j)
        : (1-v)*a+(1-u)*b+(u+v-1)*track.height(i+1,j+1)
    }
    for (let s=0; s<length; s+=.75) {
      for (const offset of [-5,0,5]) {
        const p=track.at(s,offset)
        assert.ok(Math.abs(triangle(p.x,p.z)-p.y)<.03)
        assert.ok(Math.abs(raw(p.x,p.z)-p.y)<maxEarthworks)
      }
    }
    for (let z=-192; z<=192; z+=8) {
      for (let x=-192; x<=192; x+=8) {
        if (track.nearest(x,z).distance>17) assert.equal(track.height(x,z),raw(x,z))
      }
    }
  })
}
