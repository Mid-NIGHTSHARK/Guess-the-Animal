export const VERTEX_SHADER_SOURCE = `#version 300 es
precision highp float;

layout(location = 0) in vec2 aPosition;
out vec2 vUv;

void main() {
  // Convert clip space (-1..1) to top-left origin UV (0..1)
  vUv = vec2(aPosition.x * 0.5 + 0.5, 0.5 - aPosition.y * 0.5);
  gl_Position = vec4(aPosition, 0.0, 1.0);
}
`;

export const FRAGMENT_SHADER_SOURCE = `#version 300 es
precision highp float;

in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uTexture;
uniform vec2 uResolution;
uniform vec2 uImageRes;
uniform vec2 uFocalPoint;
uniform vec2 uPanOffset;
uniform vec2 uPointer;
uniform float uPointerActive;
uniform float uMacroZoom;
uniform float uLoupeRadiusPx;
uniform int uLens;
uniform int uPrevLens;
uniform float uTransition;
uniform float uTime;
uniform float uDarkTheme;
uniform vec3 uBiomeColor;

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float luma(vec3 c) {
  return dot(c, vec3(0.299, 0.587, 0.114));
}

vec2 getCoverSpan() {
  float ca = max(0.001, uResolution.x / max(1.0, uResolution.y));
  float ia = max(0.001, uImageRes.x / max(1.0, uImageRes.y));
  return vec2(min(1.0, ca / ia), min(1.0, ia / ca));
}

vec2 getContainSpan(float plateScale) {
  float ca = max(0.001, uResolution.x / max(1.0, uResolution.y));
  float ia = max(0.001, uImageRes.x / max(1.0, uImageRes.y));
  return vec2(max(1.0, ca / ia), max(1.0, ia / ca)) / plateScale;
}

float computeSobel(vec2 uv, vec2 pxStep) {
  float tl = luma(texture(uTexture, clamp(uv + vec2(-pxStep.x, -pxStep.y), 0.0, 1.0)).rgb);
  float tc = luma(texture(uTexture, clamp(uv + vec2(0.0, -pxStep.y), 0.0, 1.0)).rgb);
  float tr = luma(texture(uTexture, clamp(uv + vec2(pxStep.x, -pxStep.y), 0.0, 1.0)).rgb);
  float ml = luma(texture(uTexture, clamp(uv + vec2(-pxStep.x, 0.0), 0.0, 1.0)).rgb);
  float mr = luma(texture(uTexture, clamp(uv + vec2(pxStep.x, 0.0), 0.0, 1.0)).rgb);
  float bl = luma(texture(uTexture, clamp(uv + vec2(-pxStep.x, pxStep.y), 0.0, 1.0)).rgb);
  float bc = luma(texture(uTexture, clamp(uv + vec2(0.0, pxStep.y), 0.0, 1.0)).rgb);
  float br = luma(texture(uTexture, clamp(uv + vec2(pxStep.x, pxStep.y), 0.0, 1.0)).rgb);

  float gx = -tl - 2.0 * ml - bl + tr + 2.0 * mr + br;
  float gy = -tl - 2.0 * tc - tr + bl + 2.0 * bc + br;
  return length(vec2(gx, gy));
}

vec3 sampleMacroLens() {
  float baseZoom = max(2.2, uMacroZoom * 0.66);
  vec2 coverSpan = getCoverSpan();
  vec2 macroSpan = coverSpan / baseZoom;
  vec2 halfSpan = macroSpan * 0.5;
  vec2 center = clamp(uFocalPoint + uPanOffset, halfSpan, vec2(1.0) - halfSpan);

  vec2 fragPx = vUv * uResolution;
  vec2 ptrPx = uPointer * uResolution;
  vec2 deltaPx = fragPx - ptrPx;
  float distPx = length(deltaPx);

  vec2 baseUv = center + (vUv - 0.5) * macroSpan;
  vec2 texStep = 1.25 / max(uImageRes, vec2(1.0));

  // Slightly softened ambient macro field outside the refractive glass loupe
  vec3 softField = (
    texture(uTexture, clamp(baseUv, 0.0, 1.0)).rgb * 0.52 +
    texture(uTexture, clamp(baseUv + vec2(texStep.x, 0.0), 0.0, 1.0)).rgb * 0.12 +
    texture(uTexture, clamp(baseUv - vec2(texStep.x, 0.0), 0.0, 1.0)).rgb * 0.12 +
    texture(uTexture, clamp(baseUv + vec2(0.0, texStep.y), 0.0, 1.0)).rgb * 0.12 +
    texture(uTexture, clamp(baseUv - vec2(0.0, texStep.y), 0.0, 1.0)).rgb * 0.12
  );

  // Subtle ambient vignette keeping focus inside the macro field
  float fieldVig = 1.0 - smoothstep(0.32, 0.85, length(vUv - 0.5)) * 0.36;
  vec3 outsideColor = softField * fieldVig * 0.82;

  float loupeMask = 1.0 - smoothstep(uLoupeRadiusPx - 1.5, uLoupeRadiusPx + 0.5, distPx);

  if (loupeMask <= 0.001) {
    return outsideColor;
  }

  float r = clamp(distPx / max(1.0, uLoupeRadiusPx), 0.0, 1.0);
  // Pincushion magnification curve: center reaches full uMacroZoom
  float extraZoom = max(1.25, uMacroZoom / baseZoom);
  float pincushion = 1.0 / (extraZoom * (1.0 - 0.16 * r * r));

  vec2 ptrMacroUv = center + (uPointer - 0.5) * macroSpan;
  vec2 loupeBaseOffset = (vUv - uPointer) * macroSpan * pincushion;

  // Rim chromatic aberration (subtle RGB radial dispersion near lens edge)
  vec2 dir = distPx > 0.5 ? (deltaPx / distPx) : vec2(0.0);
  float caAmt = smoothstep(0.45, 1.0, r) * 0.0022;
  vec2 caOffset = dir * caAmt;

  vec2 uvR = clamp(ptrMacroUv + loupeBaseOffset + caOffset, 0.0, 1.0);
  vec2 uvG = clamp(ptrMacroUv + loupeBaseOffset, 0.0, 1.0);
  vec2 uvB = clamp(ptrMacroUv + loupeBaseOffset - caOffset, 0.0, 1.0);

  vec3 glassColor = vec3(
    texture(uTexture, uvR).r,
    texture(uTexture, uvG).g,
    texture(uTexture, uvB).b
  );

  // Micro-contrast boost inside glass for crisp fur/scale/feather clarity
  glassColor = clamp((glassColor - 0.5) * 1.06 + 0.5, 0.0, 1.0);

  // Subtle curved lens reflection crescent top-left & inner bezel shadow
  vec2 normLocal = deltaPx / max(1.0, uLoupeRadiusPx);
  float crescent = smoothstep(0.55, 0.85, dot(-normLocal, normalize(vec2(0.7, 0.7)))) *
    smoothstep(0.65, 0.96, r) * 0.09;
  glassColor += vec3(crescent);

  // Dark optical bezel rim & brass ring edge
  float innerShade = smoothstep(0.91, 1.0, r) * 0.24;
  glassColor *= (1.0 - innerShade);

  float rimLine = smoothstep(uLoupeRadiusPx - 2.2, uLoupeRadiusPx - 0.9, distPx) *
    (1.0 - smoothstep(uLoupeRadiusPx - 0.9, uLoupeRadiusPx + 0.5, distPx));
  vec3 brassRim = mix(vec3(0.659, 0.494, 0.204), vec3(0.788, 0.643, 0.361), uDarkTheme);

  vec3 combined = mix(outsideColor, glassColor, loupeMask);
  combined = mix(combined, brassRim, rimLine * 0.88);
  return combined;
}

vec3 sampleEtchingLens() {
  vec2 span = getContainSpan(0.95);
  vec2 uv = 0.5 + (vUv - 0.5) * span;
  vec2 fragPx = vUv * uResolution;

  vec3 paperCol = mix(vec3(0.953, 0.933, 0.886), vec3(0.075, 0.088, 0.078), uDarkTheme);
  vec3 inkCol = mix(vec3(0.114, 0.102, 0.086), vec3(0.910, 0.890, 0.835), uDarkTheme);
  vec3 accentCol = mix(vec3(0.32, 0.25, 0.16), vec3(0.788, 0.643, 0.361), uDarkTheme);

  // Subtle paper tooth
  float grain = (hash21(floor(fragPx * 0.75)) - 0.5) * 0.035;
  paperCol += grain;

  if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) {
    // Hairline engraving plate frame border
    vec2 distOut = max(vec2(0.0) - uv, uv - vec2(1.0));
    float borderLine = 1.0 - smoothstep(0.002, 0.006, max(distOut.x, distOut.y));
    return mix(paperCol, inkCol, borderLine * 0.25);
  }

  vec2 texStep = 1.15 / max(uImageRes, vec2(1.0));
  float lum = luma(texture(uTexture, uv).rgb);
  float edge = computeSobel(uv, texStep);

  // Crisp copperplate contours + fine intaglio hatching + micro stipple
  float contour = smoothstep(0.11, 0.46, edge);
  float hatchA = sin((fragPx.x + fragPx.y) * 1.18);
  float hatchB = sin((fragPx.x - fragPx.y) * 1.18);
  float stipple = hash21(floor(fragPx));

  float midHatch = smoothstep(0.68, 0.22, lum) * smoothstep(0.15, 0.65, hatchA * 0.5 + 0.5);
  float deepHatch = smoothstep(0.36, 0.06, lum) * smoothstep(0.25, 0.75, hatchB * 0.5 + 0.5);
  float dotShade = smoothstep(0.55, 0.10, lum) * step(0.62, stipple) * 0.45;

  float ink = clamp(contour * 0.92 + midHatch * 0.48 + deepHatch * 0.52 + dotShade, 0.0, 1.0);
  vec3 toneInk = mix(inkCol, accentCol, contour * 0.18 * uDarkTheme);
  return mix(paperCol, toneInk, ink);
}

vec3 ironbowRamp(float t) {
  vec3 c0 = vec3(0.039, 0.024, 0.145); // Deep indigo
  vec3 c1 = vec3(0.302, 0.071, 0.451); // Royal violet
  vec3 c2 = vec3(0.769, 0.118, 0.239); // Crimson
  vec3 c3 = vec3(0.961, 0.620, 0.043); // Amber
  vec3 c4 = vec3(1.000, 0.984, 0.910); // White-hot

  if (t < 0.25) return mix(c0, c1, t / 0.25);
  if (t < 0.52) return mix(c1, c2, (t - 0.25) / 0.27);
  if (t < 0.78) return mix(c2, c3, (t - 0.52) / 0.26);
  return mix(c3, c4, (t - 0.78) / 0.22);
}

vec3 sampleThermalLens() {
  vec2 span = getContainSpan(0.95);
  vec2 uv = 0.5 + (vUv - 0.5) * span;
  vec2 fragPx = vUv * uResolution;

  float scanline = sin(fragPx.y * 1.65 - uTime * 2.5) * 0.025;
  float sensorNoise = (hash21(fragPx + fract(uTime) * 37.0) - 0.5) * 0.028;

  if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) {
    vec3 bgTherm = ironbowRamp(clamp(0.06 + scanline * 0.5, 0.0, 1.0));
    return bgTherm;
  }

  vec2 px = 2.6 / max(uImageRes, vec2(1.0));
  vec3 cCenter = texture(uTexture, uv).rgb;
  vec3 cAvg = (
    cCenter +
    texture(uTexture, clamp(uv + vec2(px.x, 0.0), 0.0, 1.0)).rgb +
    texture(uTexture, clamp(uv - vec2(px.x, 0.0), 0.0, 1.0)).rgb +
    texture(uTexture, clamp(uv + vec2(0.0, px.y), 0.0, 1.0)).rgb +
    texture(uTexture, clamp(uv - vec2(0.0, px.y), 0.0, 1.0)).rgb
  ) * 0.2;

  float lCenter = luma(cCenter);
  float lAvg = luma(cAvg);
  float edge = computeSobel(uv, 1.2 / max(uImageRes, vec2(1.0)));

  // Biological thermal signature: warm saturation + local core contrast + edge definition
  float chromaWarmth = clamp((cCenter.r - cCenter.b) * 0.35 + 0.15, -0.15, 0.25);
  float subjectProximity = 1.0 - smoothstep(0.15, 0.78, length(uv - 0.5));
  float heat = clamp(
    0.16 + lAvg * 0.56 + (lCenter - lAvg) * 0.35 + edge * 0.26 + chromaWarmth + subjectProximity * 0.16 + scanline + sensorNoise,
    0.0,
    1.0
  );

  vec3 col = ironbowRamp(heat);
  // Subtle optical vignette
  float vig = 1.0 - smoothstep(0.45, 0.92, length(vUv - 0.5)) * 0.24;
  return col * vig;
}

vec3 sampleScaleLens() {
  vec2 span = getContainSpan(0.88);
  vec2 uv = 0.5 + (vUv - 0.5) * span;
  vec2 fragPx = vUv * uResolution;

  vec3 plateBg = mix(vec3(0.941, 0.918, 0.863), vec3(0.078, 0.092, 0.084), uDarkTheme);
  vec3 gridLineCol = mix(vec3(0.090, 0.098, 0.094), vec3(0.925, 0.910, 0.875), uDarkTheme);
  vec3 silFill = mix(vec3(0.105, 0.120, 0.115), vec3(0.180, 0.205, 0.190), uDarkTheme);
  vec3 rimGlow = mix(uBiomeColor * 0.85 + vec3(0.15), vec3(0.788, 0.643, 0.361), 0.45);

  // Subtle metric millimeter grid across background plate
  vec2 gridMajor = abs(fract(fragPx / 64.0) - 0.5);
  vec2 gridMinor = abs(fract(fragPx / 16.0) - 0.5);
  float isMajor = 1.0 - smoothstep(0.0, 0.025, min(gridMajor.x, gridMajor.y));
  float isMinor = 1.0 - smoothstep(0.0, 0.04, min(gridMinor.x, gridMinor.y));
  vec3 bgWithGrid = mix(plateBg, gridLineCol, isMinor * 0.035 + isMajor * 0.09);

  if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) {
    return bgWithGrid;
  }

  vec2 texStep = 1.35 / max(uImageRes, vec2(1.0));
  vec3 texCol = texture(uTexture, uv).rgb;
  float lum = luma(texCol);
  float edge = computeSobel(uv, texStep);

  // High-contrast graphic silhouette extraction + crisp rim contours
  float softTone = smoothstep(0.68, 0.24, lum);
  float rim = smoothstep(0.14, 0.50, edge);
  float centerWeight = 1.0 - smoothstep(0.28, 0.72, length(uv - vec2(0.5)));

  float silhouetteAlpha = clamp(softTone * 0.82 + rim * 0.42 + centerWeight * 0.12, 0.0, 1.0);
  // Softly fade frame borders into plate background
  float edgeFade = smoothstep(0.0, 0.04, uv.x) * smoothstep(1.0, 0.96, uv.x) *
    smoothstep(0.0, 0.04, uv.y) * smoothstep(1.0, 0.96, uv.y);

  vec3 bodyShade = mix(silFill, silFill * 0.72 + uBiomeColor * 0.22, 0.35);
  vec3 plateSubject = mix(bgWithGrid, bodyShade, silhouetteAlpha * 0.88 * edgeFade);
  plateSubject = mix(plateSubject, rimGlow, rim * 0.72 * edgeFade);
  return plateSubject;
}

vec3 sampleRevealLens(float irisOpen) {
  vec2 span = getContainSpan(0.95);
  vec2 uv = 0.5 + (vUv - 0.5) * span;

  vec3 matBg = mix(vec3(0.098, 0.105, 0.100), vec3(0.055, 0.062, 0.058), uDarkTheme);
  vec3 photoCol = matBg;

  if (uv.x >= 0.0 && uv.x <= 1.0 && uv.y >= 0.0 && uv.y <= 1.0) {
    photoCol = texture(uTexture, uv).rgb;
    // Crisp hairline mat bevel
    vec2 edgeDist = min(uv, 1.0 - uv);
    float bevel = 1.0 - smoothstep(0.0, 0.004, min(edgeDist.x, edgeDist.y));
    photoCol = mix(photoCol, vec3(0.788, 0.643, 0.361), bevel * 0.35);
  }

  if (irisOpen >= 0.995) {
    return photoCol;
  }

  // Mechanical 8-blade octagonal camera iris aperture wipe
  vec2 p = (vUv - 0.5) * vec2(uResolution.x / max(1.0, uResolution.y), 1.0);
  float angle = atan(p.y, p.x);
  float bladeStep = 3.14159265 / 4.0;
  float sectorAngle = mod(angle + bladeStep * 0.5, bladeStep) - bladeStep * 0.5;
  float polyDist = length(p) * cos(sectorAngle);

  float maxRadius = length(vec2(uResolution.x / max(1.0, uResolution.y), 1.0) * 0.55);
  float openRadius = irisOpen * maxRadius;
  float mask = 1.0 - smoothstep(openRadius - 0.008, openRadius + 0.008, polyDist);
  float bladeEdge = smoothstep(openRadius - 0.014, openRadius - 0.004, polyDist) *
    (1.0 - smoothstep(openRadius - 0.004, openRadius + 0.006, polyDist));

  vec3 shutterColor = vec3(0.07, 0.075, 0.072);
  vec3 brassBlade = vec3(0.68, 0.52, 0.24);
  vec3 outCol = mix(shutterColor, photoCol, mask);
  return mix(outCol, brassBlade, bladeEdge * 0.75);
}

vec3 renderLens(int lensId, float transVal) {
  if (lensId == 0) return sampleMacroLens();
  if (lensId == 1) return sampleEtchingLens();
  if (lensId == 2) return sampleThermalLens();
  if (lensId == 3) return sampleScaleLens();
  return sampleRevealLens(transVal);
}

void main() {
  if (uLens == 4) {
    // Full aperture reveal uses mechanical camera-iris radial wipe directly
    vec3 prevCol = uPrevLens == 4 ? sampleRevealLens(1.0) : renderLens(uPrevLens, 1.0);
    vec2 p = (vUv - 0.5) * vec2(uResolution.x / max(1.0, uResolution.y), 1.0);
    float angle = atan(p.y, p.x);
    float bladeStep = 3.14159265 / 4.0;
    float sectorAngle = mod(angle + bladeStep * 0.5, bladeStep) - bladeStep * 0.5;
    float polyDist = length(p) * cos(sectorAngle);
    float maxRadius = length(vec2(uResolution.x / max(1.0, uResolution.y), 1.0) * 0.55);
    float openRadius = uTransition * maxRadius;
    float mask = 1.0 - smoothstep(openRadius - 0.008, openRadius + 0.008, polyDist);
    float bladeEdge = smoothstep(openRadius - 0.014, openRadius - 0.004, polyDist) *
      (1.0 - smoothstep(openRadius - 0.004, openRadius + 0.006, polyDist));
    vec3 revealCol = sampleRevealLens(1.0);
    vec3 brassBlade = vec3(0.72, 0.55, 0.25);
    vec3 mixed = mix(prevCol, revealCol, mask);
    fragColor = vec4(mix(mixed, brassBlade, bladeEdge * 0.7 * (1.0 - step(0.99, uTransition))), 1.0);
    return;
  }

  vec3 currCol = renderLens(uLens, uTransition);
  if (uTransition >= 0.999 || uPrevLens == uLens) {
    fragColor = vec4(currCol, 1.0);
    return;
  }

  vec3 prevCol = renderLens(uPrevLens, 1.0);
  // Subtle aperture dip at midpoint of non-reveal transitions
  float shutterDip = 1.0 - sin(uTransition * 3.14159265) * 0.28;
  vec3 blended = mix(prevCol, currCol, smoothstep(0.0, 1.0, uTransition)) * shutterDip;
  fragColor = vec4(blended, 1.0);
}
`;
