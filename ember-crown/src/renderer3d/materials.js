// WebGL2 shader sources and helpers for the unified Caldrith world renderer.
// The same shaders draw the flat 2D political map and the tilted 3D world: relief, normals, shadows,
// water waves and clouds fade with the camera's continuous transition uniforms.

export const TERRAIN_VS = `#version 300 es
precision highp float;
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aColor;
layout(location=2) in vec3 aNormal;
uniform mat4 uViewProj;
uniform float uHeightScale;
uniform float uRelief;
out vec3 vColor; out vec3 vNormal; out vec3 vWorld; out float vRawY;
void main() {
  vec3 p = vec3(aPos.x, aPos.y * uHeightScale, aPos.z);
  vColor = aColor;
  vNormal = normalize(aNormal);
  vRawY = aPos.y;
  vWorld = p;
  gl_Position = uViewProj * vec4(p, 1.0);
}`;

export const TERRAIN_FS = `#version 300 es
precision highp float;
in vec3 vColor; in vec3 vNormal; in vec3 vWorld; in float vRawY;
uniform vec3 uSunDir; uniform vec3 uSunColor; uniform vec3 uAmbientColor; uniform vec3 uCameraPos;
uniform vec3 uFogColor; uniform float uFogDensity;
uniform float uHighlight; uniform float uDim; uniform float uRelief;
uniform float uUseShadow; uniform float uShadowTexel;
uniform mat4 uLightViewProj; uniform sampler2D uShadowMap;
out vec4 outColor;

float shadowFactor(vec3 world, vec3 n) {
  if (uUseShadow < 0.5) return 1.0;
  vec4 sp = uLightViewProj * vec4(world, 1.0);
  if (sp.w <= 0.0001) return 1.0;
  vec3 p = sp.xyz / sp.w * 0.5 + 0.5;
  if (p.x < 0.0 || p.x > 1.0 || p.y < 0.0 || p.y > 1.0 || p.z > 1.0) return 1.0;
  vec3 sun = normalize(uSunDir);
  float bias = max(0.0014, 0.0038 * (1.0 - max(dot(n, sun), 0.0)));
  // Compact 9-tap PCF kernel: soft terrain shadows without heavy fragment cost.
  float lit = (p.z - bias <= texture(uShadowMap, p.xy).r) ? 1.0 : 0.0;
  vec2 o = vec2(uShadowTexel) * 1.15;
  float d1 = texture(uShadowMap, p.xy + vec2(o.x, o.y)).r;
  float d2 = texture(uShadowMap, p.xy + vec2(-o.x, o.y)).r;
  float d3 = texture(uShadowMap, p.xy + vec2(o.x, -o.y)).r;
  float d4 = texture(uShadowMap, p.xy + vec2(-o.x, -o.y)).r;
  float d5 = texture(uShadowMap, p.xy + vec2(o.x * 2.0, 0.0)).r;
  float d6 = texture(uShadowMap, p.xy + vec2(-o.x * 2.0, 0.0)).r;
  float d7 = texture(uShadowMap, p.xy + vec2(0.0, o.y * 2.0)).r;
  float d8 = texture(uShadowMap, p.xy + vec2(0.0, -o.y * 2.0)).r;
  lit += step(p.z - bias, d1) + step(p.z - bias, d2) + step(p.z - bias, d3) + step(p.z - bias, d4);
  lit += step(p.z - bias, d5) + step(p.z - bias, d6) + step(p.z - bias, d7) + step(p.z - bias, d8);
  return mix(1.0, lit / 9.0, 0.85);
}

float hash21(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x), mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x), f.y);
}
float fbm(vec2 p) {
  float v = 0.0, a = 0.5;
  for (int k = 0; k < 3; k++) { v += a * vnoise(p); p = p * 2.07 + vec2(11.3, 7.1); a *= 0.5; }
  return v;
}

void main() {
  vec3 n = normalize(vNormal);
  vec3 sun = normalize(uSunDir);
  float relief = clamp(uRelief, 0.0, 1.0);
  float slope = clamp(1.0 - n.y, 0.0, 1.0);
  float fine = fbm(vWorld.xz * 44.0);
  float broad = fbm(vWorld.xz * 11.0 + vec2(3.7, 1.9));
  // Flat cartographic view: province colour with north-west shaded relief and fine atlas grain.
  float hill = clamp(dot(n, normalize(vec3(-0.62, 0.58, 0.52))), 0.0, 1.0);
  vec3 flatCol = vColor * (0.80 + 0.34 * hill);
  flatCol *= 0.90 + fine * 0.17;
  flatCol = mix(flatCol, flatCol * vec3(1.035, 1.015, 0.955), smoothstep(0.55, 1.0, broad) * 0.55);
  // 3D view: natural lowland, upland, bare rock and snow tones with the realm colour draped over them.
  float elev = clamp(vRawY * 5.0, 0.0, 1.0);
  float ridge = smoothstep(0.055, 0.24, slope);
  vec3 lowland = vec3(0.34, 0.40, 0.25);
  vec3 upland  = vec3(0.40, 0.36, 0.27);
  vec3 rock    = vec3(0.42, 0.40, 0.37);
  vec3 snow    = vec3(0.82, 0.85, 0.87);
  vec3 natural = mix(lowland, upland, smoothstep(0.16, 0.56, elev + (broad - 0.5) * 0.08));
  natural = mix(natural, rock, ridge * 0.85);
  natural = mix(natural, snow, smoothstep(0.76, 0.96, elev + (fine - 0.5) * 0.06) * 0.9);
  natural *= 0.86 + 0.28 * broad;
  float lum = dot(vColor, vec3(0.299, 0.587, 0.114));
  vec3 pol = vColor * (0.60 + 0.40 * broad);
  vec3 draped = mix(pol, natural * (0.78 + 0.55 * lum), 0.48);
  draped = mix(draped, natural, clamp(ridge * 0.45 + smoothstep(0.82, 0.98, elev) * 0.35, 0.0, 0.65));
  // Directional sun, soft cast shadows and cool sky fill.
  float ndl = max(dot(n, sun), 0.0);
  float sh = mix(1.0, shadowFactor(vWorld, n), 0.85);
  vec3 ambient = uAmbientColor * (0.50 + 0.24 * n.y);
  vec3 lit = draped * (ambient + uSunColor * ndl * 0.95 * sh);
  lit += vec3(0.075, 0.060, 0.035) * pow(ndl, 2.5) * sh;
  lit += vec3(0.032, 0.042, 0.052) * (0.5 + 0.5 * n.y);
  vec3 col = mix(flatCol, lit, smoothstep(0.0, 0.58, relief));
  col = mix(col, vec3(1.0, 0.86, 0.48), clamp(uHighlight, 0.0, 1.0) * 0.25);
  float dist = length(vWorld - uCameraPos);
  float haze = 1.0 - exp(-dist * max(0.0, uFogDensity) * 0.62);
  col = mix(col, uFogColor, clamp(haze * relief * 0.9, 0.0, 0.7));
  col *= uDim;
  outColor = vec4(col, 1.0);
}`;

export const WATER_VS = `#version 300 es
precision highp float;
layout(location=0) in vec3 aPos;
uniform mat4 uViewProj; uniform float uTime; uniform float uWave; uniform float uRelief;
out vec3 vWorld; out float vWaveH;
void main() {
  vec3 p = aPos;
  float w = sin(p.x * 24.0 + uTime * 0.8) * 0.006 + cos(p.z * 29.0 - uTime * 0.65) * 0.005;
  p.y += w * uWave * clamp(uRelief, 0.0, 1.0);
  vWorld = p; vWaveH = w * clamp(uRelief, 0.0, 1.0);
  gl_Position = uViewProj * vec4(p, 1.0);
}`;

export const WATER_FS = `#version 300 es
precision highp float;
in vec3 vWorld; in float vWaveH;
uniform float uTime; uniform float uWave; uniform float uWaterQuality; uniform float uRelief;
out vec4 outColor;
float hash21(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x), mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x), f.y);
}
float fbm(vec2 p) {
  float v = 0.0, a = 0.5;
  for (int k = 0; k < 3; k++) { v += a * vnoise(p); p = p * 2.05 + vec2(5.2, 9.4); a *= 0.5; }
  return v;
}
void main() {
  float relief = clamp(uRelief, 0.0, 1.0);
  vec2 q = vWorld.xz;
  float t = uTime;
  float n = fbm(q * 3.0 + vec2(t * 0.012, -t * 0.008));
  float n2 = fbm(q * 9.0 - vec2(t * 0.02, t * 0.013));
  float ripple = sin(q.x * 64.0 + q.y * 49.0 + n * 5.0 + t * 1.05) * 0.5 + 0.5;
  float sparkle = smoothstep(0.9, 1.0, ripple) * smoothstep(0.45, 0.8, n2) * 0.075 * uWaterQuality * relief;
  float distC = clamp(length(q * vec2(0.52, 0.72)), 0.0, 1.0);
  vec3 deep = vec3(0.030, 0.070, 0.100);
  vec3 mid = vec3(0.058, 0.124, 0.160);
  vec3 col = mix(mid, deep, smoothstep(0.08, 0.86, distC + (n - 0.5) * 0.22));
  col *= 0.90 + n * 0.18;
  col += vec3(0.52, 0.60, 0.64) * sparkle;
  // Flat map view: calm, desaturated atlas navy.
  vec3 flatSea = vec3(0.068, 0.132, 0.176);
  col = mix(flatSea, col, relief);
  float far = smoothstep(0.45, 2.4, length(q));
  col = mix(col, vec3(0.085, 0.125, 0.152), far * relief * 0.55);
  col += vec3(0.10, 0.13, 0.11) * vWaveH * 5.0 * uWave * relief;
  float edgeFade = (1.0 - smoothstep(3.1, 3.55, abs(vWorld.x))) * (1.0 - smoothstep(2.1, 2.45, abs(vWorld.z)));
  outColor = vec4(col, 0.97 * edgeFade);
}`;

export const LINE_VS = `#version 300 es
precision highp float;
layout(location=0) in vec3 aPos;
layout(location=1) in vec4 aColor;
uniform mat4 uViewProj;
uniform float uRelief;
uniform float uLift;
out vec4 vColor;
void main() {
  vec3 p = vec3(aPos.x, aPos.y * uRelief + uLift, aPos.z);
  vColor = aColor;
  gl_Position = uViewProj * vec4(p, 1.0);
}`;
export const LINE_FS = `#version 300 es
precision highp float;
in vec4 vColor; out vec4 outColor;
void main() { outColor = vColor; }`;

export const MARKER_VS_SRC = `#version 300 es
precision highp float;
layout(location=0) in vec3 aPos;
layout(location=1) in vec4 aColor;
uniform mat4 uViewProj;
uniform float uRelief;
uniform float uLift;
out vec4 vColor;
void main() {
  vec3 p = vec3(aPos.x, aPos.y * uRelief + uLift, aPos.z);
  vColor = aColor;
  gl_Position = uViewProj * vec4(p, 1.0);
}`;
export const MARKER_FS_SRC = `#version 300 es
precision highp float;
in vec4 vColor; out vec4 outColor;
void main() { outColor = vColor; }`;

// Procedural cloud deck above the 3D world. It fades out completely in flat 2D map view.
export const CLOUD_VS = `#version 300 es
precision highp float;
layout(location=0) in vec3 aPos;
uniform mat4 uViewProj;
uniform float uRelief;
out vec2 vMap;
void main() {
  vec3 p = vec3(aPos.x, 0.045 + clamp(uRelief, 0.0, 1.0) * 0.22, aPos.z);
  vMap = aPos.xz;
  gl_Position = uViewProj * vec4(p, 1.0);
}`;
export const CLOUD_FS = `#version 300 es
precision highp float;
in vec2 vMap;
uniform float uTime;
uniform float uCloudOpacity;
uniform float uRelief;
uniform vec3 uCloudColor;
out vec4 outColor;
float hash21(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise2(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x), mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x), f.y);
}
float fbm(vec2 p) {
  float v = 0.0, a = 0.5;
  for (int k = 0; k < 3; k++) { v += a * noise2(p); p = p * 2.03 + vec2(17.1, 9.2); a *= 0.5; }
  return v;
}
void main() {
  float relief = clamp(uRelief, 0.0, 1.0);
  vec2 q = vMap * vec2(1.9, 1.4) + vec2(uTime * 0.011, uTime * 0.004);
  float n = fbm(q + vec2(fbm(q * 0.6 + uTime * 0.006) * 0.45));
  float cloud = smoothstep(0.38, 0.64, n);
  float edge = (1.0 - smoothstep(3.0, 3.5, abs(vMap.x))) * (1.0 - smoothstep(2.0, 2.4, abs(vMap.y)));
  float alpha = cloud * uCloudOpacity * edge * smoothstep(0.35, 0.92, relief);
  if (alpha < 0.008) discard;
  outColor = vec4(uCloudColor, alpha);
}`;

// Depth-only pass for the dynamic terrain shadow map (directional sun light).
export const DEPTH_VS = `#version 300 es
precision highp float;
layout(location=0) in vec3 aPos;
uniform mat4 uLightViewProj;
uniform float uHeightScale;
void main() {
  vec3 p = vec3(aPos.x, aPos.y * uHeightScale, aPos.z);
  gl_Position = uLightViewProj * vec4(p, 1.0);
}`;
export const DEPTH_FS = `#version 300 es
precision highp float;
void main() {}`;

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
  low: { waterQuality: 0.35, wave: 0.5, effects: false, renderDistance: 0.8, labelDensity: 0.5, resolutionScale: 0.75, terrainQuality: 0.75, shadows: false, shadowSize: 512, clouds: true, timeOfDay: true },
  medium: { waterQuality: 0.7, wave: 0.8, effects: true, renderDistance: 0.9, labelDensity: 0.8, resolutionScale: 0.9, terrainQuality: 1, shadows: true, shadowSize: 1024, clouds: true, timeOfDay: true },
  high: { waterQuality: 1, wave: 1, effects: true, renderDistance: 1, labelDensity: 1, resolutionScale: 1, terrainQuality: 1, shadows: true, shadowSize: 1536, clouds: true, timeOfDay: true },
};
