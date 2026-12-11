/**
 * Custom GLSL shaders for continuous compositional zoom & particle morphing.
 *
 * As `uMix` moves from 0.0 (Rung A) to 1.0 (Rung B):
 * 1. Rung A shrinks down (`1.0 -> 0.22`) and replicates/translates outward to
 *    constituent `aAnchorB` sub-centers of Rung B — so the viewer literally sees
 *    multiple miniature copies of Layer N assembling into Layer N+1!
 * 2. Those miniature clusters unfurl smoothly into `aPosB`, accompanied by a
 *    subtle orbital curl arc and a binding-energy luminosity pulse.
 */

export const PARTICLE_VERTEX_SHADER = /* glsl */ `
attribute vec3 aPosB;
attribute vec3 aColA;
attribute vec3 aColB;
attribute vec3 aMetaA;
attribute vec3 aMetaB;
attribute vec3 aAnchorB;

uniform float uMix;
uniform float uTime;
uniform float uPixelRatio;
uniform float uBaseScale;

varying vec3 vColor;
varying float vAlpha;

void main() {
    float t = clamp(uMix, 0.0, 1.0);

    // Stage 1: Rung A shrinks into miniature constituent copies centered at aAnchorB
    float shrinkPhase = smoothstep(0.0, 0.62, t);
    float subScale = mix(1.0, 0.22, shrinkPhase);
    vec3 replicaPos = position * subScale + aAnchorB * smoothstep(0.0, 0.56, t);

    // Stage 2: Miniature copies bind and unfurl into Rung B's full 3D architecture
    float unfurlPhase = smoothstep(0.26, 0.98, t);
    vec3 morphed = mix(replicaPos, aPosB, unfurlPhase);

    // Coherent orbital arc during mid-transition so particles never pass flatly through center
    float midArc = sin(t * 3.14159265);
    float seed = mix(aMetaA.y, aMetaB.y, t);
    vec3 swirlAxis = normalize(vec3(sin(seed * 12.56), cos(seed * 9.42), sin(seed * 6.28)) + vec3(0.001));
    morphed += cross(swirlAxis, morphed) * (0.14 * midArc);

    // Continuous living motion even when paused at any fractional or integer z
    float role = mix(aMetaA.z, aMetaB.z, t);
    float breath = sin(uTime * 1.6 + seed * 6.28318) * 0.035;
    if (role > 0.5 && role < 1.5) {
        // Orbital drift around Y/Z
        float ang = uTime * 0.22 * (0.6 + seed * 0.8);
        float ca = cos(ang * 0.15), sa = sin(ang * 0.15);
        morphed.xz = mat2(ca, -sa, sa, ca) * morphed.xz;
    }
    morphed *= (1.0 + breath);

    // Subtle ambient quantum/energy aura surrounding the solid 3D hero sculpture;
    // expands slightly outward so it frames rather than obscures solid surfaces
    morphed *= 1.18;

    vec4 mvPosition = modelViewMatrix * vec4(morphed, 1.0);
    gl_Position = projectionMatrix * mvPosition;

    float ptSize = mix(aMetaA.x, aMetaB.x, unfurlPhase);
    ptSize *= (0.85 + 0.45 * midArc);

    float dist = max(1.2, -mvPosition.z);
    gl_PointSize = clamp((ptSize * uBaseScale * uPixelRatio) / dist, 1.0, 11.0);

    vec3 baseCol = mix(aColA, aColB, smoothstep(0.15, 0.88, t));
    vColor = baseCol * (0.65 + 0.45 * midArc);
    // Subtle ambient sparkle when resting (0.34), brightening during mid-assembly (0.85)
    vAlpha = clamp(1.18 - (dist / 24.0), 0.12, 0.9) * (0.34 + 0.52 * midArc);
}
`;

export const PARTICLE_FRAGMENT_SHADER = /* glsl */ `
varying vec3 vColor;
varying float vAlpha;

void main() {
    vec2 uv = gl_PointCoord - vec2(0.5);
    float r = length(uv) * 2.0;
    if (r > 1.0) discard;

    // Pinpoint jewel core + controlled exponential aura (prevents additive white-out)
    float core = smoothstep(0.38, 0.0, r);
    float halo = pow(max(0.0, 1.0 - r), 3.0);
    float alpha = (core * 0.30 + halo * 0.09) * vAlpha;

    gl_FragColor = vec4(vColor * (0.52 + core * 0.78), alpha);
}
`;

export const FILAMENT_VERTEX_SHADER = /* glsl */ `
attribute vec3 aLinePosB;
attribute vec3 aLineColA;
attribute vec3 aLineColB;
attribute float aLineProgress;

uniform float uMix;
uniform float uTime;

varying vec3 vColor;
varying float vProgress;
varying float vFade;

void main() {
    float t = clamp(uMix, 0.0, 1.0);
    float ease = smoothstep(0.08, 0.92, t);
    vec3 pos = mix(position, aLinePosB, ease);

    // Subtle harmonic shimmer along binding filaments
    float pulse = sin(aLineProgress * 9.4247 - uTime * 3.4);
    vColor = mix(aLineColA, aLineColB, ease) * (0.82 + 0.35 * max(0.0, pulse));
    vProgress = aLineProgress;

    // Filaments dip slightly during peak cluster-rearrangement then lock bright
    float lockDip = 1.0 - 0.42 * sin(t * 3.14159265);
    vFade = lockDip;

    gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
}
`;

export const FILAMENT_FRAGMENT_SHADER = /* glsl */ `
varying vec3 vColor;
varying float vFade;
uniform float uMix;

void main() {
    // Only shimmer softly during mid-transition between layers so solid 3D models stay crisp at rest
    float transGlow = sin(clamp(uMix, 0.0, 1.0) * 3.14159265);
    gl_FragColor = vec4(vColor * 0.8, (0.02 + 0.16 * transGlow) * vFade);
}
`;
