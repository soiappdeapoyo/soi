import { BONES, type Mesh } from '@/lib/alma-mesh';

/**
 * Dibuja las mallas de Alma con WebGL: la deformación (skinning de 4 huesos por vértice) ocurre en la GPU,
 * así que cada cuadro solo sube 9 matrices. Devuelve null si no hay WebGL (se usa el muñeco por capas).
 */
const VS = `
attribute vec2 a_pos; attribute vec2 a_uv; attribute vec4 a_bone; attribute vec4 a_w;
uniform mat3 u_b[${BONES.length}]; uniform vec4 u_view;
varying vec2 v_uv;
void main() {
  vec3 p = vec3(a_pos, 1.0);
  vec2 q = (u_b[int(a_bone.x)] * p).xy * a_w.x + (u_b[int(a_bone.y)] * p).xy * a_w.y
         + (u_b[int(a_bone.z)] * p).xy * a_w.z + (u_b[int(a_bone.w)] * p).xy * a_w.w;
  gl_Position = vec4((q.x - u_view.x) * u_view.z - 1.0, 1.0 - (q.y - u_view.y) * u_view.w, 0.0, 1.0);
  v_uv = a_uv;
}`;
const FS = `
precision mediump float;
uniform sampler2D u_tex; varying vec2 v_uv;
void main() { gl_FragColor = texture2D(u_tex, v_uv); }`;

export type MeshRenderer = {
  /** view = la zona del render que cubre el lienzo: [x, y, ancho, alto]. */
  draw(bones: Float32Array<ArrayBuffer>, view: readonly [number, number, number, number]): void;
  resize(w: number, h: number): void;
  lost(): boolean;
  dispose(): void;
};

/** Potencia de 2 (mipmaps en WebGL 1: se ve nítida también a 80 px). */
const pot = (n: number) => 2 ** Math.ceil(Math.log2(Math.max(1, n)));

export function createMeshRenderer(canvas: HTMLCanvasElement, parts: { mesh: Mesh; image: HTMLImageElement }[]): MeshRenderer | null {
  const gl = canvas.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: true, preserveDrawingBuffer: false });
  if (!gl) return null;
  const sh = (type: number, src: string) => {
    const s = gl.createShader(type)!; gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? 'shader');
    return s;
  };
  let prog: WebGLProgram;
  try {
    prog = gl.createProgram()!;
    gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return null;
  } catch { return null; }
  gl.useProgram(prog);
  const loc = { pos: gl.getAttribLocation(prog, 'a_pos'), uv: gl.getAttribLocation(prog, 'a_uv'), bone: gl.getAttribLocation(prog, 'a_bone'), w: gl.getAttribLocation(prog, 'a_w') };
  const uB = gl.getUniformLocation(prog, 'u_b'), uView = gl.getUniformLocation(prog, 'u_view');
  gl.uniform1i(gl.getUniformLocation(prog, 'u_tex'), 0);
  gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);

  const buf = (data: ArrayBufferView, target: number = gl.ARRAY_BUFFER) => { const b = gl.createBuffer()!; gl.bindBuffer(target, b); gl.bufferData(target, data, gl.STATIC_DRAW); return b; };
  const items = parts.map(({ mesh, image }) => {
    // la imagen a un lienzo de potencia de 2 (las coordenadas de textura van de 0 a 1, da igual el estiramiento)
    const c = document.createElement('canvas'); c.width = pot(image.naturalWidth); c.height = pot(image.naturalHeight);
    c.getContext('2d')!.drawImage(image, 0, 0, c.width, c.height);
    const tex = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return {
      tex, count: mesh.index.length,
      pos: buf(mesh.pos), uv: buf(mesh.uv), bone: buf(mesh.bones), w: buf(mesh.weights), index: buf(mesh.index, gl.ELEMENT_ARRAY_BUFFER),
    };
  });
  const attr = (b: WebGLBuffer, l: number, size: number) => { gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, size, gl.FLOAT, false, 0, 0); };

  return {
    resize(w, h) { if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; } },
    lost: () => gl.isContextLost(),
    draw(bones, [vx, vy, vw, vh]) {
      if (gl.isContextLost()) return;
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
      gl.uniformMatrix3fv(uB, false, bones);
      gl.uniform4f(uView, vx, vy, 2 / vw, 2 / vh);
      for (const it of items) {
        attr(it.pos, loc.pos, 2); attr(it.uv, loc.uv, 2); attr(it.bone, loc.bone, 4); attr(it.w, loc.w, 4);
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, it.index);
        gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, it.tex);
        gl.drawElements(gl.TRIANGLES, it.count, gl.UNSIGNED_SHORT, 0);
      }
    },
    dispose() {
      if (gl.isContextLost()) return;
      for (const it of items) { gl.deleteTexture(it.tex); for (const b of [it.pos, it.uv, it.bone, it.w, it.index]) gl.deleteBuffer(b); }
      gl.deleteProgram(prog);
      gl.getExtension('WEBGL_lose_context')?.loseContext(); // libera el contexto (los navegadores tienen un tope)
    },
  };
}
