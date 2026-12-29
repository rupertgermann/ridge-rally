import { build } from 'esbuild'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { lampSource } from './rally/lamps.mjs'

process.chdir(fileURLToPath(new URL('.', import.meta.url)))
const read = path => readFileSync(path, 'utf8')
const output = 'dist/rally.html'
const {glsl, programs, floats, bytes} = JSON.parse(read('engine/compiled/graphics.json'))

function embed(id) {
  const data = readFileSync(`engine/compiled/${id}.wasm.gz`).toString('base64')
  return `<script id="${id}" type="application/wasm">${data}</script>`
}

// Slime emits a separate lamplight function for vertex and fragment stages.
// Route both through the same headlight model as the cars, road and spray.
let lights = 0
for (const [i,part] of glsl.entries()) {
  const signature = part.match(/^vec3 \w+_lamplight_\w+\(vec3 (\w+)\) \{/)
  if (!signature) continue
  const frame = part.match(/(\w+\.)lantern;/)[1]
  glsl[i] = lampSource(frame) + '\n' + signature[0] + ' return headlights('+signature[1]+'); }\n'
  lights++
}
if (lights!==2) throw Error('Expected both Slime 0.0.8 lamplight stages')
const {outputFiles} = await build({
  entryPoints: ['rally/game.mjs'], bundle:true, write:false, format:'esm',
  target:'es2022', minify:false, legalComments:'inline',
})
const result = [
  read('rally/page.html'), embed('botany'), embed('slimeworld'),
  `<script id="manifest" type="application/json">${JSON.stringify({glsl,programs,floats,bytes})}</script>`,
  '<script type="module">', outputFiles[0].text, '</script></body></html>',
].join('\n')
mkdirSync('dist', {recursive:true})
writeFileSync(output, result)
console.log(output, Buffer.byteLength(result), 'bytes')
