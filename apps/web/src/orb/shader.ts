export const shellCount = 4;
export const ribbonCount = 5;
export const waveNumber = 2.26;

export const vertexSource = `#version 300 es
void main() {
  vec2 corner = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  gl_Position = vec4(corner * 2.0 - 1.0, 0.0, 1.0);
}`;

// Orb space: y up, one unit is half the canvas height divided by the zoom.
export const fragmentSource = `#version 300 es
precision highp float;

uniform vec2 uResolution;
uniform float uZoom;
uniform vec4 uShell[${shellCount}];
uniform vec4 uShellWidth[${shellCount}];
uniform vec4 uShellShape[${shellCount}];
uniform vec4 uRibbon[${ribbonCount}];
uniform vec4 uRibbonLook[${ribbonCount}];
uniform vec4 uWave;
uniform vec4 uMidline;
uniform vec4 uCore;
uniform vec4 uLight;
uniform vec4 uGlow;

out vec4 outColor;

const vec3 cyan = vec3(0.0, 0.62, 1.0);
const vec3 azure = vec3(0.0, 0.25, 1.0);
const vec3 blue = vec3(0.07, 0.1, 1.0);
const vec3 violet = vec3(0.28, 0.06, 1.0);
const vec3 magenta = vec3(0.36, 0.03, 1.0);
const vec3 pink = vec3(0.62, 0.12, 1.0);
const float rimGain = 5.0;
const float waveNumber = ${waveNumber};

// Blue carries most of the energy everywhere so the tone map keeps colors saturated
// until they are very bright.
vec3 palette(float u) {
  vec3 c = mix(cyan, azure, smoothstep(-0.95, -0.35, u));
  c = mix(c, blue, smoothstep(-0.4, 0.05, u));
  c = mix(c, violet, smoothstep(0.0, 0.45, u));
  return mix(c, magenta, smoothstep(0.45, 1.1, u));
}

// Generalized Gaussian with separate left and right widths: value and slope.
vec2 bump(float u, float center, float left, float right, float power) {
  float w = u < center ? left : right;
  float x = (u - center) / w;
  float ax = max(abs(x), 1e-4);
  float e = pow(ax, power);
  float value = exp(-e);
  return vec2(value, -value * power * e / ax * sign(x) / w);
}

// Glass rims catch more light where the outline is steep; skew 1 lights only the right side.
float rimLight(vec2 normal, float skew) {
  return 0.45 + 0.55 * mix(abs(normal.x), normal.x, skew);
}

// A crisp line in a soft band, a sheet of light on the inner side (s < 0) and a short glow outside.
// Higher powers of the rim light keep the deep glow on the flanks and the tops crisp.
vec2 edge(float s, float width, float light, float sheet) {
  float lit = light * light;
  float line = exp(-s * s / (width * width)) * (0.5 + 0.5 * light) + 0.7 * lit * exp(-s * s / 0.0006);
  return vec2(line, s < 0.0
    ? sheet * (1.8 * lit * exp(s / 0.06) + 0.55 * lit * lit * exp(s / 0.2))
    : light * (0.3 * exp(-s / 0.025) + 0.12 * exp(-s / 0.1)));
}

void main() {
  float px = 2.0 / (uResolution.y * uZoom);
  vec2 p = (gl_FragCoord.xy - 0.5 * uResolution) * px;
  float u = p.x;
  // Hue sweep while thinking.
  float hue = uLight.w + uLight.x * sin(2.4 * u - uCore.w);
  float base = uMidline.x;
  float lineWidth = max(0.007, 0.9 * px);
  float ribbonWidth = max(0.006, 0.85 * px);
  vec3 tint = palette(u + hue);

  vec4 shells = vec4(0.0);
  float fill = 0.0;
  for (int i = 0; i < ${shellCount}; i++) {
    vec4 shell = uShell[i];
    vec4 width = uShellWidth[i];
    vec4 shape = uShellShape[i];
    vec2 dome = bump(u, shell.x, width.x, width.y, shape.x);
    vec2 bowl = bump(u, shell.x + shape.z, width.z, width.w, shape.y);
    float topSlope = shell.y * dome.y;
    float bottomSlope = -shell.z * bowl.y;
    float topStretch = sqrt(1.0 + topSlope * topSlope);
    float bottomStretch = sqrt(1.0 + bottomSlope * bottomSlope);
    // Vertical offsets divided by the stretch approximate the distance to the curve.
    float above = (p.y - base - shell.y * dome.x) / topStretch;
    float below = (base - shell.z * bowl.x - p.y) / bottomStretch;
    float topRim = rimLight(vec2(-topSlope, 1.0) / topStretch, 0.0);
    float bottomRim = rimLight(vec2(bottomSlope, -1.0) / bottomStretch, 0.7);
    // Rims fade where the shell thins into the tails.
    vec2 top = edge(above, lineWidth, topRim, shape.w) * smoothstep(0.12, 0.5, dome.x);
    vec2 bottom = edge(below, lineWidth, bottomRim, shape.w) * smoothstep(0.12, 0.5, bowl.x);
    shells += shell.w * vec4(top, bottom);
    fill += shell.w * shape.w * smoothstep(lineWidth, -lineWidth, above) * smoothstep(lineWidth, -lineWidth, below);
  }
  float shimmer = 1.0 + uLight.z * sin(5.0 * u - uWave.y);
  float warm = smoothstep(0.15, 0.6, u + hue);
  vec3 lineTint = palette(u + hue - 0.25 * smoothstep(0.2, -0.6, u));
  vec3 light = shimmer * rimGain * (lineTint * shells.x + tint * shells.y
    + mix(lineTint, pink, 0.6 * warm) * shells.z + mix(tint, pink, 0.25 * warm) * shells.w);
  // Glass body, fuller in the bowl.
  float body = fill * (0.17 + 0.1 * smoothstep(0.05, -0.35, p.y - base));
  light += mix(vec3(0.06, 0.08, 1.0), vec3(0.36, 0.04, 1.0), smoothstep(-0.6, 0.6, u + hue)) * body * uGlow.z;
  light += vec3(0.9, 0.95, 1.0) * max(shells.x + shells.z - 1.0, 0.0) * 4.0 * shimmer;

  float mid = base - uMidline.y * exp(-pow((u - uMidline.z) / uMidline.w, 2.0));
  float envelope = mix(uWave.z, uWave.w, smoothstep(-0.5, 0.7, u)) * exp(-pow(abs(u) / 1.3, 6.0));
  float ripple = exp(-pow(u / 0.95, 4.0));
  float fade = exp(-pow(abs(u) / 1.16, 8.0));
  float previous = 0.0;
  for (int i = 0; i < ${ribbonCount}; i++) {
    vec4 ribbon = uRibbon[i];
    vec4 look = uRibbonLook[i];
    float offset = envelope * ribbon.x * sin(waveNumber * (u - uWave.x) + ribbon.y)
      + ripple * ribbon.z * sin(look.z * u - ribbon.w);
    float f = p.y - mid - offset;
    // Dividing by the screen-space gradient turns the offset into a distance to the curve.
    float d = f / max(length(vec2(dFdx(f), dFdy(f))) / px, 1.0);
    float line = exp(-d * d / (ribbonWidth * ribbonWidth)) * look.y;
    // The sheet hangs toward the midline and vanishes where the ribbon crosses it.
    float s = d * sign(offset);
    float sheet = s < 0.0 ? smoothstep(0.03, 0.14, abs(offset)) * exp(s / 0.065) : 0.0;
    // Odd ribbons are soft edges that close a band with the bright one before them.
    float band = (i % 2 == 1 && previous * f < 0.0) ? 0.3 : 0.0;
    previous = f;
    float pinkness = look.w * smoothstep(0.1, 0.6, u + hue);
    vec3 ribbonTint = mix(palette(u + hue), pink, pinkness);
    vec3 sheetTint = mix(tint, pink, pinkness * 0.7);
    light += look.x * fade * ((line + look.y * 0.3 * exp(-abs(d) / 0.02)) * ribbonTint * 3.0
      + (sheet + band) * sheetTint * 2.0 + vec3(0.35) * line);
  }

  // Hot spot where the ribbons cross.
  vec2 core = (p - uCore.xy) / vec2(0.13, 0.05);
  vec2 flare = (p - uCore.xy) / vec2(0.28, 0.13);
  float spread = 1.0 + dot(flare, flare);
  light += uCore.z * (vec3(1.0) * exp(-dot(core, core)) * 5.0
    + mix(pink, vec3(1.0, 0.62, 1.0), 0.35) * 1.9 / (spread * spread));

  vec2 halo = (p - vec2(0.1, 0.0)) / vec2(1.2, 0.85);
  light += palette(u * 0.3 + 0.2 + hue) * uGlow.x * 0.3 * exp(-dot(halo, halo) * 1.3);
  float streakCore = exp(-pow((p.y + 0.875) / 0.042, 2.0));
  float streak = streakCore * 3.6 + exp(-pow((p.y + 0.92) / 0.12, 2.0)) * 1.5;
  light += mix(palette(u * 1.3 + 0.1 + hue), vec3(0.5, 0.7, 1.0), 0.35 * streakCore)
    * uGlow.y * streak * exp(-pow(u / 0.6, 2.0));

  // Fade out toward the canvas border so the glow never shows a hard edge.
  vec2 uv = gl_FragCoord.xy / uResolution;
  vec2 border = min(uv, 1.0 - uv) * vec2(uResolution.x / uResolution.y, 1.0);
  light *= smoothstep(0.0, 0.3, border.x) * smoothstep(0.0, 0.2, border.y);

  light = mix(vec3(dot(light, vec3(0.25, 0.45, 0.3))), light, uLight.y);

  // Soft tone map: bright light saturates toward white instead of clipping.
  vec3 color = 1.0 - exp(-uGlow.w * light);
  outColor = vec4(color, max(color.r, max(color.g, color.b)));
}`;
