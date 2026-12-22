// All coordinates use the source image's top-left origin. Rotate in pixels,
// since normalized texture coordinates distort circles in non-square videos.
export function createRenderer(canvas) {
  const gl = canvas.getContext('webgl', {alpha: false, antialias: false, preserveDrawingBuffer: false})
  if (!gl) throw new Error('WebGL is unavailable. Enable graphics acceleration or try another browser.')
  function compile(type, code) {
    const shader = gl.createShader(type)
    gl.shaderSource(shader, code)
    gl.compileShader(shader)
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader))
    return shader
  }
  const program = gl.createProgram()
  gl.attachShader(program, compile(gl.VERTEX_SHADER, `
    attribute vec2 position;
    varying vec2 uv;
    void main() {
      gl_Position = vec4(position, 0.0, 1.0);
      uv = vec2(position.x + 1.0, 1.0 - position.y) * 0.5;
    }`))
  gl.attachShader(program, compile(gl.FRAGMENT_SHADER, `
    precision highp float;
    uniform sampler2D frame;
    uniform vec2 size, center, rotation;
    uniform vec3 crop, view; // output pivot x, y and magnification
    varying vec2 uv;
    void main() {
      if (crop.z > 0.0 && length((uv - crop.xy) * size) > crop.z) {
        gl_FragColor = vec4(0., 0., 0., 1.);
        return;
      }
      vec2 p = (uv - view.xy) * size / view.z;
      vec2 src = center + vec2(rotation.x*p.x - rotation.y*p.y,
                                rotation.y*p.x + rotation.x*p.y) / size;
      if (any(lessThan(src, vec2(0.0))) || any(greaterThan(src, vec2(1.0))))
        gl_FragColor = vec4(0., 0., 0., 1.);
      else gl_FragColor = texture2D(frame, src);
    }`))
  gl.linkProgram(program)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program))
  gl.useProgram(program)
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1,-1, 1,-1, -1,1, 1,1]), gl.STATIC_DRAW)
  const attrib = gl.getAttribLocation(program, 'position')
  gl.enableVertexAttribArray(attrib)
  gl.vertexAttribPointer(attrib, 2, gl.FLOAT, false, 0, 0)
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture())
  for (const coord of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, coord, gl.CLAMP_TO_EDGE)
  for (const filter of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, filter, gl.LINEAR)
  const uniforms = Object.fromEntries(['size','center','rotation','crop','view'].map(key => [key, gl.getUniformLocation(program,key)]))
  return function render(video, center, phase, crop = null, pivot = center, zoom = 1) {
    const width = video.videoWidth ?? video.width
    const height = video.videoHeight ?? video.height
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width
      canvas.height = height
    }
    gl.viewport(0, 0, width, height)
    gl.uniform2f(uniforms.size, width, height)
    gl.uniform3f(uniforms.crop, crop?.x ?? 0, crop?.y ?? 0, crop ? crop.radius * Math.min(width, height) : 0)
    gl.uniform3f(uniforms.view, pivot.x, pivot.y, zoom)
    gl.uniform2f(uniforms.center, center.x, center.y)
    gl.uniform2f(uniforms.rotation, Math.cos(phase), Math.sin(phase))
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, video)
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
  }
}
