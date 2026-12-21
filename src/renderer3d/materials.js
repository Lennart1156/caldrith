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
out vec3 vColor; out vec3 vNormal; out vec3 vWorld;
void main() {
  vec3 p = vec3(aPos.x, aPos.y * uHeightScale, aPos.z);
  vColor = aColor;
  vNormal = normalize(mix(vec3(0.0, 1.0, 0.0), aNormal, clamp(uRelief, 0.0, 1.0)));
  vWorld = p;
  gl_Position = uViewProj * vec4(p, 1.0);
}`;

export const TERRAIN_FS = `#version 300 es
precision highp float;
in vec3 vColor; in vec3 vNormal; in vec3 vWorld;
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
  float bias = max(0.0012, 0.0032 * (1.0 - max(dot(n, sun), 0.0)));
  // Compact 5-tap PCF kernel: soft terrain shadows without heavy fragment cost.
  float lit = (p.z - bias <= texture(uShadowMap, p.xy).r) ? 1.0 : 0.0;
  vec2 o = vec2(uShadowTexel) * 0.85;
  vec4 depths = vec4(
    texture(uShadowMap, p.xy + vec2(o.x, o.y)).r,
    texture(uShadowMap, p.xy + vec2(-o.x, o.y)).r,
    texture(uShadowMap, p.xy + vec2(o.x, -o.y)).r,
    texture(uShadowMap, p.xy + vec2(-o.x, -o.y)).r
  );
  lit += step(p.z - bias, depths.x) + step(p.z - bias, depths.y) + step(p.z - bias, depths.z) + step(p.z - bias, depths.w);
  return mix(1.0, lit / 5.0, 0.8);
}

void main() {
  vec3 n = normalize(vNormal);
  vec3 sun = normalize(uSunDir);
  float diff = max(dot(n, sun), 0.0);
  float relief = clamp(uRelief, 0.0, 1.0);
  float sh = mix(1.0, shadowFactor(vWorld, n), relief);
  float light = 0.44 + 0.16 * n.y;
  vec3 ambient = uAmbientColor * light;
  vec3 direct = uSunColor * diff * 0.68 * sh;
  vec3 col3d = vColor * (ambient + direct);
  col3d += vec3(0.10, 0.08, 0.03) * diff * sh * relief;
  // Flat political-map look when the camera is top-down and zoomed out.
  vec3 col2d = vColor * 1.06;
  vec3 col = mix(col2d, col3d, smoothstep(0.0, 0.62, relief));
  col = mix(col, vec3(1.0, 0.86, 0.48), uHighlight * 0.28);
  float dist = length(vWorld - uCameraPos);
  float haze = 1.0 - exp(-dist * max(0.0, uFogDensity) * 0.16);
  col = mix(col, uFogColor, clamp(haze * relief * 0.55, 0.0, 0.35));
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
void main() {
  float relief = clamp(uRelief, 0.0, 1.0);
  float ripple = sin(vWorld.x * 48.0 + vWorld.z * 37.0 + uTime * 1.1) * 0.5 + 0.5;
  float sparkle = smoothstep(0.88, 1.0, ripple) * 0.045 * uWaterQuality * relief;
  vec3 deep = vec3(0.075, 0.155, 0.235);
  vec3 shallow = vec3(0.115, 0.245, 0.31);
  float distFromCentre = clamp(length(vWorld.xz * vec2(0.35, 0.55)), 0.0, 1.0);
  vec3 col = mix(shallow, deep, smoothstep(0.06, 0.72, distFromCentre));
  // Flat map mode uses a clean navy sea; relief brings waves and depth gradient back.
  col = mix(vec3(0.078, 0.152, 0.232), col, 0.25 + 0.75 * relief);
  col += vec3(0.10, 0.13, 0.11) * vWaveH * 6.0 * uWave * relief;
  col += vec3(sparkle);
  float edgeFade = (1.0 - smoothstep(3.1, 3.55, abs(vWorld.x))) * (1.0 - smoothstep(2.1, 2.45, abs(vWorld.z)));
  outColor = vec4(col, 0.96 * edgeFade);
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
