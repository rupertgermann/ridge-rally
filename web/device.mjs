// Slime's GLSL ES manifest describes the linked uniforms and texture units.
export function renderer(canvas, resources = bundle) {
  const gl = canvas.getContext('webgl2', {alpha:false, depth:false, antialias:false})
  if (!gl) throw Error('Slimeworld needs WebGL 2. Enable hardware acceleration and reopen this page.')
  const {glsl,programs} = resources
  function link(vertex, fragment) {
    const program = gl.createProgram()
    const entries = [programs[vertex], programs[fragment]]
    for (const [i, entry] of entries.entries()) {
      const shader = gl.createShader(i ? gl.FRAGMENT_SHADER : gl.VERTEX_SHADER)
      gl.shaderSource(shader, entry.code.map(part=>glsl[part]).join(''))
      gl.compileShader(shader)
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader))
      gl.attachShader(program, shader)
      gl.deleteShader(shader)
    }
    gl.linkProgram(program)
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program))
    gl.useProgram(program)
    const slots = []
    for (const entry of entries) {
      for (const {name} of entry.uniform_blocks) {
        const index = gl.getUniformBlockIndex(program, name)
        if (index !== gl.INVALID_INDEX) gl.uniformBlockBinding(program, index, 0)
      }
      for (const {name, binding} of entry.textures) {
        gl.uniform1i(gl.getUniformLocation(program,name),binding)
        slots.push(binding)
      }
    }
    return {program,slots}
  }
  const pipelines = [link('caster','cast'), link('scene','shade'), link('screen','sky'), link('screen','finish'), link('scene','firm')]
  // A lens in the water needs a longer program than one in the air.
  const immerse=link('screen','immerse'), drift=link('mote','drop')
  // Each instance number names a row of the bone texture, then a shell or a
  // single hair of that animal.
  const SHELLS = 64, HAIRS = 65536
  const [drape,hide,fur,strand] = [['drape','shadow'],['skin','hide'],['pelt','fur'],['hair','strand']].map(p => link(...p))
  for (const p of [drape,hide,fur,strand]) p.first = gl.getUniformLocation(p.program,'naga_vs_first_instance')
  const uniform = gl.createBuffer()
  gl.bindBufferBase(gl.UNIFORM_BUFFER,0,uniform)
  gl.bufferData(gl.UNIFORM_BUFFER,resources.floats*4,gl.DYNAMIC_DRAW)
  const textures = []
  const T = gl.TEXTURE_2D
  const anisotropy = gl.getExtension('EXT_texture_filter_anisotropic')
  const depth = gl.DEPTH_COMPONENT24
  function texture(slot, format, w, h, filter, repeat=false) {
    const t = gl.createTexture()
    gl.bindTexture(T,t)
    const wrap = repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE
    gl.texParameteri(T,gl.TEXTURE_WRAP_S,wrap)
    gl.texParameteri(T,gl.TEXTURE_WRAP_T,wrap)
    gl.texParameteri(T,gl.TEXTURE_MIN_FILTER,filter)
    gl.texParameteri(T,gl.TEXTURE_MAG_FILTER,filter===gl.NEAREST ? gl.NEAREST : gl.LINEAR)
    const levels = repeat ? 1+Math.floor(Math.log2(Math.max(w,h))) : 1
    gl.texStorage2D(T,levels,format,w,h)
    if (format===depth && filter===gl.LINEAR) {
      gl.texParameteri(T,gl.TEXTURE_COMPARE_MODE,gl.COMPARE_REF_TO_TEXTURE)
      gl.texParameteri(T,gl.TEXTURE_COMPARE_FUNC,gl.LEQUAL)
    }
    if (slot) textures[slot]=t
    return t
  }
  function sheet(slot, columns, rows, count, pixels) {
    texture(slot,gl.RGBA8,columns*1024,rows*1024,gl.LINEAR_MIPMAP_LINEAR,true)
    for (let i=0;i<count;i++) {
      gl.texSubImage2D(T,0,(i%columns)*1024,Math.floor(i/columns)*1024,1024,1024,gl.RGBA,gl.UNSIGNED_BYTE,pixels(i))
    }
    gl.generateMipmap(T)
    if (anisotropy && slot!==3) {
      gl.texParameterf(T,anisotropy.TEXTURE_MAX_ANISOTROPY_EXT,Math.min(4,gl.getParameter(anisotropy.MAX_TEXTURE_MAX_ANISOTROPY_EXT)))
    }
  }
  function target(width,height,rgba,z) {
    const fb = gl.createFramebuffer()
    gl.bindFramebuffer(gl.FRAMEBUFFER,fb)
    const color = rgba && texture(rgba,gl.RGBA8,width,height,gl.LINEAR)
    if (color) gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,T,color,0)
    else { gl.drawBuffers([gl.NONE]); gl.readBuffer(gl.NONE) }
    const buffer = texture(z,depth,width,height,z===4 || z===9 ? gl.LINEAR : gl.NEAREST)
    gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,T,buffer,0)
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE) throw Error('Cannot allocate WebGL framebuffer.')
    return {width,height,fb,color,buffer}
  }
  // The scene is drawn with several samples a pixel. Leaves and fur turn their
  // opacity into coverage, so both stay fine without sorting or shimmer.
  const limit=gl.getParameter(gl.MAX_SAMPLES)
  function supersample(pass,samples) {
    pass.samples=samples
    pass.fine=gl.createFramebuffer()
    gl.bindFramebuffer(gl.FRAMEBUFFER,pass.fine)
    pass.buffers=[[gl.RGBA8,gl.COLOR_ATTACHMENT0],[depth,gl.DEPTH_ATTACHMENT]].map(([format,at])=>{
      const buffer=gl.createRenderbuffer()
      gl.bindRenderbuffer(gl.RENDERBUFFER,buffer)
      gl.renderbufferStorageMultisample(gl.RENDERBUFFER,Math.min(limit,samples),format,pass.width,pass.height)
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER,at,gl.RENDERBUFFER,buffer)
      return buffer
    })
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE) throw Error('Cannot allocate WebGL framebuffer.')
    return pass
  }
  let passes = []
  function resize(width,height,res,samples) {
    if (passes.length && canvas.width===width && canvas.height===height && passes[0].width===res && passes[2].samples===samples) return
    for (const pass of new Set(passes)) {
      if (!pass.fb) continue
      gl.deleteFramebuffer(pass.fb)
      gl.deleteTexture(pass.buffer)
      if (pass.color) gl.deleteTexture(pass.color)
      if (!pass.fine) continue
      gl.deleteFramebuffer(pass.fine)
      pass.buffers.forEach(b=>gl.deleteRenderbuffer(b))
    }
    canvas.width=width
    canvas.height=height
    passes=[target(res,res,0,4),target(Math.ceil(width/2),Math.ceil(height/2),7,14),supersample(target(width,height,6,8),samples),{width,height,fb:null},target(res,res,0,9)]
    // Under water the land above joins the mirrored bed in the same picture.
    passes.push(passes[1],target(width,height,0,15))
    textures[12]=textures[4]
    textures[13]=textures[9]
  }
  // Vertices read the shadow maps too, but may not compare.
  const plain=gl.createSampler()
  gl.samplerParameteri(plain,gl.TEXTURE_MIN_FILTER,gl.NEAREST)
  gl.samplerParameteri(plain,gl.TEXTURE_MAG_FILTER,gl.NEAREST)
  gl.bindSampler(12,plain)
  gl.bindSampler(13,plain)
  const meshes=Array.from({length:10},()=>{
    const vao=gl.createVertexArray(), vertices=gl.createBuffer(), indices=gl.createBuffer()
    gl.bindVertexArray(vao)
    gl.bindBuffer(gl.ARRAY_BUFFER, vertices)
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,indices)
    for(let i=0;i<3;i++) {
      gl.enableVertexAttribArray(i)
      gl.vertexAttribPointer(i,i===2?4:3,gl.FLOAT,false,40,i*12)
    }
    return {vao,vertices,indices,start:0,firm:0,solid:0,count:0}
  })
  // Ground, stone and timber come first. Blades, sparks and small animals
  // follow, which leave gaps. Leaves are last, drawn with partial coverage.
  const layer=kind=>kind>9.5 && kind<16.5 ? 2 : kind>8.5 && kind<17.5 || kind>36.5 && kind<43.5 || kind>59.5 ? 1 : 0
  let sorted=new Uint32Array(0)
  function upload(id,vertices,indices) {
    const mesh=meshes[id]
    mesh.count=indices.length
    if (!mesh.count) return
    // Most layers arrive in drawing order. For mixed vegetation, use one
    // reusable index buffer instead of boxing millions of vertex indices.
    const sizes=[0,0,0]
    let ordered=true, last=0
    for (let i=0;i<indices.length;i+=3) {
      const kind=layer(vertices[indices[i]*10+6])
      sizes[kind]+=3
      if (kind<last) ordered=false
      last=kind
    }
    mesh.firm=sizes[0]
    mesh.solid=mesh.firm+sizes[1]
    if (!ordered) {
      if (sorted.length<mesh.count) sorted=new Uint32Array(mesh.count)
      const cursor=[0,mesh.firm,mesh.solid]
      for (let i=0;i<indices.length;i+=3) {
        const kind=layer(vertices[indices[i]*10+6]), j=cursor[kind]
        sorted[j]=indices[i]
        sorted[j+1]=indices[i+1]
        sorted[j+2]=indices[i+2]
        cursor[kind]+=3
      }
      indices=sorted.subarray(0,mesh.count)
    }
    gl.bindVertexArray(mesh.vao)
    gl.bindBuffer(gl.ARRAY_BUFFER,mesh.vertices)
    gl.bufferData(gl.ARRAY_BUFFER,vertices,gl.STATIC_DRAW)
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,indices,gl.STATIC_DRAW)
  }
  const HEADS=24, WIDTH=135
  texture(11,gl.RGBA32F,WIDTH,HEADS,gl.NEAREST)
  // Layout of fauna/src/pack.slime. Hairs hold one vertex per instance.
  function fleece(vertices,divisor) {
    const vao=gl.createVertexArray()
    gl.bindVertexArray(vao)
    gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer())
    gl.bufferData(gl.ARRAY_BUFFER,vertices,gl.STATIC_DRAW)
    const {FLOAT,INT_2_10_10_10_REV:TEN,UNSIGNED_BYTE:BYTE}=gl
    for (const [i,[size,type,unit,at]] of [[3,FLOAT,false,0],[4,TEN,true,12],[4,BYTE,false,16],[4,BYTE,true,20],[4,BYTE,true,24],[4,TEN,true,28],[1,BYTE,false,32]].entries()) {
      gl.enableVertexAttribArray(i)
      gl.vertexAttribPointer(i,size,type,unit,36,at)
      gl.vertexAttribDivisor(i,divisor)
    }
    return vao
  }
  const models=[]
  function model({form,levels,skin,chain,hairs}) {
    const vao=fleece(skin,0)
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,gl.createBuffer())
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,chain,gl.STATIC_DRAW)
    models[form]={vao,levels,hairs:fleece(hairs,1)}
  }
  let cast=[]
  function pose(bones,parts,count) {
    gl.activeTexture(gl.TEXTURE0+11)
    gl.bindTexture(T,textures[11])
    gl.texSubImage2D(T,0,0,0,WIDTH,HEADS,gl.RGBA,gl.FLOAT,bones)
    cast=[]
    for (let i=0;i<count;i++) {
      const [row,form,passes,far,skin,shell,shells,hairs]=parts.subarray(i*8,i*8+8)
      cast.push({row,model:models[form],passes,far,skin,shell,shells:Math.ceil(shells),hairs:Math.ceil(hairs)})
    }
    cast.sort((a,b)=>a.far-b.far)
  }
  // Partial opacity becomes coverage. The alpha that is stored marks water,
  // so these draws must not write it.
  function veil(on) {
    gl[on?'enable':'disable'](gl.SAMPLE_ALPHA_TO_COVERAGE)
    gl.colorMask(true,true,true,!on)
  }
  function parade(id) {
    const bit=[1,2,4,,,2][id]
    const list=cast.filter(c=>c.passes & bit)
    const run=(from,to,copies=1)=>gl.drawElementsInstanced(gl.TRIANGLES,to-from,gl.UNSIGNED_INT,from*4,copies)
    const coarse=id===2?0:1
    gl.enable(gl.CULL_FACE)
    gl.frontFace(id===2?gl.CCW:gl.CW)
    function each(program,show) {
      bind(program)
      for (const c of list) {
        gl.bindVertexArray(c.model.vao)
        gl.uniform1ui(program.first,c.row*SHELLS)
        const {first,furred,count}=c.model.levels[Math.min(3,c.skin+coarse)]
        show(c,first,first+furred,first+count)
      }
    }
    if (id===0) each(drape,(c,first,furred,end)=>run(first,end))
    else {
      each(hide,(c,first,furred)=>run(first,furred))
      each(fur,(c,first,furred,end)=>run(furred,end))
    }
    if (id===2) {
      veil(true)
      each(fur,c=>{
        if (!c.shells) return
        const {first,furred,count}=c.model.levels[c.shell]
        gl.uniform1ui(fur.first,c.row*SHELLS+1)
        run(first+furred,first+count,c.shells)
      })
      gl.disable(gl.CULL_FACE)
      bind(strand)
      for (const c of list) {
        if (!c.hairs) continue
        gl.bindVertexArray(c.model.hairs)
        gl.uniform1ui(strand.first,c.row*HAIRS)
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP,0,12,c.hairs)
      }
      veil(false)
    }
    gl.disable(gl.CULL_FACE)
  }
  function bind({program,slots}) {
    gl.useProgram(program)
    for (const slot of slots) {
      gl.activeTexture(gl.TEXTURE0+slot)
      gl.bindTexture(T,textures[slot])
    }
  }
  gl.enable(gl.DEPTH_TEST)
  gl.depthFunc(gl.LEQUAL)
  gl.clearColor(0,0,0,1)
  function draw(id,mask,data,extra) {
    if (mask<0) return
    const shadow=id===0 || id===4, ground=id===6
    const {fb,fine,width,height}=passes[id]
    gl.bindFramebuffer(gl.FRAMEBUFFER,fine??fb)
    gl.viewport(0,0,width,height)
    if (id!==5) gl.clear(gl.DEPTH_BUFFER_BIT|gl.COLOR_BUFFER_BIT)
    gl.bufferSubData(gl.UNIFORM_BUFFER,0,data)
    if (mask) {
      const drawn=meshes.filter((mesh,k)=>mesh.count && mask & 1<<k).reverse()
      const landscape=(from,to)=>{
        bind(pipelines[ground?4:shadow?0:1])
        for (const mesh of drawn) {
          gl.bindVertexArray(mesh.vao)
          gl.drawElements(gl.TRIANGLES,mesh[to]-mesh[from],gl.UNSIGNED_INT,mesh[from]*4)
        }
      }
      if (ground) return landscape('start','firm')
      // Grass and trees hide most of the ground, which is costly to shade. Fur
      // hides little of it and is quicker where the ground already stands.
      veil(id===2)
      landscape('solid','count')
      veil(false)
      landscape('start','solid')
      if (id!==4) parade(id)
    }
    if (!shadow && id<5) {
      bind(id===3 && data[334] ? immerse : pipelines[id===3?3:2])
      gl.bindVertexArray(null)
      gl.drawArrays(gl.TRIANGLES,0,3)
    }
    // Custom geometry joins the scene before multisample resolve and film.
    if (extra && (id===2 || shadow)) {
      if (!shadow) {
        for (const slot of [1,4,9,10]) {
          gl.activeTexture(gl.TEXTURE0+slot)
          gl.bindTexture(T,textures[slot])
        }
      }
      extra(data,id)
    }
    if (id===3 && meshes[9].count) {
      // Specks, bubbles and splashing rain lie over the finished picture.
      gl.enable(gl.BLEND)
      gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_ALPHA)
      bind(drift)
      gl.bindVertexArray(meshes[9].vao)
      gl.drawElements(gl.TRIANGLES,meshes[9].count,gl.UNSIGNED_INT,0)
      gl.disable(gl.BLEND)
    }
    if (fine) {
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER,fine)
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER,fb)
      gl.blitFramebuffer(0,0,width,height,0,0,width,height,gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT,gl.NEAREST)
      gl.invalidateFramebuffer(gl.READ_FRAMEBUFFER,[gl.COLOR_ATTACHMENT0,gl.DEPTH_ATTACHMENT])
    }
  }
  return {sheet,upload,model,pose,resize,draw,lost:()=>gl.isContextLost()}
}
