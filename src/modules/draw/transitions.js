// Moves from one scene to the next. The effects come from gl-transitions (MIT), unchanged.
// We only add the few lines of WebGL that run them on two pictures.
import BrushWipe from 'gl-transitions/transitions/BrushWipe.glsl?raw';
import ComicPanels from 'gl-transitions/transitions/ComicPanels.glsl?raw';
import CrossZoom from 'gl-transitions/transitions/CrossZoom.glsl?raw';
import PaperTear from 'gl-transitions/transitions/PaperTear.glsl?raw';
import Pixelize from 'gl-transitions/transitions/Pixelize.glsl?raw';
import SketchDissolve from 'gl-transitions/transitions/SketchDissolve.glsl?raw';
import StopMotion from 'gl-transitions/transitions/StopMotion.glsl?raw';
import WhipPan from 'gl-transitions/transitions/WhipPan.glsl?raw';

const EFFECTS = {
  toy: [WhipPan, CrossZoom],
  clay: [StopMotion],
  paper: [PaperTear],
  cartoon: [WhipPan, ComicPanels],
  stickman: [SketchDissolve],
  chalk: [BrushWipe], // an eraser
  pixel: [Pixelize],
};
export const LENGTH = { toy: 0.4, clay: 0.6, paper: 0.6, cartoon: 0.45, stickman: 0.55, chalk: 0.7, pixel: 0.5 };

let gl;
const programs = new Map();
const VERTEX = `attribute vec2 p; varying vec2 uv; void main(){ uv = p*.5+.5; gl_Position = vec4(p,0.,1.); }`;
// "uniform float x; // = 0.4" becomes "const float x = 0.4;", so every effect keeps its own settings.
const settle = (source) => source.replace(/uniform\s+(\w+)\s+(\w+)\s*;\s*\/\/\s*=\s*([^\n;]+);?/g, 'const $1 $2 = $3;');

function program(source, ratio) {
  if (programs.has(source)) return programs.get(source);
  const p = gl.createProgram();
  const fragment = `precision highp float; varying vec2 uv; uniform sampler2D from, to; uniform float progress;
    const float ratio = ${ratio.toFixed(6)};
    vec4 getFromColor(vec2 c){ return texture2D(from, c); }
    vec4 getToColor(vec2 c){ return texture2D(to, c); }
    ${settle(source)}
    void main(){ gl_FragColor = vec4(transition(uv).rgb, 1.); }`;
  for (const [type, text] of [
    [gl.VERTEX_SHADER, VERTEX],
    [gl.FRAGMENT_SHADER, fragment],
  ]) {
    const s = gl.createShader(type);
    gl.shaderSource(s, text);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    gl.attachShader(p, s);
  }
  gl.bindAttribLocation(p, 0, 'p');
  gl.linkProgram(p);
  const at = (n) => gl.getUniformLocation(p, n);
  programs.set(source, { p, from: at('from'), to: at('to'), progress: at('progress') });
  return programs.get(source);
}
function start(width, height) {
  const canvas = document.createElement('canvas');
  gl = canvas.getContext('webgl', { preserveDrawingBuffer: true, alpha: false });
  if (!gl) return;
  gl.canvas.width = width;
  gl.canvas.height = height;
  // If the browser takes the graphics away, it only gives them back after preventDefault. The buffer, textures
  // and compiled effects are then gone, so build them again; without this the reel would lose its transitions.
  canvas.addEventListener('webglcontextlost', (e) => e.preventDefault());
  canvas.addEventListener('webglcontextrestored', () => {
    programs.clear();
    setup();
  });
  setup();
}
function setup() {
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
  for (const unit of [0, 1]) {
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    for (const [k, v] of [
      [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE],
      [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
      [gl.TEXTURE_MIN_FILTER, gl.LINEAR],
    ])
      gl.texParameteri(gl.TEXTURE_2D, k, v);
  }
}
// from, to: canvases of the same size. k: 0 to 1. Draws the mix on ctx. Without WebGL, or while the graphics
// are gone, it is a plain cut: the next scene was already drawn under this, so leaving it shows a clean cut.
export function transition(ctx, from, to, look, index, k) {
  if (gl === undefined) start(from.width, from.height);
  if (!gl || gl.isContextLost()) return;
  const list = EFFECTS[look];
  const { width, height } = gl.canvas;
  const q = program(list[index % list.length], width / height);
  gl.viewport(0, 0, width, height);
  gl.useProgram(q.p);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  for (const [unit, picture] of [
    [0, from],
    [1, to],
  ]) {
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, picture);
  }
  gl.uniform1i(q.from, 0);
  gl.uniform1i(q.to, 1);
  gl.uniform1f(q.progress, k);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  ctx.drawImage(gl.canvas, 0, 0, ctx.canvas.width, ctx.canvas.height);
}
