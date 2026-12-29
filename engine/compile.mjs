import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { gunzipSync, gzipSync } from 'node:zlib'
import { fileURLToPath } from 'node:url'

process.chdir(fileURLToPath(new URL('.', import.meta.url)))
const read = path => readFileSync(path, 'utf8')
const slime = (...args) => execFileSync(process.env.SLIME || 'slime', args, {encoding:'utf8'})
if (slime('--version').trim() !== 'slime 0.0.8') throw Error('Ridge Rally needs Slime 0.0.8')

mkdirSync('build', {recursive:true})
const flags = ['--offline', '--lib', '--target', 'web', '--release', '--opt', 'speed', '--out', 'build']
slime('build', '.', '--host-allocator', ...flags)
slime('build', 'shaders', '--emit-shaders', '--emit-glsl-es', ...flags)
slime('build', 'botany.slime', '--host-allocator', ...flags)
const layout = slime('inspect', 'layout', '.', '--type', 'Client', '--target', 'web', '--json')
const bytes = JSON.parse(layout).cpu_size_bytes
const manifest = JSON.parse(read('build/alpine.manifest.json'))
const floats = manifest.uniforms[0].byte_size / 4

// Every shader lists all functions of its stage. Keep those it calls, and
// keep each of them once: a shader becomes a list of numbers in `glsl`.
const glsl = [], programs = {}
function link(source) {
  const parts = source.split(/^(?=struct |\w+ \w+\()/m)
  const names = new Map(parts.map(part => [part.match(/^\w+ (\w+)\(/)?.[1], part]))
  const used = new Set(), visit = part => {
    if (used.has(part)) return
    used.add(part)
    for (const word of part.match(/\w+(?=\()/g)) if (names.has(word)) visit(names.get(word))
  }
  visit(names.get("main"))
  return parts.filter(part => used.has(part) || !/^\w+ \w+\(/.test(part)).map(part => {
    if (!glsl.includes(part)) glsl.push(part)
    return glsl.indexOf(part)
  })
}
for (const entry of manifest.glsl_es.entry_points) {
  const {file, textures, uniform_blocks} = entry
  programs[entry.source_name.replace(/^__module_.*_[0-9]+_/, "")] = {textures,uniform_blocks,code:link(read('build/'+file))}
}

mkdirSync('compiled', {recursive:true})
for (const name of ['botany', 'slimeworld']) {
  const wasm = readFileSync(`build/${name}.wasm`)
  const path = `compiled/${name}.wasm.gz`
  // Leave identical modules alone across different versions of the compressor.
  if (!existsSync(path) || !gunzipSync(readFileSync(path)).equals(wasm))
    writeFileSync(path, gzipSync(wasm, {level:9}))
}
writeFileSync('compiled/graphics.json', JSON.stringify({glsl, programs, floats, bytes}) + '\n')
