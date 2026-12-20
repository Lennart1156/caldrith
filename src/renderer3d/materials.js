// WebGL2 shader sources and helpers for the Grand Strategy 3D Beta renderer.
export const TERRAIN_VS = `#version 300 es
precision highp float;
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aColor;
layout(location=2) in vec3 aNormal;
uniform mat4 uViewProj;
out vec3 vColor; out vec3 vNormal; out vec3 vWorld;
void main() {
  vColor = aColor; vNormal = aNormal; vWorld = aPos;
  gl_Position = uViewProj * vec4(aPos, 1.0);
}`;
export const TERRAIN_FS = `#version 300 es
precision highp float;
in vec3 vColor; in vec3 vNormal; in vec3 vWorld;
uniform vec3 uSunDir; uniform float uHighlight; uniform float uDim;
out vec4 outColor;
void main() {
  vec3 n = normalize(vNormal);
  float diff = max(dot(n, normalize(uSunDir)), 0.0);
  float ambient = 0.48 + 0.18 * n.y;
  float light = ambient + diff * 0.62;
  // gentle rim effect from the sun direction and warm highlight for selected province
  vec3 col = vColor * light;
  col += vec3(0.10, 0.08, 0.03) * diff;
  col = mix(col, vec3(1.0, 0.86, 0.48), uHighlight * 0.28);
  col *= uDim;
  outColor = vec4(col, 1.0);
}`;

export const WATER_VS = `#version 300 es
precision highp float;
layout(location=0) in vec3 aPos;
uniform mat4 uViewProj; uniform float uTime; uniform float uWave;
out vec3 vWorld; out float vWaveH;
void main() {
  vec3 p = aPos;
  float w = sin(p.x * 24.0 + uTime * 0.8) * 0.006 + cos(p.z * 29.0 - uTime * 0.65) * 0.005;
  p.y += w * uWave;
  vWorld = p; vWaveH = w;
  gl_Position = uViewProj * vec4(p, 1.0);
}`;
export const WATER_FS = `#version 300 es
precision highp float;
in vec3 vWorld; in float vWaveH;
uniform float uTime; uniform float uWave; uniform float uWaterQuality;
out vec4 outColor;
void main() {
  // Depth-like shading: deeper far water is darker; gentle wave crests catch light.
  float ripple = sin(vWorld.x * 48.0 + vWorld.z * 37.0 + uTime * 1.1) * 0.5 + 0.5;
  float sparkle = smoothstep(0.88, 1.0, ripple) * 0.045 * uWaterQuality;
  vec3 deep = vec3(0.075, 0.155, 0.235);
  vec3 shallow = vec3(0.115, 0.245, 0.31);
  float distFromCentre = clamp(length(vWorld.xz * vec2(0.62, 1.0)), 0.0, 1.0);
  vec3 col = mix(shallow, deep, smoothstep(0.15, 0.8, distFromCentre));
  col += vec3(0.10, 0.13, 0.11) * vWaveH * 14.0 * uWave;
  col += vec3(sparkle);
  float edgeFade = (1.0 - smoothstep(0.76, 0.85, abs(vWorld.x))) * (1.0 - smoothstep(0.49, 0.55, abs(vWorld.z)));
  outColor = vec4(col, 0.9 * edgeFade);
}`;

export const LINE_VS = `#version 300 es
precision highp float;
layout(location=0) in vec3 aPos;
layout(location=1) in vec4 aColor;
uniform mat4 uViewProj;
out vec4 vColor;
void main() { vColor = aColor; gl_Position = uViewProj * vec4(aPos, 1.0); }`;
export const LINE_FS = `#version 300 es
precision highp float;
in vec4 vColor; out vec4 outColor;
void main() { outColor = vColor; }`;

export const MARKER_VS_SRC = `#version 300 es
precision highp float;
layout(location=0) in vec3 aPos;
layout(location=1) in vec4 aColor;
uniform mat4 uViewProj;
out vec4 vColor;
void main() { vColor = aColor; gl_Position = uViewProj * vec4(aPos, 1.0); }`;
export const MARKER_FS_SRC = `#version 300 es
precision highp float;
in vec4 vColor; out vec4 outColor;
void main() { outColor = vColor; }`;

export function compileShader(gl, type, src) {
  const sh = gl.createShader(type);
  gl.shaderSource(sh, src); gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(sh) || 'shader compile error';
    gl.deleteShader(sh);
    throw new Error(log);
  }
  return sh;
}
export function createProgram(gl, vsSrc, fsSrc) {
  const vs = compileShader(gl, gl.VERTEX_SHADER, vsSrc);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, fsSrc);
  const prog = gl.createProgram();
  gl.attachShader(prog, vs); gl.attachShader(prog, fs); gl.linkProgram(prog);
  gl.deleteShader(vs); gl.deleteShader(fs);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    const log = gl.getProgramInfoLog(prog) || 'program link error';
    gl.deleteProgram(prog);
    throw new Error(log);
  }
  return prog;
}
export const QUALITY_PRESETS = {
  low: { waterQuality: 0.35, wave: 0.5, effects: false, renderDistance: 0.8, labelDensity: 0.5, resolutionScale: 0.75, terrainQuality: 0.75 },
  medium: { waterQuality: 0.7, wave: 0.8, effects: true, renderDistance: 0.9, labelDensity: 0.8, resolutionScale: 0.9, terrainQuality: 1 },
  high: { waterQuality: 1, wave: 1, effects: true, renderDistance: 1, labelDensity: 1, resolutionScale: 1, terrainQuality: 1 },
};
