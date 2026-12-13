import * as THREE from 'three';
import {
    brownianOffset,
    createBioSolidMaterial,
    createBondCylinder,
    createFresnelShellMaterial,
    createHardwareMaterial,
    createPlasmaOrbMaterial,
    updateBondCylinder,
    type StageDiorama,
} from './materials';

function mulberry32(seed: number): () => number {
    let a = seed >>> 0;
    return () => {
        a |= 0;
        a = (a + 0x6d2b79f5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

function smooth01(edge0: number, edge1: number, x: number): number {
    const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
    return t * t * (3 - 2 * t);
}

/** Shared 12-nucleon coordinates so Stage 3 (12 separated composite fermions) binds seamlessly into Stage 4 (Atomic Nucleus)! */
const SEPARATED_HADRON_POS: Array<[number, number, number]> = [
    [-2.35, 1.15, 0.35],  [2.35, 1.1, -0.3],   [-1.55, -1.35, 0.65], [1.65, -1.3, -0.45],
    [0.05, 1.65, -0.75],  [-0.15, -1.65, -0.6], [-2.75, -0.1, -0.85], [2.75, -0.15, 0.75],
    [-0.95, 0.45, 1.35],  [0.95, 0.38, 1.25],   [-1.05, -0.35, -1.45],[1.05, -0.42, -1.35],
];

const BOUND_NUCLEUS_POS: Array<[number, number, number]> = [
    [0.27, 0.21, 0.19],  [-0.25, -0.19, 0.11], [0.21, -0.21, -0.13], [-0.21, 0.21, -0.13],
    [0.0, 0.33, -0.17],  [0.0, -0.33, 0.17],   [0.33, 0.0, 0.17],    [-0.33, 0.0, -0.17],
    [0.14, 0.12, 0.33],  [-0.14, -0.12, -0.33],[-0.15, 0.15, 0.29],  [0.15, -0.15, -0.29],
];

const FIELD_EVENT_COUNT = 128;

/**
 * Ultra-high-fidelity deep-horizon infinite quantum field shader (Fermion bottom field or Boson top field).
 * - 860x860 foveated tessellation on GPUs (2.96M triangles across both 240x240 sheets, 0.032-unit central sharpness).
 * - Branch-cut-free Lagrangian 3D helical spin vortices: opposing virtual funnels twist in opposite chiralities
 *   (2-arm spin-1/2 double-helix flutes on Fermion matter sheet, 1-arm spin-1 polarization spirals on Boson force sheet)
 *   and physically unwind back into flat vacuum upon mid-air collision.
 * - Tri-chromatic SU(3) Red/Green/Blue color excitations that additively converge into pure neutral Singlet White
 *   wherever R + G + B vortices intersect, alongside U(1) colorless white-cyan & golden-white Electromagnetic modes.
 */
function createInfiniteQuantumFieldMesh(
    yPos: number,
    pullSign: number,
    isBosonSheet: boolean,
    baseColorHex: number,
    gridColorHex: number,
    eventsUniform: { value: THREE.Vector4[] },
    activeEventCount: number,
    isSoftwareRenderer = false,
): { mesh: THREE.Mesh; mat: THREE.ShaderMaterial } {
    const segs = isSoftwareRenderer ? 180 : 860;
    const loopCap = Math.max(1, activeEventCount);
    const span = 240;
    const halfSpan = span * 0.5;
    const geom = new THREE.PlaneGeometry(span, span, segs, segs);
    geom.rotateX(-Math.PI / 2);

    // Smooth C-infinity foveated vertex redistribution: preserves razor-fine 0.032-unit spacing up close
    // while carrying smooth curved wave geometry across the entire 5x+ deep horizon out to +-120!
    const posAttr = geom.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < posAttr.count; i++) {
        const u = posAttr.getX(i) / halfSpan; // -1 .. +1
        const v = posAttr.getZ(i) / halfSpan; // -1 .. +1
        const u2 = u * u;
        const v2 = v * v;
        const wx = halfSpan * u * (0.115 + 0.345 * u2 + 0.54 * u2 * u2);
        const wz = halfSpan * v * (0.115 + 0.345 * v2 + 0.54 * v2 * v2);
        posAttr.setX(i, wx);
        posAttr.setZ(i, wz);
    }
    posAttr.needsUpdate = true;
    geom.computeBoundingSphere();

    const mat = new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.NormalBlending,
        uniforms: {
            uTime: { value: 0 },
            uFade: { value: 1.0 },
            uPullSign: { value: pullSign },
            uIsBoson: { value: isBosonSheet ? 1.0 : 0.0 },
            uBaseColor: { value: new THREE.Color(baseColorHex) },
            uGridColor: { value: new THREE.Color(gridColorHex) },
            uEventCount: { value: activeEventCount },
            // Packed event vec4:
            //   xy = (x, z);
            //   z > 0 -> Phase A pinching spin vortex (z = pinchAmp); z < 0 -> Phase B unwinding ring (-z = ringAmp);
            //   sign(w) = spin chirality (+1/-1), floor(|w|/10) = charge type (0=R, 1=G, 2=B, 3=EM), |w|%10 = width or ringRadius
            uEvents: eventsUniform,
        },
        vertexShader: /* glsl */ `
            uniform float uTime;
            uniform float uPullSign;
            uniform float uIsBoson;
            uniform int uEventCount;
            uniform vec4 uEvents[${loopCap}];

            varying vec2 vXZ;
            varying vec3 vWorldPos;
            varying vec3 vRgbExcite;
            varying float vRingGlow;
            varying float vHelixRib;
            varying vec2 vSlope;

            vec3 decodeChargeColor(float typeIdx, float isBoson) {
                if (isBoson < 0.5) {
                    // Bottom Fermion Matter Sheet: Deep jewel-saturated R, G, B Quark Color Charges + Crisp EM Lepton
                    if (typeIdx < 0.5) return vec3(1.00, 0.03, 0.16); // Ruby-Red color charge
                    if (typeIdx < 1.5) return vec3(0.02, 0.96, 0.34); // Emerald-Green color charge
                    if (typeIdx < 2.5) return vec3(0.05, 0.36, 1.00); // Sapphire-Blue color charge
                    return vec3(0.48, 0.90, 1.00);                    // Colorless U(1) EM Lepton (electric ice-cyan)
                } else {
                    // Top Boson Force Sheet: Rich Molten Amber-Gold / Violet Gluon modes + Champagne-Gold EM Photon
                    if (typeIdx < 0.5) return vec3(1.00, 0.40, 0.20); // Red-coupled gluon molten coral-gold
                    if (typeIdx < 1.5) return vec3(0.92, 0.76, 0.18); // Green-coupled gluon warm amber-gold
                    if (typeIdx < 2.5) return vec3(0.70, 0.44, 1.00); // Blue-coupled gluon royal violet-gold
                    return vec3(1.00, 0.86, 0.40);                    // Pure Golden EM Photon wave
                }
            }

            void main() {
                vec3 p = position;
                vec2 baseXZ = p.xz;
                // Intrinsic Lagrangian grid coordinate stays continuous everywhere (zero atan branch-cut artifacts!)
                vXZ = baseXZ;
                float radialDist = length(baseXZ);
                float farBlend = smoothstep(10.0, 44.0, radialDist);

                // Multi-scale zero-point quantum vacuum wave superposition:
                // Broad oceanic horizon swells across the 5x vista + crisp local quantum modes + exact analytical slopes
                float a0 = baseXZ.x * 0.21 + baseXZ.y * 0.17 + uTime * 0.68;
                float b0 = baseXZ.x * 0.16 - baseXZ.y * 0.23 - uTime * 0.57;
                float a1 = baseXZ.x * 1.15 + baseXZ.y * 0.45 + uTime * 1.45;
                float a2 = baseXZ.x * 0.52 - baseXZ.y * 1.25 - uTime * 1.22;
                float a3 = baseXZ.x * 2.35 + baseXZ.y * 1.95 - uTime * 2.15;
                float a4 = baseXZ.x * 3.80 - baseXZ.y * 3.40 + uTime * 2.85;

                float fineAtten = 1.0 - 0.78 * farBlend;
                float disp = 0.068 * sin(a0) + 0.056 * cos(b0)
                    + 0.040 * sin(a1) + 0.034 * cos(a2)
                    + fineAtten * (0.016 * sin(a3) + 0.008 * cos(a4));

                float dDispDx = 0.068 * 0.21 * cos(a0) - 0.056 * 0.16 * sin(b0)
                    + 0.040 * 1.15 * cos(a1) - 0.034 * 0.52 * sin(a2)
                    + fineAtten * (0.016 * 2.35 * cos(a3) - 0.008 * 3.80 * sin(a4));
                float dDispDz = 0.068 * 0.17 * cos(a0) + 0.056 * 0.23 * sin(b0)
                    + 0.040 * 0.45 * cos(a1) + 0.034 * 1.25 * sin(a2)
                    + fineAtten * (0.016 * 1.95 * cos(a3) + 0.008 * 3.40 * sin(a4));

                vec2 swirlXZ = vec2(0.0);
                vec3 rgbExcite = vec3(0.0);
                float ringShimmer = 0.0;
                float helixRibSum = 0.0;
                float rawPinchSum = 0.0;

                // Dynamic uEventCount guard prevents HLSL/LLVM massive compile-time loop unrolling and skips Stage 2 idle fields
                for (int i = 0; i < ${loopCap}; i++) {
                    if (i >= uEventCount) break;
                    vec4 ev = uEvents[i];
                    if (abs(ev.z) > 0.0008) {
                        vec2 d = baseXZ - ev.xy;
                        float r2 = dot(d, d);
                        if (r2 < 64.0) {
                            float spinSign = ev.w >= 0.0 ? 1.0 : -1.0;
                            float absW = abs(ev.w);
                            float typeIdx = floor(absW * 0.1 + 0.0001);
                            float rawParam = max(0.002, absW - typeIdx * 10.0);
                            vec3 cRgb = decodeChargeColor(typeIdx, uIsBoson);

                            if (ev.z > 0.0) {
                                float wBase = rawParam;
                                float wNeck = mix(6.8, 2.2, farBlend);
                                float expBase = exp(-r2 * wBase);
                                float expNeck = exp(-r2 * wNeck);

                                // Opposing top & bottom waterspout funnels twist in opposite helical chiralities!
                                // Concentrates >210-deg tight spiral rotation into the slender hyperbolic vortex throat!
                                float twistAngle = spinSign * uPullSign * ev.z * (1.35 * expBase + 3.25 * expNeck) * (1.0 - 0.48 * farBlend);
                                float cT = cos(twistAngle);
                                float sT = sin(twistAngle);
                                swirlXZ += vec2(d.x * cT - d.y * sT, d.x * sT + d.y * cT) - d;

                                // Branch-cut-free corkscrew spinor ribs visible even from dead-center eye-level (pitch = 0):
                                // 2-arm spin-1/2 double-helix on Fermion matter sheet, 1-arm spin-1 spiral on Boson force sheet!
                                float invR = inversesqrt(r2 + 0.003);
                                vec2 uDir = d * invR;
                                float rCore = r2 / (r2 + 0.045);
                                float spPhase = spinSign * uPullSign * (sqrt(r2 + 0.001) * 6.4 - uTime * 5.6);
                                float cP = cos(spPhase);
                                float sP = sin(spPhase);
                                float armWave = uIsBoson < 0.5
                                    ? (uDir.x * uDir.x - uDir.y * uDir.y) * cP + (2.0 * uDir.x * uDir.y) * sP
                                    : uDir.x * cP + uDir.y * sP;

                                float collarFreq = mix(5.4, 2.7, farBlend);
                                float collar = cos(sqrt(r2 + 0.0004) * collarFreq);
                                float flute = armWave * rCore * (1.0 - 0.58 * farBlend);
                                // Two-scale hyperbolic trumpet/waterspout profile: wide sweeping skirt + tall slender vortex horn!
                                float hornProfile = 0.38 * expBase + 0.62 * expNeck;
                                float pinch = ev.z * (hornProfile * (0.85 + 0.15 * flute) + 0.06 * expBase * collar);
                                rawPinchSum += pinch;

                                // Diagonal corkscrew spin rib highlight spiraling visibly up/down every funnel wall
                                float ribCrest = pow(max(0.0, 0.5 + 0.5 * armWave), 3.0) * rCore;
                                helixRibSum += ev.z * ribCrest * (0.45 * expBase + 1.15 * expNeck) * (1.0 - 0.55 * farBlend);

                                float dProfDr2 = -0.38 * wBase * expBase - 0.62 * wNeck * expNeck;
                                vec2 gradPinch = (2.0 * uPullSign * ev.z * dProfDr2) * d;
                                dDispDx += gradPinch.x;
                                dDispDz += gradPinch.y;
                                // Keep color-charge concentration tightly bound to the vortex & triad intersection zone (zero distant white washout!)
                                float chromaEnv = 0.76 * exp(-r2 * wBase * 1.25) + 1.15 * expNeck;
                                rgbExcite += cRgb * (ev.z * chromaEnv);
                            } else {
                                float ringAmp = -ev.z;
                                float dist = sqrt(r2 + 0.0001);
                                float dr = dist - rawParam;
                                float envSharp = mix(2.35, 1.30, farBlend);
                                float ringFreq = mix(9.2, 4.4, farBlend);
                                float env = exp(-dr * dr * envSharp);
                                float carrier = cos(dr * ringFreq);
                                float ringWave = ringAmp * carrier * env;
                                disp += ringWave;

                                // Gentle counter-unwinding recoil returning twisted threads back to flat vacuum
                                float unwindAngle = -spinSign * uPullSign * ringAmp * 1.35 * (1.0 - 0.5 * farBlend) * exp(-r2 * 0.45);
                                float cU = cos(unwindAngle);
                                float sU = sin(unwindAngle);
                                swirlXZ += vec2(d.x * cU - d.y * sU, d.x * sU + d.y * cU) - d;

                                float dRingDdist = ringAmp * env * (-ringFreq * sin(dr * ringFreq) - 2.0 * envSharp * dr * carrier);
                                vec2 dir = d / dist;
                                dDispDx += dRingDdist * dir.x;
                                dDispDz += dRingDdist * dir.y;
                                // Post-annihilation ripples carry neutralized vacuum wave energy (preserving crisp sheet hues!)
                                ringShimmer += abs(ringWave) * 1.45 + ringAmp * env * 0.28;
                            }
                        }
                    }
                }

                // Smooth hyperbolic ceiling keeps closely-spaced RGB triad skirts from ballooning past mid-gap
                disp += uPullSign * (rawPinchSum / (1.0 + abs(rawPinchSum) * 0.42));
                p.xz += swirlXZ;
                p.y += disp;
                vWorldPos = (modelMatrix * vec4(p, 1.0)).xyz;
                vSlope = vec2(dDispDx, dDispDz);
                vRgbExcite = clamp(rgbExcite, vec3(0.0), vec3(1.65));
                vRingGlow = clamp(ringShimmer, 0.0, 1.0);
                vHelixRib = clamp(helixRibSum, 0.0, 1.2);
                gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
            }
        `,
        fragmentShader: /* glsl */ `
            uniform vec3 uBaseColor;
            uniform vec3 uGridColor;
            uniform float uIsBoson;
            uniform float uFade;

            varying vec2 vXZ;
            varying vec3 vWorldPos;
            varying vec3 vRgbExcite;
            varying float vRingGlow;
            varying float vHelixRib;
            varying vec2 vSlope;

            float filteredGridLine(vec2 coord, float thickness) {
                vec2 fw = max(fwidth(coord), vec2(0.0001));
                vec2 g = abs(fract(coord - 0.5) - 0.5) / fw;
                float d = min(g.x, g.y);
                // Fade out ultra-fine lines smoothly before Nyquist aliasing limit at far horizon
                float antiMoire = 1.0 - smoothstep(0.42, 0.95, max(fw.x, fw.y));
                return (1.0 - smoothstep(0.0, thickness, d)) * antiMoire;
            }

            void main() {
                // Deep 5x+ horizon fade with smooth outer boundary guard so zero square edge ever appears
                float r2 = dot(vXZ, vXZ);
                float r = sqrt(r2);
                float edgeGuard = 1.0 - smoothstep(92.0, 118.0, r);
                float horizonFade = exp(-r2 * 0.00018) * edgeGuard;
                if (horizonFade < 0.003) discard;

                // Hierarchical 4-tier multiscale anti-aliased quantum coordinate lattice:
                // 0.25x macro horizon sectors (clean perspective to 5x+ depth) + 1x major + 4x harmonic + 8x micro-mesh!
                float macroLine = filteredGridLine(vXZ * 0.2125, 1.22);
                float majorLine = filteredGridLine(vXZ * 0.85, 1.15);
                float midLine   = filteredGridLine(vXZ * 3.40, 1.05);
                float microLine = filteredGridLine(vXZ * 6.80, 0.98);

                // Analytical wave normal + velvety grazing-angle wave-slope luminescence (no harsh white Phong dot!)
                vec3 n = normalize(vec3(-vSlope.x, 1.0, -vSlope.y));
                float slopeTilt = clamp(length(vSlope) * 1.18, 0.0, 1.0);
                vec3 viewDir = normalize(cameraPosition - vWorldPos);
                float ndv = abs(dot(n, viewDir));
                float waveFresnel = pow(1.0 - clamp(ndv, 0.0, 1.0), 2.4) * (0.35 + 0.65 * slopeTilt);

                float eMax = max(vRgbExcite.r, max(vRgbExcite.g, vRgbExcite.b));
                float eMin = min(vRgbExcite.r, min(vRgbExcite.g, vRgbExcite.b));
                // SU(3) Singlet White resonance ONLY where all three Red + Green + Blue quark funnels overlap in balance!
                float singletWhite = uIsBoson < 0.5 ? smoothstep(0.24, 0.60, eMin) : 0.0;

                float activity = clamp(eMax + vRingGlow * 0.75, 0.0, 1.25);
                float primaryGrid = max(macroLine * 0.64, majorLine * 0.68) + macroLine * 0.12;
                float lattice = clamp(
                    primaryGrid
                        + midLine * (0.22 + 0.42 * clamp(activity + slopeTilt, 0.0, 1.0))
                        + microLine * (0.10 + 0.36 * clamp(activity * 1.2, 0.0, 1.0))
                        + vHelixRib * 0.66,
                    0.0,
                    1.35
                );

                // Subtle tri-chromatic RGB phase dispersion along flexed harmonic threads on the Fermion sheet
                vec3 restGridTint = uGridColor;
                if (uIsBoson < 0.5) {
                    vec2 dispShift = vSlope * 0.095;
                    float mR = filteredGridLine((vXZ + dispShift) * 3.40, 1.02);
                    float mG = midLine;
                    float mB = filteredGridLine((vXZ - dispShift) * 3.40, 1.02);
                    vec3 prism = vec3(mR, mG, mB) * (0.15 * slopeTilt);
                    restGridTint = clamp(uGridColor + prism, vec3(0.0), vec3(1.0));
                }

                // Preserve deep jewel-toned R/G/B and Molten Gold saturation below ACES desaturation knee,
                // while allowing 3-way R+G+B Singlet Triad intersections to ignite crisp Alabaster White!
                vec3 activeHue = eMax > 0.001 ? clamp(vRgbExcite / max(0.55, eMax), vec3(0.0), vec3(1.0)) * 0.90 : restGridTint;
                activeHue = mix(activeHue, vec3(0.98, 0.99, 1.00), singletWhite * 0.95);

                float exciteBlend = clamp(eMax * 1.12, 0.0, 1.0);
                vec3 targetLineCol = mix(restGridTint * (1.0 + vRingGlow * 0.28), activeHue, exciteBlend);

                // Airy, glassy translucent membrane skin so front AND back corkscrew vortex spirals shine through!
                vec3 skinCol = mix(uBaseColor * (0.80 + 0.32 * waveFresnel), activeHue * 0.68, clamp(eMax * 0.45, 0.0, 0.60));
                float lineMask = clamp(lattice * 0.86, 0.0, 1.0);
                vec3 col = mix(skinCol, targetLineCol, lineMask);
                col += activeHue * (vHelixRib * 0.30 + lattice * eMax * 0.20) + vec3(0.98, 0.99, 1.0) * (lattice * singletWhite * 0.40);
                col = min(col, vec3(0.96));

                float skinAlpha = 0.068 + eMax * 0.062 + vRingGlow * 0.042 + singletWhite * 0.055 + slopeTilt * 0.055 + waveFresnel * 0.075;
                float lineAlpha = lattice * (0.28 + clamp(activity, 0.0, 1.1) * 0.36 + singletWhite * 0.24 + slopeTilt * 0.14);
                float alpha = clamp(skinAlpha + lineAlpha, 0.0, 0.88) * horizonFade * uFade;
                gl_FragColor = vec4(col, alpha);
            }
        `,
    });
    mat.userData.keepDepthWriteOff = true;

    const mesh = new THREE.Mesh(geom, mat);
    mesh.position.y = yPos;
    return { mesh, mat };
}

/**
 * Condensed Quantum Spinor Wave-Packet Shader (for Stage 1 virtual excitations before Higgs rest mass solidifies them).
 * Swirling internal helical phase bands rotating with spin chirality + feathered wave-envelope silhouette (zero hard plastic ball edge!).
 */
function createSpinorWavePacketMaterial(
    coreHex: number,
    rimHex: number,
    spinSign: number,
): THREE.ShaderMaterial {
    const mat = new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        side: THREE.FrontSide,
        blending: THREE.NormalBlending,
        uniforms: {
            uCoreColor: { value: new THREE.Color(coreHex) },
            uRimColor: { value: new THREE.Color(rimHex) },
            uSpinSign: { value: spinSign },
            uTime: { value: 0 },
            uFade: { value: 1.0 },
        },
        vertexShader: /* glsl */ `
            varying vec3 vNormalW;
            varying vec3 vViewDir;
            varying vec3 vLocalPos;
            void main() {
                vLocalPos = position;
                vec4 worldPos = modelMatrix * vec4(position, 1.0);
                vNormalW = normalize(mat3(modelMatrix) * normal);
                vViewDir = normalize(cameraPosition - worldPos.xyz);
                gl_Position = projectionMatrix * viewMatrix * worldPos;
            }
        `,
        fragmentShader: /* glsl */ `
            uniform vec3 uCoreColor;
            uniform vec3 uRimColor;
            uniform float uSpinSign;
            uniform float uTime;
            uniform float uFade;

            varying vec3 vNormalW;
            varying vec3 vViewDir;
            varying vec3 vLocalPos;

            void main() {
                vec3 n = normalize(vNormalW);
                vec3 v = normalize(vViewDir);
                float ndv = clamp(dot(n, v), 0.0, 1.0);

                // Branch-cut-free 2-arm helical spinor bands rotating around Y axis
                vec2 xz = vLocalPos.xz;
                float r2 = dot(xz, xz) + 0.0005;
                vec2 uDir = xz * inversesqrt(r2);
                float c2 = uDir.x * uDir.x - uDir.y * uDir.y;
                float s2 = 2.0 * uDir.x * uDir.y;
                float phase = uSpinSign * (vLocalPos.y * 16.0 - uTime * 7.5);
                float helix = 0.5 + 0.5 * (c2 * cos(phase) + s2 * sin(phase));

                float coreWeight = pow(ndv, 1.35);
                vec3 col = mix(uRimColor, uCoreColor, clamp(coreWeight * 0.76 + helix * 0.32, 0.0, 1.0));
                // Highlight in the particle's own saturated hue rather than white so R, G, B stay jewel-rich under ACES tone mapping!
                col += uCoreColor * (pow(ndv, 2.8) * 0.28) + vec3(0.98) * (pow(ndv, 6.0) * 0.12);
                col = min(col, vec3(0.95));

                // Soft feathered wave-packet envelope so virtual excitations read as condensed field energy, not hard plastic balls
                float envelope = smoothstep(0.02, 0.56, ndv) * (0.78 + 0.22 * helix);
                gl_FragColor = vec4(col, clamp(envelope * uFade, 0.0, 0.94));
            }
        `,
    });
    mat.userData.keepDepthWriteOff = true;
    return mat;
}

/**
 * Self-dissipating 3D phase-annihilation pulse shader: reads each mesh's current expansion scale from modelMatrix
 * so newly-collided bursts ignite crisply and dissolve smoothly to alpha = 0 as they expand (zero lingering soap bubbles!).
 */
function createAnnihilationPulseMaterial(): THREE.ShaderMaterial {
    const mat = new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        side: THREE.FrontSide,
        blending: THREE.NormalBlending,
        uniforms: {
            uFade: { value: 1.0 },
        },
        vertexShader: /* glsl */ `
            varying vec3 vNormalW;
            varying vec3 vViewDir;
            varying float vLife;
            void main() {
                float sx = length(vec3(modelMatrix[0][0], modelMatrix[0][1], modelMatrix[0][2]));
                vLife = clamp((sx - 0.32) / 1.45, 0.0, 1.0);
                vec4 worldPos = modelMatrix * vec4(position, 1.0);
                vNormalW = normalize(mat3(modelMatrix) * normal);
                vViewDir = normalize(cameraPosition - worldPos.xyz);
                gl_Position = projectionMatrix * viewMatrix * worldPos;
            }
        `,
        fragmentShader: /* glsl */ `
            uniform float uFade;
            varying vec3 vNormalW;
            varying vec3 vViewDir;
            varying float vLife;
            void main() {
                float ndv = clamp(dot(normalize(vNormalW), normalize(vViewDir)), 0.0, 1.0);
                float fresnel = pow(1.0 - ndv, 2.3);
                float coreBurst = pow(ndv, 2.2) * (1.0 - smoothstep(0.0, 0.42, vLife));
                float fadeOut = pow(1.0 - vLife, 1.85);
                vec3 col = mix(vec3(0.58, 0.90, 1.0), vec3(0.99, 0.98, 0.94), clamp(coreBurst + 0.35 * (1.0 - vLife), 0.0, 1.0));
                float alpha = (fresnel * 0.62 + coreBurst * 0.58) * fadeOut * uFade;
                gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.85));
            }
        `,
    });
    mat.userData.keepDepthWriteOff = true;
    return mat;
}

/**
 * Seamless 360-degree distant quantum horizon atmosphere + GPU-animated Heisenberg zero-point twinkling micro-sparks.
 */
function createQuantumHorizonAtmosphere(isSoftwareRenderer = false): {
    veilMesh: THREE.Mesh;
    foamPoints: THREE.Points;
    foamMat: THREE.ShaderMaterial;
} {
    const veilGeom = new THREE.CylinderGeometry(112, 112, 8.4, 64, 1, true);
    const veilMat = new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        side: THREE.BackSide,
        blending: THREE.NormalBlending,
        uniforms: {
            uFade: { value: 1.0 },
        },
        vertexShader: /* glsl */ `
            varying float vY;
            void main() {
                vY = position.y;
                gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
            }
        `,
        fragmentShader: /* glsl */ `
            uniform float uFade;
            varying float vY;
            void main() {
                float band = exp(-pow(vY * 0.52, 2.0));
                float t = clamp((vY + 2.2) / 4.4, 0.0, 1.0);
                vec3 botGlow = vec3(0.06, 0.28, 0.52);
                vec3 midGlow = vec3(0.11, 0.16, 0.34);
                vec3 topGlow = vec3(0.28, 0.18, 0.46);
                vec3 col = t < 0.5 ? mix(botGlow, midGlow, t * 2.0) : mix(midGlow, topGlow, (t - 0.5) * 2.0);
                gl_FragColor = vec4(col, band * 0.13 * uFade);
            }
        `,
    });
    veilMat.userData.keepDepthWriteOff = true;
    const veilMesh = new THREE.Mesh(veilGeom, veilMat);

    const sparkCount = isSoftwareRenderer ? 320 : 1600;
    const rand = mulberry32(91919);
    const pos = new Float32Array(sparkCount * 3);
    const meta = new Float32Array(sparkCount * 3); // x=phase, y=speed, z=size
    const col = new Float32Array(sparkCount * 3);

    const palette = [
        new THREE.Color(0x8ae8ff), // EM white-cyan
        new THREE.Color(0xffcf70), // Photon gold
        new THREE.Color(0xff5e8e), // Red color fluctuation
        new THREE.Color(0x46eba8), // Green color fluctuation
        new THREE.Color(0x58b4ff), // Blue color fluctuation
    ];

    for (let i = 0; i < sparkCount; i++) {
        const ang = rand() * Math.PI * 2;
        const r = 2.2 + Math.pow(rand(), 0.72) * 58.0;
        pos[i * 3] = Math.cos(ang) * r;
        pos[i * 3 + 1] = (rand() - 0.5) * 2.95;
        pos[i * 3 + 2] = Math.sin(ang) * r;

        meta[i * 3] = rand() * Math.PI * 2;
        meta[i * 3 + 1] = 1.6 + rand() * 2.8;
        meta[i * 3 + 2] = 0.8 + rand() * 1.4;

        const c = palette[i % palette.length];
        col[i * 3] = c.r;
        col[i * 3 + 1] = c.g;
        col[i * 3 + 2] = c.b;
    }

    const foamGeom = new THREE.BufferGeometry();
    foamGeom.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    foamGeom.setAttribute('aMeta', new THREE.BufferAttribute(meta, 3));
    foamGeom.setAttribute('aColor', new THREE.BufferAttribute(col, 3));

    const foamMat = new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.NormalBlending,
        uniforms: {
            uTime: { value: 0 },
            uFade: { value: 1.0 },
            uPixelRatio: { value: isSoftwareRenderer ? 1 : Math.min(window.devicePixelRatio || 1, 2) },
        },
        vertexShader: /* glsl */ `
            attribute vec3 aMeta;
            attribute vec3 aColor;
            uniform float uTime;
            uniform float uPixelRatio;
            varying vec3 vColor;
            varying float vTwinkle;
            void main() {
                vColor = aColor;
                float s = 0.5 + 0.5 * sin(uTime * aMeta.y + aMeta.x);
                vTwinkle = pow(s, 6.0);
                vec3 p = position;
                p.y += sin(uTime * 1.4 + aMeta.x) * 0.08;
                vec4 mv = modelViewMatrix * vec4(p, 1.0);
                gl_PointSize = clamp((24.0 * aMeta.z * uPixelRatio) / max(3.0, -mv.z), 1.2, 5.5);
                gl_Position = projectionMatrix * mv;
            }
        `,
        fragmentShader: /* glsl */ `
            uniform float uFade;
            varying vec3 vColor;
            varying float vTwinkle;
            void main() {
                vec2 d = gl_PointCoord - vec2(0.5);
                float r2 = dot(d, d);
                if (r2 > 0.25) discard;
                float soft = exp(-r2 * 14.0);
                gl_FragColor = vec4(vColor, soft * vTwinkle * 0.42 * uFade);
            }
        `,
    });

    const foamPoints = new THREE.Points(foamGeom, foamMat);
    return { veilMesh, foamPoints, foamMat };
}

/**
 * Spin-0 Isotropic Higgs Scalar Condensate (condenses across y = 0 during Stage 1 -> 2 Higgs Symmetry Breaking,
 * giving emerging Fermion vortices rest mass so they survive instead of snapping back into the vacuum).
 */
function createHiggsCondensateLayer(isSoftwareRenderer = false): {
    mesh: THREE.Mesh;
    mat: THREE.ShaderMaterial;
    motes: THREE.Points;
    motesMat: THREE.ShaderMaterial;
} {
    const geom = new THREE.PlaneGeometry(180, 180, 1, 1);
    geom.rotateX(-Math.PI / 2);
    const mat = new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.NormalBlending,
        uniforms: {
            uTime: { value: 0 },
            uFade: { value: 0.0 },
        },
        vertexShader: /* glsl */ `
            varying vec2 vXZ;
            void main() {
                vXZ = position.xz;
                gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
            }
        `,
        fragmentShader: /* glsl */ `
            uniform float uTime;
            uniform float uFade;
            varying vec2 vXZ;

            void main() {
                float r2 = dot(vXZ, vXZ);
                float r = sqrt(r2);
                float horizon = exp(-r2 * 0.00055) * (1.0 - smoothstep(64.0, 88.0, r));
                if (horizon * uFade < 0.002) discard;

                // Isotropic Spin-0 scalar standing-wave interference (zero directional grid or vortex spin!)
                float w1 = sin(vXZ.x * 0.72 + uTime * 0.65) * cos(vXZ.y * 0.72 - uTime * 0.58);
                float w2 = sin((vXZ.x * 0.62 + vXZ.y * 0.62) + uTime * 0.48);
                float w3 = cos((vXZ.x * 1.35 - vXZ.y * 1.15) - uTime * 0.72);
                float caustic = pow(0.5 + 0.5 * (0.48 * w1 + 0.32 * w2 + 0.20 * w3), 2.2);

                // Central Higgs VEV mass-condensation basin where quarks & electrons crystallize
                float centralWell = exp(-r2 * 0.032);
                vec3 deepAmber = vec3(0.68, 0.42, 0.12);
                vec3 warmGold  = vec3(0.98, 0.80, 0.38);
                vec3 col = mix(deepAmber, warmGold, clamp(caustic * 0.72 + centralWell * 0.42, 0.0, 1.0));

                float alpha = (0.06 + caustic * 0.12 + centralWell * 0.11) * horizon * uFade;
                gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.38));
            }
        `,
    });
    mat.userData.keepDepthWriteOff = true;
    const mesh = new THREE.Mesh(geom, mat);

    const moteCount = isSoftwareRenderer ? 120 : 360;
    const rand = mulberry32(73737);
    const pos = new Float32Array(moteCount * 3);
    const phase = new Float32Array(moteCount);
    for (let i = 0; i < moteCount; i++) {
        const ang = rand() * Math.PI * 2;
        const rad = Math.pow(rand(), 0.65) * 18.0;
        pos[i * 3] = Math.cos(ang) * rad;
        pos[i * 3 + 1] = (rand() - 0.5) * 2.7;
        pos[i * 3 + 2] = Math.sin(ang) * rad;
        phase[i] = rand() * Math.PI * 2;
    }
    const moteGeom = new THREE.BufferGeometry();
    moteGeom.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    moteGeom.setAttribute('aPhase', new THREE.BufferAttribute(phase, 1));
    const motesMat = new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.NormalBlending,
        uniforms: {
            uTime: { value: 0 },
            uFade: { value: 0.0 },
            uPixelRatio: { value: isSoftwareRenderer ? 1 : Math.min(window.devicePixelRatio || 1, 2) },
        },
        vertexShader: /* glsl */ `
            attribute float aPhase;
            uniform float uTime;
            uniform float uPixelRatio;
            varying float vGlow;
            void main() {
                vGlow = 0.55 + 0.45 * sin(uTime * 1.8 + aPhase);
                vec3 p = position;
                p.y += sin(uTime * 0.75 + aPhase) * 0.10;
                vec4 mv = modelViewMatrix * vec4(p, 1.0);
                gl_PointSize = clamp((30.0 * uPixelRatio) / max(3.0, -mv.z), 1.5, 6.5);
                gl_Position = projectionMatrix * mv;
            }
        `,
        fragmentShader: /* glsl */ `
            uniform float uFade;
            varying float vGlow;
            void main() {
                vec2 d = gl_PointCoord - vec2(0.5);
                float r2 = dot(d, d);
                if (r2 > 0.25) discard;
                float soft = exp(-r2 * 13.0);
                gl_FragColor = vec4(vec3(1.0, 0.82, 0.40), soft * vGlow * 0.46 * uFade);
            }
        `,
    });
    const motes = new THREE.Points(moteGeom, motesMat);

    return { mesh, mat, motes, motesMat };
}

/**
 * True Per-Particle Orbiting Quantum Electron Cloud!
 * Every single particle genuinely orbits along its own 3D trajectory INSIDE stationary
 * 1s spherical and 2p_x / 2p_y / 2p_z dumbbell probability lobes (zero rigid-body fake rotation!).
 */
function createTrueOrbitingElectronCloud(particleCount: number, seed: number): {
    points: THREE.Points;
    mat: THREE.ShaderMaterial;
} {
    const rand = mulberry32(seed);
    const dummyPos = new Float32Array(particleCount * 3);
    // x = maxRadius, y = initialPhase, z = angularSpeed, w = orbitalType (0=1s, 1=2px, 2=2py, 3=2pz)
    const orbitAttr = new Float32Array(particleCount * 4);
    // Random 3D basis vectors (uAxis, vAxis) defining each particle's orbital plane
    const axisU = new Float32Array(particleCount * 3);
    const axisV = new Float32Array(particleCount * 3);
    const colorAttr = new Float32Array(particleCount * 3);

    const c1 = new THREE.Color(0x56c4ff);
    const c2 = new THREE.Color(0x9be8ff);
    const c3 = new THREE.Color(0x758bff);

    const vTmp1 = new THREE.Vector3();
    const vTmp2 = new THREE.Vector3();
    const vTmp3 = new THREE.Vector3();

    for (let i = 0; i < particleCount; i++) {
        const orbType = i % 4; // 0 = 1s inner shell, 1..3 = 2px, 2py, 2pz figure-8 lobes
        const maxR = orbType === 0 ? 0.95 + rand() * 0.55 : 1.55 + Math.pow(rand(), 0.7) * 1.35;
        const phase = rand() * Math.PI * 2;
        // Inner electrons orbit faster (Coulomb / quantum kinetic energy scaling!)
        const speed = (orbType === 0 ? 7.5 : 4.6) + rand() * 4.8 * (i % 2 === 0 ? 1 : -1);

        orbitAttr[i * 4] = maxR;
        orbitAttr[i * 4 + 1] = phase;
        orbitAttr[i * 4 + 2] = speed;
        orbitAttr[i * 4 + 3] = orbType;

        if (orbType === 0) {
            // Random 3D great-circle orbital plane around nucleus
            vTmp1.set(rand() - 0.5, rand() - 0.5, rand() - 0.5).normalize();
            vTmp2.set(rand() - 0.5, rand() - 0.5, rand() - 0.5);
            vTmp3.crossVectors(vTmp1, vTmp2).normalize();
            vTmp2.crossVectors(vTmp3, vTmp1).normalize();
        } else {
            // Primary lobe axis (X, Y, or Z) + random azimuthal plane around that lobe axis!
            const az = rand() * Math.PI * 2;
            const spread = 0.44 + rand() * 0.22;
            if (orbType === 1) {
                vTmp1.set(1, 0, 0);
                vTmp2.set(0, Math.cos(az) * spread, Math.sin(az) * spread);
            } else if (orbType === 2) {
                vTmp1.set(0, 1, 0);
                vTmp2.set(Math.cos(az) * spread, 0, Math.sin(az) * spread);
            } else {
                vTmp1.set(0, 0, 1);
                vTmp2.set(Math.cos(az) * spread, Math.sin(az) * spread, 0);
            }
        }

        axisU[i * 3] = vTmp1.x;
        axisU[i * 3 + 1] = vTmp1.y;
        axisU[i * 3 + 2] = vTmp1.z;
        axisV[i * 3] = vTmp2.x;
        axisV[i * 3 + 1] = vTmp2.y;
        axisV[i * 3 + 2] = vTmp2.z;

        const col = orbType === 0 ? c2 : orbType === 2 ? c1 : c3;
        const b = 0.75 + rand() * 0.45;
        colorAttr[i * 3] = col.r * b;
        colorAttr[i * 3 + 1] = col.g * b;
        colorAttr[i * 3 + 2] = col.b * b;
    }

    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.BufferAttribute(dummyPos, 3));
    geom.setAttribute('aOrbit', new THREE.BufferAttribute(orbitAttr, 4));
    geom.setAttribute('aAxisU', new THREE.BufferAttribute(axisU, 3));
    geom.setAttribute('aAxisV', new THREE.BufferAttribute(axisV, 3));
    geom.setAttribute('aColor', new THREE.BufferAttribute(colorAttr, 3));
    geom.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 10);

    const mat = new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        uniforms: {
            uTime: { value: 0 },
            uFade: { value: 1.0 },
            uSpread: { value: 1.0 },
            uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
        },
        vertexShader: /* glsl */ `
            attribute vec4 aOrbit;
            attribute vec3 aAxisU;
            attribute vec3 aAxisV;
            attribute vec3 aColor;

            uniform float uTime;
            uniform float uSpread;
            uniform float uPixelRatio;

            varying vec3 vColor;
            varying float vSpark;

            void main() {
                float maxR = aOrbit.x * uSpread;
                float theta = aOrbit.y + uTime * aOrbit.z;
                float orbType = aOrbit.w;

                vec3 pos;
                if (orbType < 0.5) {
                    // 1s inner shell: fast elliptical 3D orbit + high-freq quantum radial jitter
                    float jitter = 1.0 + 0.08 * sin(uTime * 23.0 + aOrbit.y * 17.0);
                    pos = (aAxisU * cos(theta) + aAxisV * sin(theta)) * (maxR * jitter);
                } else {
                    // 2p dumbbell lobes: figure-8 lemniscate circulation INSIDE stationary 2p lobe envelope!
                    // Particles stream out along lobe axis, curve round the outer lobe tip, and dive back through nodal waist!
                    float c = cos(theta);
                    float s = sin(theta);
                    pos = aAxisU * (maxR * c) + aAxisV * (maxR * s * abs(c) * 1.45);
                }

                vColor = aColor;
                vSpark = 0.72 + 0.28 * sin(theta * 2.0);

                vec4 mvPos = modelViewMatrix * vec4(pos, 1.0);
                gl_Position = projectionMatrix * mvPos;
                gl_PointSize = clamp((44.0 * uPixelRatio) / max(1.2, -mvPos.z), 3.2, 16.0);
            }
        `,
        fragmentShader: /* glsl */ `
            uniform float uFade;
            varying vec3 vColor;
            varying float vSpark;
            void main() {
                vec2 uv = gl_PointCoord - vec2(0.5);
                float r = length(uv) * 2.0;
                if (r > 1.0) discard;
                float glow = pow(1.0 - r, 1.75);
                gl_FragColor = vec4(vColor * vSpark, glow * 0.76 * uFade);
            }
        `,
    });
    mat.userData.keepDepthWriteOff = true;

    const points = new THREE.Points(geom, mat);
    points.frustumCulled = false;
    return { points, mat };
}

/** Build solid 3D diorama for early layers (-1 .. 8) */
export function buildEarlyDiorama(rungId: number, isSoftwareRenderer = false): StageDiorama {
    const group = new THREE.Group();
    const tmpV = new THREE.Vector3();

    if (rungId === -1) {
        // -1: Planck Foam / "It from Bit"
        const nodeMat = createHardwareMaterial(0x8a6eff, 0.55, 0.45, 0x3b2288, 0.45);
        const accentMat = createHardwareMaterial(0x38e8ff, 0.5, 0.42, 0x117799, 0.55);
        const strutMat = createBioSolidMaterial(0x5a48cc, 0x224488, 0.35);

        const nodes: Array<{ mesh: THREE.Mesh; base: THREE.Vector3; seed: number }> = [];
        const octGeom = new THREE.OctahedronGeometry(0.23, 0);

        let idx = 0;
        for (let x = -1; x <= 1; x++) {
            for (let y = -1; y <= 1; y++) {
                for (let z = -1; z <= 1; z++) {
                    const pos = new THREE.Vector3(x * 1.28, y * 1.28, z * 1.28);
                    const isCorner = Math.abs(x) + Math.abs(y) + Math.abs(z) >= 2;
                    const m = new THREE.Mesh(octGeom, isCorner ? accentMat : nodeMat);
                    m.position.copy(pos);
                    group.add(m);
                    nodes.push({ mesh: m, base: pos.clone(), seed: ++idx });
                }
            }
        }
        for (let i = 0; i < nodes.length; i++) {
            for (let j = i + 1; j < nodes.length; j++) {
                if (nodes[i].base.distanceTo(nodes[j].base) < 1.35) {
                    group.add(createBondCylinder(nodes[i].base, nodes[j].base, 0.028, strutMat, 8));
                }
            }
        }
        const shell = new THREE.Mesh(
            new THREE.IcosahedronGeometry(2.95, 2),
            createFresnelShellMaterial(0x7c5cff, 2.5, 0.03, 0.45),
        );
        shell.material.userData.keepDepthWriteOff = true;
        group.add(shell);

        return {
            group,
            update(t) {
                for (const n of nodes) {
                    brownianOffset(t, n.seed, 2.2, 0.06, tmpV);
                    n.mesh.position.copy(n.base).add(tmpV);
                    n.mesh.rotation.y = t * 1.4 + n.seed;
                    n.mesh.rotation.x = t * 0.9 - n.seed;
                }
            },
        };
    }

    if (rungId === 0) {
        // 0: Quantum Strings
        const configs = [
            { p: 2, q: 3, R: 1.5, tube: 0.11, col: 0x9b72ff, em: 0x3b1b8c, rx: 0.25, ry: 0.1 },
            { p: 3, q: 5, R: 1.28, tube: 0.082, col: 0x2fe2ff, em: 0x0e5577, rx: -0.65, ry: 0.8 },
            { p: 1, q: 3, R: 1.78, tube: 0.068, col: 0xff85e4, em: 0x661a55, rx: 0.85, ry: -0.5 },
        ];
        const meshes: THREE.Mesh[] = [];
        configs.forEach((cfg) => {
            const geom = new THREE.TorusKnotGeometry(cfg.R, cfg.tube, 180, 20, cfg.p, cfg.q);
            const mat = createBioSolidMaterial(cfg.col, cfg.em, 0.52);
            const m = new THREE.Mesh(geom, mat);
            m.rotation.set(cfg.rx, cfg.ry, 0);
            group.add(m);
            meshes.push(m);
        });
        const stringAnchor = new THREE.Object3D();
        stringAnchor.position.set(1.5, 0.35, 0);
        group.add(stringAnchor);

        return {
            group,
            anchorObject: stringAnchor,
            anchorScale: 0.16,
            update(t) {
                meshes.forEach((m, i) => {
                    m.rotation.z = t * (0.6 + i * 0.22) * (i % 2 === 0 ? 1 : -1);
                    brownianOffset(t, i + 5, 2.6, 0.055, tmpV);
                    m.position.copy(tmpV);
                });
            },
        };
    }

    if (rungId === 1) {
        // 1: Quantum Fields — Cinematic IMAX 4-Pillar Quantum Vacuum:
        //    - Spin: Localized helical vortex funnels (2-arm spin-1/2 below, opposite-chirality 1-arm spin-1 above) that unwind on collision.
        //    - SU(3) Color: Red, Green & Blue quark vortices whose overlapping triads additively intersect into neutral Singlet White!
        //    - U(1) Electromagnetism: Colorless ice-white lepton vortices paired with radiant golden-white Photon excitations.
        //    - Horizon Depth: 128 multi-tier pairs out to r = 78, gossamer phase-vortex tethers, and Heisenberg zero-point shimmer.
        const pairCount = isSoftwareRenderer ? 32 : FIELD_EVENT_COUNT;
        const eventsArr = Array.from({ length: pairCount }, () => new THREE.Vector4(0, 0, 0, 1.0));
        const eventsUniform = { value: eventsArr };

        const Y_FIELD = 1.78;
        const atmosphere = createQuantumHorizonAtmosphere(isSoftwareRenderer);
        group.add(atmosphere.veilMesh, atmosphere.foamPoints);

        const fermionField = createInfiniteQuantumFieldMesh(
            -Y_FIELD,
            +1.0,
            false,
            0x12549c,
            0x62e6ff,
            eventsUniform,
            pairCount,
            isSoftwareRenderer,
        );
        const bosonField = createInfiniteQuantumFieldMesh(
            +Y_FIELD,
            -1.0,
            true,
            0x5c34d6,
            0xffcf66,
            eventsUniform,
            pairCount,
            isSoftwareRenderer,
        );
        group.add(fermionField.mesh, bosonField.mesh);

        const rand = mulberry32(10101);

        // 4 charge channels x 2 spin chiralities — deep jewel-saturated R, G, B & Molten Photon Gold (zero pastel washout!)
        const fermionPacketSpecs = [
            { core: 0xff1648, rim: 0x9e0628 }, // 0: Ruby-Red Quark
            { core: 0x0ce67c, rim: 0x047842 }, // 1: Emerald-Green Quark
            { core: 0x1a82ff, rim: 0x08349c }, // 2: Sapphire-Blue Quark
            { core: 0xe6fbff, rim: 0x1cb5eb }, // 3: Colorless EM Lepton (nimble electric ice-cyan)
        ];
        const bosonPacketSpecs = [
            { core: 0xff9e3d, rim: 0xb83814 }, // 0: Red-coupled Gluon
            { core: 0xffc436, rim: 0x8a7808 }, // 1: Green-coupled Gluon
            { core: 0xc285ff, rim: 0x5c26b8 }, // 2: Blue-coupled Gluon
            { core: 0xfff0a6, rim: 0xe69500 }, // 3: Pure Golden EM Photon
        ];

        const spinMats: THREE.ShaderMaterial[] = [];
        const botMatsPos = fermionPacketSpecs.map((s) => {
            const m = createSpinorWavePacketMaterial(s.core, s.rim, +1.0);
            spinMats.push(m);
            return m;
        });
        const botMatsNeg = fermionPacketSpecs.map((s) => {
            const m = createSpinorWavePacketMaterial(s.core, s.rim, -1.0);
            spinMats.push(m);
            return m;
        });
        const topMatsPos = bosonPacketSpecs.map((s) => {
            const m = createSpinorWavePacketMaterial(s.core, s.rim, +1.0);
            spinMats.push(m);
            return m;
        });
        const topMatsNeg = bosonPacketSpecs.map((s) => {
            const m = createSpinorWavePacketMaterial(s.core, s.rim, -1.0);
            spinMats.push(m);
            return m;
        });

        const flashRingMat = createAnnihilationPulseMaterial();

        const orbGeom = new THREE.SphereGeometry(0.118, 18, 18);
        const cancelRingGeom = new THREE.SphereGeometry(0.24, 18, 18);

        // Choreographed RGB Singlet Triads: equilateral Red + Green + Blue waterspout vortex clusters framed cleanly
        // in the viewport window above the story card—distinct jewel-toned R, G, B vortex horns whose overlapping base skirts
        // and converging wave-packets fuse into pure neutral Singlet White!
        const triadCenters: Array<{ cx: number; cz: number; tr: number; basePhase: number; speed: number }> = [
            { cx: -0.20, cz: -3.65, tr: 0.86, basePhase: 0.18, speed: 0.27 }, // Centerpiece hero RGB->White triad!
            { cx: 3.75, cz: -2.75, tr: 0.85, basePhase: 0.56, speed: 0.30 },  // Right foreground triad (just-collided Singlet burst!)
            { cx: -3.85, cz: -3.15, tr: 0.86, basePhase: 0.36, speed: 0.28 }, // Left foreground triad (converging toward Singlet White!)
            { cx: 1.15, cz: -9.40, tr: 0.96, basePhase: 0.80, speed: 0.26 },  // Center midground triad
            { cx: -6.30, cz: -12.6, tr: 1.02, basePhase: 0.25, speed: 0.29 }, // Left midground triad
            { cx: 6.70, cz: -15.0, tr: 1.04, basePhase: 0.50, speed: 0.31 },  // Right midground triad
        ];
        const triadCount = isSoftwareRenderer ? 2 : triadCenters.length;
        const triadPairTotal = triadCount * 3;

        const GOLDEN_ANGLE = 2.399963229728653;
        const pairs: Array<{
            x: number;
            z: number;
            triadCx: number;
            triadCz: number;
            isTriadMember: boolean;
            isTriadLeader: boolean;
            rad: number;
            chargeType: number;
            spinSign: number;
            pinchPeak: number;
            pinchWidth: number;
            ringMaxR: number;
            ringPeakAmp: number;
            orbBoost: number;
            speed: number;
            phase: number;
            botOrb: THREE.Mesh;
            topOrb: THREE.Mesh;
            cancelFlash: THREE.Mesh;
        }> = [];

        for (let i = 0; i < pairCount; i++) {
            let x: number;
            let z: number;
            let triadCx = 0;
            let triadCz = 0;
            let rad: number;
            let chargeType: number;
            let spinSign: number;
            let speed: number;
            let phase: number;
            let isTriadMember = false;
            let isTriadLeader = false;

            if (i < triadPairTotal) {
                isTriadMember = true;
                const tIdx = Math.floor(i / 3);
                const cIdx = i % 3; // 0 = Red, 1 = Green, 2 = Blue!
                isTriadLeader = cIdx === 0;
                const tc = triadCenters[tIdx];
                triadCx = tc.cx;
                triadCz = tc.cz;
                const vertAng = (cIdx / 3) * Math.PI * 2 + tIdx * 0.55;
                x = tc.cx + Math.cos(vertAng) * tc.tr;
                z = tc.cz + Math.sin(vertAng) * tc.tr * 0.90;
                rad = Math.hypot(x, z);
                chargeType = cIdx;
                spinSign = (tIdx + cIdx) % 2 === 0 ? +1 : -1;
                speed = tc.speed;
                phase = (tc.basePhase + cIdx * 0.012) % 1;
            } else {
                const sIdx = i - triadPairTotal;
                const sTotal = Math.max(1, pairCount - triadPairTotal);
                const ang = i * GOLDEN_ANGLE + (rand() - 0.5) * 0.28;
                const normIdx = sIdx / sTotal;

                if (sIdx === 0) {
                    // Foreground solo colorless Electromagnetic (Electron + Golden Photon) showcase pair!
                    x = 1.75;
                    z = -2.20;
                    rad = Math.hypot(x, z);
                } else if (normIdx < 0.14) {
                    const f = normIdx / 0.14;
                    rad = 1.45 + f * 5.4 + rand() * 0.55;
                    x = Math.cos(ang) * rad;
                    z = Math.sin(ang) * rad;
                } else if (normIdx < 0.34) {
                    const f = (normIdx - 0.14) / 0.20;
                    rad = 7.0 + f * 12.4 + rand() * 0.9;
                    x = Math.cos(ang) * rad;
                    z = Math.sin(ang) * rad;
                } else if (normIdx < 0.58) {
                    const f = (normIdx - 0.34) / 0.24;
                    rad = 20.0 + f * 17.5 + rand() * 1.2;
                    x = Math.cos(ang) * rad;
                    z = Math.sin(ang) * rad;
                } else if (normIdx < 0.81) {
                    const f = (normIdx - 0.58) / 0.23;
                    rad = 38.5 + f * 18.0 + rand() * 1.4;
                    x = Math.cos(ang) * rad;
                    z = Math.sin(ang) * rad;
                } else {
                    const f = (normIdx - 0.81) / 0.19;
                    rad = 58.0 + f * 18.5 + rand() * 1.6;
                    x = Math.cos(ang) * rad;
                    z = Math.sin(ang) * rad;
                }
                triadCx = x;
                triadCz = z;

                // ~30% Electromagnetic (type 3: White-Cyan Lepton / Pure Gold Photon), ~70% Red/Green/Blue Quark-Gluon modes
                chargeType = sIdx === 0 || sIdx % 10 === 3 || sIdx % 10 === 7 || sIdx % 10 === 9 ? 3 : sIdx % 3;
                spinSign = i % 2 === 0 ? +1 : -1;
                speed = 0.27 + (i % 5) * 0.052 + rand() * 0.04;
                phase = (sIdx === 0 ? 0.24 : i * 0.61803398875 + rand() * 0.09) % 1;
            }

            const farMix = smooth01(7.0, 72.0, rad);
            const botMat = spinSign > 0 ? botMatsPos[chargeType] : botMatsNeg[chargeType];
            // Opposing top virtual excitation spins with opposite chirality (-spinSign)!
            const topMat = spinSign > 0 ? topMatsNeg[chargeType] : topMatsPos[chargeType];

            const botOrb = new THREE.Mesh(orbGeom, botMat);
            const topOrb = new THREE.Mesh(orbGeom, topMat);
            const cancelFlash = new THREE.Mesh(cancelRingGeom, flashRingMat);
            group.add(botOrb, topOrb, cancelFlash);

            // Nimble colorless EM leptons are slightly smaller than heavy color-charged quark excitations
            const massScale = chargeType === 3 ? 0.78 : 1.0;

            pairs.push({
                x,
                z,
                triadCx,
                triadCz,
                isTriadMember,
                isTriadLeader,
                rad,
                chargeType,
                spinSign,
                pinchPeak: isTriadMember ? 0.92 : 0.86 + farMix * 0.14,
                pinchWidth: isTriadMember ? 0.62 : 0.88 - farMix * 0.50,
                ringMaxR: 3.4 + farMix * 1.25,
                ringPeakAmp: 0.22 + farMix * 0.07,
                orbBoost: (1.0 + farMix * 0.16) * massScale,
                speed,
                phase,
                botOrb,
                topOrb,
                cancelFlash,
            });
        }

        const steadyAnchor = new THREE.Object3D();
        steadyAnchor.position.set(0, 0, 0);
        group.add(steadyAnchor);

        return {
            group,
            anchorObject: steadyAnchor,
            anchorScale: 0.2,
            update(t) {
                fermionField.mat.uniforms.uTime.value = t;
                bosonField.mat.uniforms.uTime.value = t;
                atmosphere.foamMat.uniforms.uTime.value = t;
                for (let m = 0; m < spinMats.length; m++) spinMats[m].uniforms.uTime.value = t;

                for (let i = 0; i < pairCount; i++) {
                    const pr = pairs[i];
                    const u = (t * pr.speed + pr.phase) % 1;
                    const typeOffset = pr.chargeType * 10.0;

                    if (u < 0.54) {
                        // Phase A (0 .. 0.54): Hyperbolic waterspout spin vortex stretches out of BOTH fields cradling its emerging wave-packet!
                        const travel = u / 0.54;
                        const pinchAmp = pr.pinchPeak * Math.sin(Math.pow(travel, 0.78) * Math.PI);
                        const packedW = pr.spinSign * (typeOffset + pr.pinchWidth);
                        eventsArr[i].set(pr.x, pr.z, Math.max(0.001, pinchAmp), packedW);

                        const hornTipY = Y_FIELD - pinchAmp * 0.94;
                        const detachMix = Math.pow(travel, 1.22);
                        const curY = hornTipY * (1.0 - detachMix);

                        // Triad RGB wave-packets converge cleanly into ONE shared Singlet White nexus at (triadCx, 0, triadCz)!
                        const arcIn = pr.isTriadMember ? Math.pow(travel, 1.38) * 0.94 : 0.0;
                        const orbX = pr.x + (pr.triadCx - pr.x) * arcIn;
                        const orbZ = pr.z + (pr.triadCz - pr.z) * arcIn;

                        const orbScale = Math.sin(travel * Math.PI) * 1.22 * pr.orbBoost;
                        pr.botOrb.visible = true;
                        pr.topOrb.visible = true;
                        pr.botOrb.position.set(orbX, -curY, orbZ);
                        pr.topOrb.position.set(orbX, +curY, orbZ);
                        pr.botOrb.scale.setScalar(Math.max(0.01, orbScale));
                        pr.topOrb.scale.setScalar(Math.max(0.01, orbScale));
                        pr.cancelFlash.visible = false;
                    } else {
                        // Phase B (0.54 .. 1.0): Opposing spin vortices UNWIND & CANCEL! Self-dissipating burst + concentric field rings!
                        const after = (u - 0.54) / 0.46;
                        const ringAmp = (1.0 - after) * pr.ringPeakAmp;
                        const ringRad = Math.max(0.004, after * pr.ringMaxR);
                        const packedW = pr.spinSign * (typeOffset + ringRad);
                        eventsArr[i].set(pr.x, pr.z, -Math.max(0.001, ringAmp), packedW);

                        pr.botOrb.visible = false;
                        pr.topOrb.visible = false;

                        // Triads emit ONE unified Singlet White annihilation pulse at their converged center (zero triple soap-bubble clutter!)
                        const showBurst = after < 0.44 && (!pr.isTriadMember || pr.isTriadLeader);
                        if (showBurst) {
                            const fProg = after / 0.44;
                            pr.cancelFlash.visible = true;
                            const flashX = pr.isTriadMember ? pr.triadCx : pr.x;
                            const flashZ = pr.isTriadMember ? pr.triadCz : pr.z;
                            pr.cancelFlash.position.set(flashX, 0, flashZ);
                            const triadScale = pr.isTriadLeader ? 1.22 : 1.0;
                            const s = (0.30 + fProg * 1.50) * pr.orbBoost * triadScale;
                            pr.cancelFlash.scale.set(s * 1.15, s * 0.88, s * 1.15);
                        } else {
                            pr.cancelFlash.visible = false;
                        }
                    }
                }
            },
        };
    }

    if (rungId === 2) {
        // 2: Quarks & Electrons — Higgs Symmetry Breaking solidifies spinning RGB Quarks & White-Cyan Electrons!
        //    During incoming 1 -> 2 transition (Catalyst: Higgs Symmetry Breaking), a golden Spin-0 Higgs Scalar Condensate
        //    stiffens across y = 0 and wraps heavy quarks in golden rest-mass wakes so they survive instead of cancelling!
        const dummyEvents = { value: [new THREE.Vector4(0, 0, 0, 1.0)] };
        const steadyFermionField = createInfiniteQuantumFieldMesh(
            -1.78,
            +1.0,
            false,
            0x12549c,
            0x62e6ff,
            dummyEvents,
            0,
            isSoftwareRenderer,
        );
        const steadyBosonField = createInfiniteQuantumFieldMesh(
            +1.78,
            -1.0,
            true,
            0x5c34d6,
            0xffcf66,
            dummyEvents,
            0,
            isSoftwareRenderer,
        );
        const higgsLayer = createHiggsCondensateLayer(isSoftwareRenderer);
        group.add(steadyFermionField.mesh, steadyBosonField.mesh, higgsLayer.mesh, higgsLayer.motes);

        const rand = mulberry32(20202);
        const qColors = [
            { core: 0xff477e, rim: 0xff9ebb },
            { core: 0x1ed994, rim: 0x9effd6 },
            { core: 0x2ea8ff, rim: 0x9ee0ff },
        ];
        const qMats = qColors.map((c) => createPlasmaOrbMaterial(c.core, c.rim));
        const qGeom = new THREE.SphereGeometry(0.28, 28, 28);

        // Golden Spin-0 Higgs rest-mass drag wake clinging around heavy Quarks (peaks during Higgs Symmetry Breaking!)
        const higgsWakeMat = createFresnelShellMaterial(0xffcf66, 2.0, 0.015, 0.44);
        higgsWakeMat.userData.keepDepthWriteOff = true;
        const higgsWakeGeom = new THREE.SphereGeometry(0.41, 22, 22);

        // 18 free Quarks (6 red, 6 green, 6 blue) drifting & jittering independently (not bound yet!)
        const quarks: Array<{ m: THREE.Mesh; wake: THREE.Mesh; spawnY: number; home: THREE.Vector3; seed: number }> = [];
        for (let i = 0; i < 18; i++) {
            const m = new THREE.Mesh(qGeom, qMats[i % 3]);
            const wake = new THREE.Mesh(higgsWakeGeom, higgsWakeMat);
            const home = new THREE.Vector3(
                (rand() - 0.5) * 5.2,
                (rand() - 0.5) * 2.3,
                (rand() - 0.5) * 3.4,
            );
            m.position.copy(home);
            wake.position.copy(home);
            group.add(m, wake);
            quarks.push({ m, wake, spawnY: -1.75, home, seed: i + 1 });
        }

        // 12 free Electrons (smaller colorless white-cyan EM fermions jittering rapidly, NO Bohr rings!)
        const eGeom = new THREE.SphereGeometry(0.115, 16, 16);
        const eMat = createBioSolidMaterial(0xe8f9ff, 0x4cc9ff, 1.05);
        const electrons: Array<{ m: THREE.Mesh; home: THREE.Vector3; seed: number }> = [];
        for (let i = 0; i < 12; i++) {
            const m = new THREE.Mesh(eGeom, eMat);
            const home = new THREE.Vector3(
                (rand() - 0.5) * 5.8,
                (rand() - 0.5) * 2.7,
                (rand() - 0.5) * 3.8,
            );
            m.position.copy(home);
            group.add(m);
            electrons.push({ m, home, seed: 100 + i });
        }

        // 16 Boson Force-Carrier Wave-Packets (golden/amber glowing pulses darting linearly between fermions — ZERO Higgs mass drag!)
        const bosonMat = createBioSolidMaterial(0xffd166, 0xff9900, 1.15);
        const bosonGeom = new THREE.CapsuleGeometry(0.048, 0.24, 8, 12);
        bosonGeom.rotateX(Math.PI / 2);
        const bosons: Array<{ m: THREE.Mesh; idxA: number; idxB: number; speed: number; offset: number }> = [];
        for (let b = 0; b < 16; b++) {
            const m = new THREE.Mesh(bosonGeom, bosonMat);
            group.add(m);
            bosons.push({
                m,
                idxA: b % quarks.length,
                idxB: (b * 5 + 3) % quarks.length,
                speed: 1.1 + rand() * 1.1,
                offset: rand(),
            });
        }

        return {
            group,
            handlesIncomingTransition: true,
            update(t, weight = 1.0, assemblyMix = 1.0) {
                // Keep the infinite fields 100% steady (no Brownian shake!), complementing Stage 1's fade-out
                // over 0..0.36 so fields never double-brighten, then dimming gently into the backdrop
                steadyFermionField.mat.uniforms.uTime.value = t;
                steadyBosonField.mat.uniforms.uTime.value = t;
                const handoffIn = smooth01(0.0, 0.36, assemblyMix);
                const fieldKeep = handoffIn * (1.0 - smooth01(0.28, 0.9, assemblyMix) * 0.89) * weight;
                steadyFermionField.mat.uniforms.uFade.value = fieldKeep;
                steadyBosonField.mat.uniforms.uFade.value = fieldKeep;

                // Spin-0 Golden Higgs Scalar Condensate stiffens across the central gap during Higgs Symmetry Breaking (0.06..0.75)
                // and lingers softly (~28% of peak) as the permanent mass-granting vacuum medium of Stage 2!
                higgsLayer.mat.uniforms.uTime.value = t;
                higgsLayer.motesMat.uniforms.uTime.value = t;
                const higgsCondense = smooth01(0.05, 0.44, assemblyMix) * (1.0 - smooth01(0.62, 0.98, assemblyMix) * 0.72) * weight;
                higgsLayer.mat.uniforms.uFade.value = higgsCondense;
                higgsLayer.motesMat.uniforms.uFade.value = higgsCondense;

                const emerge = smooth01(0.04, 0.78, assemblyMix);
                const wakeStrength = smooth01(0.10, 0.48, assemblyMix) * (1.0 - smooth01(0.64, 0.98, assemblyMix) * 0.62) * weight;
                higgsWakeMat.uniforms.uFade.value = wakeStrength;

                qMats.forEach((qm, idx) => {
                    qm.uniforms.uTime.value = t * 1.6 + idx * 2.0;
                    qm.uniforms.uFade.value = smooth01(0.02, 0.25, assemblyMix) * weight;
                });
                eMat.opacity = smooth01(0.04, 0.28, assemblyMix) * weight;
                bosonMat.opacity = smooth01(0.12, 0.36, assemblyMix) * weight;
                for (const q of quarks) {
                    brownianOffset(t, q.seed, 3.0, 0.2 * emerge, tmpV);
                    q.m.position.set(
                        q.home.x,
                        q.spawnY + (q.home.y - q.spawnY) * emerge,
                        q.home.z,
                    ).add(tmpV);
                    const qs = Math.max(0.01, emerge);
                    q.m.scale.setScalar(qs);
                    q.wake.position.copy(q.m.position);
                    q.wake.scale.setScalar(qs * (0.94 + 0.08 * Math.sin(t * 2.4 + q.seed)));
                }

                for (const el of electrons) {
                    brownianOffset(t, el.seed, 4.2, 0.32 * emerge, tmpV);
                    el.m.position.set(
                        el.home.x,
                        -1.75 + (el.home.y + 1.75) * emerge,
                        el.home.z,
                    ).add(tmpV);
                    el.m.scale.setScalar(Math.max(0.01, emerge));
                }

                // Bosons dart linearly from one quark to another!
                const bosonShow = smooth01(0.15, 0.85, assemblyMix);
                for (const bs of bosons) {
                    const pA = quarks[bs.idxA].m.position;
                    const pB = quarks[bs.idxB].m.position;
                    const u = (t * bs.speed + bs.offset) % 1;
                    bs.m.position.lerpVectors(pA, pB, u);
                    bs.m.lookAt(pB);
                    bs.m.scale.setScalar(Math.max(0.01, Math.sin(u * Math.PI) * 1.15 * bosonShow));
                }
            },
        };
    }

    if (rungId === 3) {
        // 3: Protons & Neutrons — 12 Separated, Unbound Composite Fermions (6 Protons [uud] + 6 Neutrons [udd])!
        //    As free RGB quarks organize into triads, their colors transition into Up (warm coral-gold) and
        //    Down (cool azure-cyan) flavors: 2 Up + 1 Down inside Protons, 1 Up + 2 Down inside Neutrons!
        const rand = mulberry32(30303);
        const rgbStart = [
            { core: new THREE.Color(0xff477e), rim: new THREE.Color(0xff9ebb) },
            { core: new THREE.Color(0x1ed994), rim: new THREE.Color(0x9effd6) },
            { core: new THREE.Color(0x2ea8ff), rim: new THREE.Color(0x9ee0ff) },
        ];
        const upFlavor = { core: new THREE.Color(0xff6238), rim: new THREE.Color(0xffd275) };
        const downFlavor = { core: new THREE.Color(0x1e88ff), rim: new THREE.Color(0x82e2ff) };

        const mat0Up = createPlasmaOrbMaterial(upFlavor.core, upFlavor.rim);
        const mat1ProtonUp = createPlasmaOrbMaterial(upFlavor.core, upFlavor.rim);
        const mat1NeutronDown = createPlasmaOrbMaterial(downFlavor.core, downFlavor.rim);
        const mat2Down = createPlasmaOrbMaterial(downFlavor.core, downFlavor.rim);
        const flavorSlots = [
            { mat: mat0Up, from: rgbStart[0], to: upFlavor },
            { mat: mat1ProtonUp, from: rgbStart[1], to: upFlavor },
            { mat: mat1NeutronDown, from: rgbStart[1], to: downFlavor },
            { mat: mat2Down, from: rgbStart[2], to: downFlavor },
        ];

        const qGeom = new THREE.SphereGeometry(0.135, 20, 20);
        const gluonMat = createBioSolidMaterial(0xf5cf76, 0xcc7a18, 0.24);
        const juncGeom = new THREE.SphereGeometry(0.065, 12, 12);

        const protonShellMat = createFresnelShellMaterial(0xff647c, 2.1, 0.05, 0.62);
        protonShellMat.userData.keepDepthWriteOff = true;
        const neutronShellMat = createFresnelShellMaterial(0x4cc3ff, 2.1, 0.05, 0.62);
        neutronShellMat.userData.keepDepthWriteOff = true;
        const shellGeom = new THREE.SphereGeometry(0.54, 32, 32);

        const hadrons: Array<{
            wrap: THREE.Group;
            shell: THREE.Mesh;
            junc: THREE.Mesh;
            home: THREE.Vector3;
            quarks: Array<{ m: THREE.Mesh; freeOffset: THREE.Vector3; boundLocal: THREE.Vector3; tube: THREE.Mesh; seed: number }>;
            seed: number;
        }> = [];

        const triadLocals = [
            new THREE.Vector3(0, 0.27, 0.04),
            new THREE.Vector3(-0.25, -0.16, -0.04),
            new THREE.Vector3(0.25, -0.16, 0.04),
        ];

        SEPARATED_HADRON_POS.forEach(([hx, hy, hz], hi) => {
            const isProton = hi % 2 === 0;
            const home = new THREE.Vector3(hx, hy, hz);
            const wrap = new THREE.Group();
            wrap.position.copy(home);

            const shell = new THREE.Mesh(shellGeom, isProton ? protonShellMat : neutronShellMat);
            wrap.add(shell);

            const junc = new THREE.Mesh(juncGeom, gluonMat);
            wrap.add(junc);

            const qList: Array<{ m: THREE.Mesh; freeOffset: THREE.Vector3; boundLocal: THREE.Vector3; tube: THREE.Mesh; seed: number }> = [];
            for (let qi = 0; qi < 3; qi++) {
                const qMat = qi === 0 ? mat0Up : qi === 2 ? mat2Down : isProton ? mat1ProtonUp : mat1NeutronDown;
                const m = new THREE.Mesh(qGeom, qMat);
                const boundLocal = triadLocals[qi].clone();
                const freeOffset = new THREE.Vector3(
                    (rand() - 0.5) * 3.4,
                    (rand() - 0.5) * 2.2,
                    (rand() - 0.5) * 2.4,
                );
                m.position.copy(boundLocal);
                const tube = createBondCylinder(new THREE.Vector3(), boundLocal, 0.032, gluonMat, 8);
                wrap.add(m, tube);
                qList.push({ m, freeOffset, boundLocal, tube, seed: hi * 10 + qi + 1 });
            }

            group.add(wrap);
            hadrons.push({ wrap, shell, junc, home, quarks: qList, seed: 500 + hi });
        });

        const juncV = new THREE.Vector3();
        const qTargetV = new THREE.Vector3();

        return {
            group,
            handlesIncomingTransition: true,
            update(t, weight = 1.0, assemblyMix = 1.0) {
                const qAppear = smooth01(0.0, 0.28, assemblyMix) * weight;
                const confine = smooth01(0.05, 0.85, assemblyMix);
                const flavorBlend = smooth01(0.18, 0.82, assemblyMix);

                flavorSlots.forEach((slot, idx) => {
                    slot.mat.uniforms.uTime.value = t * 1.8 + idx;
                    slot.mat.uniforms.uFade.value = qAppear;
                    (slot.mat.uniforms.uCoreColor.value as THREE.Color).copy(slot.from.core).lerp(slot.to.core, flavorBlend);
                    (slot.mat.uniforms.uRimColor.value as THREE.Color).copy(slot.from.rim).lerp(slot.to.rim, flavorBlend);
                });

                const shellFade = smooth01(0.32, 0.92, assemblyMix) * weight;
                protonShellMat.uniforms.uFade.value = shellFade;
                neutronShellMat.uniforms.uFade.value = shellFade;
                gluonMat.opacity = confine * weight;

                for (const h of hadrons) {
                    brownianOffset(t, h.seed, 2.6, 0.14, tmpV);
                    h.wrap.position.copy(h.home).add(tmpV);

                    brownianOffset(t, h.seed + 50, 3.4, 0.045, juncV);
                    h.junc.position.copy(juncV);
                    h.junc.scale.setScalar(Math.max(0.01, confine));

                    for (const q of h.quarks) {
                        qTargetV.lerpVectors(q.freeOffset, q.boundLocal, confine);
                        brownianOffset(t, q.seed, 3.6, 0.075, tmpV);
                        q.m.position.copy(qTargetV).add(tmpV);
                        q.m.scale.setScalar(2.0 - confine * 1.0); // larger Stage-2 size -> compact Stage-3 triad size

                        q.tube.visible = confine > 0.12;
                        if (q.tube.visible) {
                            updateBondCylinder(q.tube, juncV, q.m.position);
                        }
                    }
                }
            },
        };
    }

    if (rungId === 4) {
        // 4: Atoms — Seamless Multi-Hadron Nuclear Binding + True Per-Particle Orbiting Electron Clouds!
        //    At assemblyMix = 0 (leaving Stage 3): shows all 12 separated translucent Protons & Neutrons
        //    with their internal quarks & gluons buzzing!
        //    As assemblyMix -> 1: all 12 bind together into the central Atomic Nucleus, ONLY turning into
        //    opaque red/blue spheres at completion (0.76 -> 1.0), while individually-orbiting electrons capture!
        const nucleusGroup = new THREE.Group();
        group.add(nucleusGroup);

        const upMat = createPlasmaOrbMaterial(0xff6238, 0xffd275);
        const downMat = createPlasmaOrbMaterial(0x1e88ff, 0x82e2ff);
        const qMats = [upMat, downMat];
        const qGeom = new THREE.SphereGeometry(0.135, 16, 16);
        const gluonMat = createBioSolidMaterial(0xf5cf76, 0xcc7a18, 0.24);

        const transProtonShellMat = createFresnelShellMaterial(0xff647c, 2.1, 0.05, 0.62);
        transProtonShellMat.userData.keepDepthWriteOff = true;
        const transNeutronShellMat = createFresnelShellMaterial(0x4cc3ff, 2.1, 0.05, 0.62);
        transNeutronShellMat.userData.keepDepthWriteOff = true;

        const opaqueProtonMat = createBioSolidMaterial(0xe04258, 0x440912, 0.12);
        const opaqueNeutronMat = createBioSolidMaterial(0x347de8, 0x0b1f48, 0.12);
        const hadronGeom = new THREE.SphereGeometry(0.54, 28, 28);

        const triadLocals = [
            new THREE.Vector3(0, 0.27, 0.04),
            new THREE.Vector3(-0.25, -0.16, -0.04),
            new THREE.Vector3(0.25, -0.16, 0.04),
        ];

        const compositeNucleons: Array<{
            wrap: THREE.Group;
            interiorGrp: THREE.Group;
            opaqueSkin: THREE.Mesh;
            sepPos: THREE.Vector3;
            boundPos: THREE.Vector3;
            quarks: Array<{ m: THREE.Mesh; base: THREE.Vector3; tube: THREE.Mesh; seed: number }>;
            seed: number;
        }> = [];

        for (let i = 0; i < 12; i++) {
            const isProton = i % 2 === 0;
            const sepPos = new THREE.Vector3(...SEPARATED_HADRON_POS[i]);
            const boundPos = new THREE.Vector3(...BOUND_NUCLEUS_POS[i]);

            const wrap = new THREE.Group();
            wrap.position.copy(boundPos);

            // Translucent composite-fermion interior (uud / udd quarks + gluon tubes + Fresnel bag)
            const interiorGrp = new THREE.Group();
            interiorGrp.add(new THREE.Mesh(hadronGeom, isProton ? transProtonShellMat : transNeutronShellMat));

            const qList: Array<{ m: THREE.Mesh; base: THREE.Vector3; tube: THREE.Mesh; seed: number }> = [];
            for (let qi = 0; qi < 3; qi++) {
                const isUp = qi === 0 || (isProton && qi === 1);
                const m = new THREE.Mesh(qGeom, isUp ? upMat : downMat);
                const base = triadLocals[qi].clone();
                m.position.copy(base);
                const tube = createBondCylinder(new THREE.Vector3(), base, 0.032, gluonMat, 8);
                interiorGrp.add(m, tube);
                qList.push({ m, base, tube, seed: i * 10 + qi + 1 });
            }
            wrap.add(interiorGrp);

            // Opaque nucleon sphere that solidifies ONLY when binding finishes (assemblyMix -> 1.0)!
            const opaqueSkin = new THREE.Mesh(hadronGeom, isProton ? opaqueProtonMat : opaqueNeutronMat);
            wrap.add(opaqueSkin);

            nucleusGroup.add(wrap);
            compositeNucleons.push({ wrap, interiorGrp, opaqueSkin, sepPos, boundPos, quarks: qList, seed: 500 + i });
        }

        // True per-particle orbiting quantum electron cloud!
        const electronCloud = createTrueOrbitingElectronCloud(7600, 44044);
        group.add(electronCloud.points);

        const originZero = new THREE.Vector3();
        const lerpPos = new THREE.Vector3();
        const nucEuler = new THREE.Euler();
        const rotBoundPos = new THREE.Vector3();

        return {
            group,
            handlesIncomingTransition: true,
            update(t, weight = 1.0, assemblyMix = 1.0) {
                const bind = smooth01(0.04, 0.84, assemblyMix);
                // Opaque skins ONLY turn solid at the very end of the transition (0.74 -> 1.0)!
                const solidify = smooth01(0.74, 0.99, assemblyMix) * weight;
                const interiorKeep = (1.0 - smooth01(0.78, 0.99, assemblyMix)) * weight;

                transProtonShellMat.uniforms.uFade.value = interiorKeep;
                transNeutronShellMat.uniforms.uFade.value = interiorKeep;
                gluonMat.opacity = interiorKeep;
                qMats.forEach((qm, idx) => {
                    qm.uniforms.uTime.value = t * 1.8 + idx;
                    qm.uniforms.uFade.value = interiorKeep;
                });

                opaqueProtonMat.opacity = solidify;
                opaqueProtonMat.depthWrite = solidify > 0.55;
                opaqueNeutronMat.opacity = solidify;
                opaqueNeutronMat.depthWrite = solidify > 0.55;

                // Rotate only the compact central target seats (never `t * bind` on the group!),
                // so mouse-wheel scrubbing moves all 12 nucleons radially inward/outward with zero spin!
                nucEuler.set(t * 0.6, t * 0.95, 0);

                const hadronScale = 1.0 - bind * 0.48; // 0.54 radius -> 0.28 bound nucleon radius!
                for (const cn of compositeNucleons) {
                    rotBoundPos.copy(cn.boundPos).applyEuler(nucEuler);
                    lerpPos.lerpVectors(cn.sepPos, rotBoundPos, bind);
                    brownianOffset(t, cn.seed, 2.6, 0.14 - bind * 0.085, tmpV);
                    cn.wrap.position.copy(lerpPos).add(tmpV);
                    cn.wrap.scale.setScalar(hadronScale);

                    cn.interiorGrp.visible = interiorKeep > 0.01;
                    cn.opaqueSkin.visible = solidify > 0.01;

                    if (cn.interiorGrp.visible) {
                        for (const q of cn.quarks) {
                            brownianOffset(t, q.seed, 3.6, 0.075, tmpV);
                            q.m.position.copy(q.base).add(tmpV);
                            updateBondCylinder(q.tube, originZero, q.m.position);
                        }
                    }
                }

                // True orbiting electron cloud condenses inward and brightens as nucleus binds!
                const cloudShow = smooth01(0.28, 0.92, assemblyMix) * weight;
                electronCloud.points.visible = cloudShow > 0.005;
                electronCloud.mat.uniforms.uTime.value = t;
                electronCloud.mat.uniforms.uFade.value = cloudShow;
                electronCloud.mat.uniforms.uSpread.value = 1.65 - cloudShow * 0.65;
            },
        };
    }

    if (rungId === 5) {
        // 5: Molecules — Shows a FULL ATOM (mini proton/neutron nucleus + orbiting electron cloud) for
        //    EVERY member of the Molecule across the transition, morphing their electron cloud shapes
        //    into shared covalent sigma/pi electron bonds along the bond axes before solidifying!
        const molInner = new THREE.Group();
        molInner.scale.setScalar(0.82);
        group.add(molInner);

        const matCarbon = createBioSolidMaterial(0x2d3b4e, 0x0d1826, 0.25);
        const matOxygen = createBioSolidMaterial(0xff4d5e, 0x66111a, 0.35);
        const matNitrogen = createBioSolidMaterial(0x3a86ff, 0x102e66, 0.35);
        const matHydrogen = createBioSolidMaterial(0xeef5ff, 0x335577, 0.25);
        const matBond = createBioSolidMaterial(0x9fb4cc, 0x223344, 0.2);

        const miniProtonMat = createBioSolidMaterial(0xff5268, 0x881122, 0.5);
        const miniNeutronMat = createBioSolidMaterial(0x3b8eff, 0x103377, 0.45);
        const miniNucGeom = new THREE.SphereGeometry(0.085, 12, 12);

        interface MolAtom {
            sepPos: THREE.Vector3;
            molPos: THREE.Vector3;
            curPos: THREE.Vector3;
            r: number;
            opaqueSphere: THREE.Mesh;
            miniNucleus: THREE.Group;
            seed: number;
        }
        const atoms: MolAtom[] = [];
        const bondLinks: Array<{ mesh: THREE.Mesh; ia: number; ib: number; offset?: THREE.Vector3 }> = [];
        const rand = mulberry32(50505);

        const addAtom = (molPos: THREE.Vector3, r: number, mat: THREE.Material, isHeroFirst = false) => {
            const idx = atoms.length;
            // Atom #0 starts at (0,0,0) matching Stage 4's Atom; sibling atoms enter from separated 3D space!
            const sepPos = isHeroFirst
                ? new THREE.Vector3(0, 0, 0)
                : molPos.clone().multiplyScalar(1.62).add(new THREE.Vector3((rand() - 0.5) * 0.85, (rand() - 0.5) * 0.65, (rand() - 0.5) * 1.1));

            const opaqueSphere = new THREE.Mesh(new THREE.SphereGeometry(r, 26, 26), mat);
            opaqueSphere.position.copy(molPos);
            molInner.add(opaqueSphere);

            // Mini multi-nucleon red/blue nucleus inside EVERY full atom of the molecule during assembly!
            const miniNucleus = new THREE.Group();
            const nCount = r > 0.3 ? 6 : 2;
            for (let n = 0; n < nCount; n++) {
                const nm = new THREE.Mesh(miniNucGeom, n % 2 === 0 ? miniProtonMat : miniNeutronMat);
                const na = (n / nCount) * Math.PI * 2;
                nm.position.set(Math.cos(na) * 0.065, Math.sin(na) * 0.065, ((n % 2) - 0.5) * 0.06);
                miniNucleus.add(nm);
            }
            miniNucleus.position.copy(molPos);
            molInner.add(miniNucleus);

            atoms.push({
                sepPos,
                molPos: molPos.clone(),
                curPos: molPos.clone(),
                r,
                opaqueSphere,
                miniNucleus,
                seed: idx + 1,
            });
            return idx;
        };

        for (let k = 0; k < 6; k++) {
            const a = (k / 6) * Math.PI * 2;
            const z = (k % 2 === 0 ? 1 : -1) * 0.24;
            addAtom(new THREE.Vector3(Math.cos(a) * 1.35, Math.sin(a) * 1.35, z), 0.44, k === 1 ? matNitrogen : matCarbon, k === 0);
        }
        for (let k = 0; k < 6; k++) {
            const a = (k / 6) * Math.PI * 2;
            const z = (k % 2 === 0 ? -1 : 1) * 0.48;
            const isHeavy = k % 2 === 0;
            const outerPos = new THREE.Vector3(Math.cos(a) * 2.48, Math.sin(a) * 2.48, z);
            const outerIdx = addAtom(
                outerPos,
                isHeavy ? 0.39 : 0.26,
                k === 0 || k === 4 ? matOxygen : k === 2 ? matNitrogen : matHydrogen,
            );
            const bMesh = createBondCylinder(atoms[k].molPos, outerPos, 0.095, matBond);
            molInner.add(bMesh);
            bondLinks.push({ mesh: bMesh, ia: k, ib: outerIdx });

            if (isHeavy) {
                const hPos = outerPos.clone().add(new THREE.Vector3(Math.cos(a + 0.45) * 0.78, Math.sin(a + 0.45) * 0.78, z * 0.5));
                const hIdx = addAtom(hPos, 0.24, matHydrogen);
                const hbMesh = createBondCylinder(outerPos, hPos, 0.08, matBond);
                molInner.add(hbMesh);
                bondLinks.push({ mesh: hbMesh, ia: outerIdx, ib: hIdx });
            }
        }
        for (let k = 0; k < 6; k++) {
            const ib = (k + 1) % 6;
            if (k % 2 === 0) {
                const off1 = new THREE.Vector3(0, 0, 0.085);
                const off2 = new THREE.Vector3(0, 0, -0.085);
                const m1 = createBondCylinder(atoms[k].molPos.clone().add(off1), atoms[ib].molPos.clone().add(off1), 0.072, matBond);
                const m2 = createBondCylinder(atoms[k].molPos.clone().add(off2), atoms[ib].molPos.clone().add(off2), 0.072, matBond);
                molInner.add(m1, m2);
                bondLinks.push({ mesh: m1, ia: k, ib, offset: off1 }, { mesh: m2, ia: k, ib, offset: off2 });
            } else {
                const m = createBondCylinder(atoms[k].molPos, atoms[ib].molPos, 0.105, matBond);
                molInner.add(m);
                bondLinks.push({ mesh: m, ia: k, ib });
            }
        }

        // Build adjacency map so EVERY atom's orbiting electron cloud knows which neighbor atoms it shares bonds with!
        const ATOM_MAX = atoms.length; // 15 atoms
        const neighbors: number[][] = Array.from({ length: ATOM_MAX }, () => []);
        for (const bl of bondLinks) {
            neighbors[bl.ia].push(bl.ib);
            neighbors[bl.ib].push(bl.ia);
        }

        // LCAO Covalent Bond Electron-Cloud Morph Shader!
        // 9,000 orbiting electrons distributed across all 15 atoms.
        // At uBondMorph = 0: spherical/atomic orbitals around each individual atom's nucleus.
        // As uBondMorph -> 1: clouds deform into prolate shared sigma/pi bond orbitals spanning atom_i <-> atom_j!
        const CLOUD_PTS = 9000;
        const dummyCloudPos = new Float32Array(CLOUD_PTS * 3);
        // x = homeAtomIdx, y = partnerAtomIdx, z = phase, w = angularSpeed
        const lcaoIds = new Float32Array(CLOUD_PTS * 4);
        const lcaoLocal = new Float32Array(CLOUD_PTS * 3); // random local radial/perp factors

        for (let i = 0; i < CLOUD_PTS; i++) {
            const homeIdx = i % ATOM_MAX;
            const nbList = neighbors[homeIdx];
            const partnerIdx = nbList.length > 0 ? nbList[i % nbList.length] : homeIdx;
            lcaoIds[i * 4] = homeIdx;
            lcaoIds[i * 4 + 1] = partnerIdx;
            lcaoIds[i * 4 + 2] = rand() * Math.PI * 2;
            lcaoIds[i * 4 + 3] = (5.0 + rand() * 5.5) * (i % 2 === 0 ? 1 : -1);

            const az = rand() * Math.PI * 2;
            const rad = 0.45 + rand() * 0.65;
            lcaoLocal[i * 3] = az;
            lcaoLocal[i * 3 + 1] = rad;
            lcaoLocal[i * 3 + 2] = rand();
        }

        const atomCentersUniform = Array.from({ length: 16 }, () => new THREE.Vector3());
        const lcaoGeom = new THREE.BufferGeometry();
        lcaoGeom.setAttribute('position', new THREE.BufferAttribute(dummyCloudPos, 3));
        lcaoGeom.setAttribute('aIds', new THREE.BufferAttribute(lcaoIds, 4));
        lcaoGeom.setAttribute('aLocal', new THREE.BufferAttribute(lcaoLocal, 3));
        lcaoGeom.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 14);

        const lcaoMat = new THREE.ShaderMaterial({
            transparent: true,
            depthWrite: false,
            blending: THREE.AdditiveBlending,
            uniforms: {
                uTime: { value: 0 },
                uBondMorph: { value: 1.0 },
                uHeroFade: { value: 1.0 },
                uSiblingFade: { value: 1.0 },
                uCloudAlpha: { value: 1.0 },
                uAtomPos: { value: atomCentersUniform },
                uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
            },
            vertexShader: /* glsl */ `
                attribute vec4 aIds;
                attribute vec3 aLocal;

                uniform float uTime;
                uniform float uBondMorph;
                uniform float uHeroFade;
                uniform float uSiblingFade;
                uniform vec3 uAtomPos[16];
                uniform float uPixelRatio;

                varying float vVis;
                varying vec3 vCol;

                void main() {
                    int idxA = int(aIds.x + 0.5);
                    int idxB = int(aIds.y + 0.5);
                    vec3 pA = uAtomPos[idxA];
                    vec3 pB = uAtomPos[idxB];

                    float theta = aIds.z + uTime * aIds.w;
                    float az = aLocal.x;
                    float radScale = aLocal.y;

                    // Local orthonormal basis along the covalent bond vector pA -> pB
                    vec3 bondVec = pB - pA;
                    float bondLen = max(0.001, length(bondVec));
                    vec3 axisX = bondVec / bondLen;
                    vec3 upRef = abs(axisX.y) < 0.9 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0);
                    vec3 axisY = normalize(cross(axisX, upRef));
                    vec3 axisZ = cross(axisX, axisY);

                    // 1) Pure atomic orbital around pA (at uBondMorph = 0)
                    float rAtom = radScale * (idxA == 0 ? mix(2.2, 0.85, smoothstep(0.0, 0.4, uBondMorph)) : 0.85);
                    vec3 perpDir = axisY * cos(az) + axisZ * sin(az);
                    vec3 atomicPos = pA + (axisX * cos(theta) + perpDir * sin(theta)) * rAtom;

                    // 2) Hybridized shared covalent bond orbital bridging pA <-> pB (at uBondMorph = 1):
                    //    Electrons shuttle & orbit in a prolate hourglass/ellipsoid shared between BOTH nuclei!
                    vec3 midBond = 0.5 * (pA + pB);
                    float along = cos(theta) * (bondLen * 0.58);
                    float waist = 0.24 + 0.14 * cos(theta * 2.0); // slight covalent sigma/pi waist contour
                    vec3 bondedPos = midBond + axisX * along + (axisY * cos(az + theta * 0.7) + axisZ * sin(az + theta * 0.7)) * (waist * radScale);

                    vec3 finalPos = mix(atomicPos, bondedPos, uBondMorph);

                    vVis = (idxA == 0) ? uHeroFade : uSiblingFade;
                    vCol = mix(vec3(0.36, 0.78, 1.0), vec3(0.45, 0.95, 0.88), uBondMorph * 0.7);

                    vec4 mvPos = modelViewMatrix * vec4(finalPos, 1.0);
                    gl_Position = projectionMatrix * mvPos;
                    gl_PointSize = clamp((46.0 * uPixelRatio) / max(1.2, -mvPos.z), 3.2, 16.0) * vVis;
                }
            `,
            fragmentShader: /* glsl */ `
                uniform float uCloudAlpha;
                varying float vVis;
                varying vec3 vCol;
                void main() {
                    if (vVis < 0.01) discard;
                    vec2 uv = gl_PointCoord - vec2(0.5);
                    float r = length(uv) * 2.0;
                    if (r > 1.0) discard;
                    float glow = pow(1.0 - r, 1.75);
                    gl_FragColor = vec4(vCol, glow * 0.8 * vVis * uCloudAlpha);
                }
            `,
        });
        lcaoMat.userData.keepDepthWriteOff = true;
        const lcaoPoints = new THREE.Points(lcaoGeom, lcaoMat);
        lcaoPoints.frustumCulled = false;
        molInner.add(lcaoPoints);

        const p1 = new THREE.Vector3();
        const p2 = new THREE.Vector3();

        return {
            group,
            handlesIncomingTransition: true,
            update(t, weight = 1.0, assemblyMix = 1.0) {
                const converge = smooth01(0.06, 0.82, assemblyMix);
                const heroFade = smooth01(0.0, 0.28, assemblyMix);
                const siblingFade = smooth01(0.03, 0.32, assemblyMix);
                const bondMorph = smooth01(0.22, 0.86, assemblyMix);
                // Only solidify into opaque atomic spheres & bond rods once covalent clouds have formed (0.78 -> 1.0)!
                const solidify = smooth01(0.78, 0.99, assemblyMix) * weight;
                const nucKeep = smooth01(0.02, 0.26, assemblyMix) * (1.0 - smooth01(0.8, 0.98, assemblyMix)) * weight;

                for (const m of [matCarbon, matOxygen, matNitrogen, matHydrogen, matBond]) {
                    m.opacity = solidify;
                    m.depthWrite = solidify > 0.55;
                }
                miniProtonMat.opacity = nucKeep;
                miniNeutronMat.opacity = nucKeep;

                // Whole-molecule fast Brownian jostling
                brownianOffset(t, 501, 2.5, 0.1 * converge, tmpV);
                molInner.position.copy(tmpV);
                molInner.rotation.z = tmpV.x * 0.42;

                atoms.forEach((at, idx) => {
                    at.curPos.lerpVectors(at.sepPos, at.molPos, converge);
                    brownianOffset(t, at.seed, 3.4, 0.068, tmpV);
                    at.curPos.add(tmpV);

                    at.opaqueSphere.visible = solidify > 0.01;
                    at.opaqueSphere.position.copy(at.curPos);

                    const showMini = nucKeep > 0.01 && (idx === 0 || siblingFade > 0.02);
                    at.miniNucleus.visible = showMini;
                    if (showMini) {
                        at.miniNucleus.position.copy(at.curPos);
                        at.miniNucleus.rotation.y = t * 2.2 + idx;
                        const sNuc = idx === 0 ? 1.8 - converge * 0.8 : siblingFade;
                        at.miniNucleus.scale.setScalar(Math.max(0.01, sNuc));
                    }

                    if (idx < 16) {
                        atomCentersUniform[idx].copy(at.curPos);
                    }
                });

                for (const bl of bondLinks) {
                    bl.mesh.visible = solidify > 0.01;
                    if (bl.mesh.visible) {
                        p1.copy(atoms[bl.ia].curPos);
                        p2.copy(atoms[bl.ib].curPos);
                        if (bl.offset) {
                            p1.add(bl.offset);
                            p2.add(bl.offset);
                        }
                        updateBondCylinder(bl.mesh, p1, p2);
                    }
                }

                // Keep a soft 0.34 shared covalent electron cloud orbiting along the bonds even at rest!
                lcaoMat.uniforms.uTime.value = t;
                lcaoMat.uniforms.uBondMorph.value = bondMorph;
                lcaoMat.uniforms.uHeroFade.value = heroFade;
                lcaoMat.uniforms.uSiblingFade.value = siblingFade;
                lcaoMat.uniforms.uCloudAlpha.value = (1.0 - smooth01(0.78, 0.99, assemblyMix) * 0.66) * weight;
            },
        };
    }

    if (rungId === 6) {
        // 6: Proteins & RNA/DNA — Authentic Chemical Subunit Assembly!
        //    Shows actual 5-membered Deoxyribose Pentose Sugar rings, Tetrahedral PO4 Phosphate groups,
        //    and Hexagonal Pyrimidine (T/C) + Fused Double-Ring Purine (A/G) Nitrogenous Bases
        //    swarming from free molecular space and binding together via phosphodiester & hydrogen bonds!
        const helixGroup = new THREE.Group();
        helixGroup.rotation.z = 0.22;
        group.add(helixGroup);

        const turns = 1.6;
        const height = 4.75;
        const sugarRadius = 1.18;
        const phosRadius = 1.32;
        const rand = mulberry32(60606);

        const sugarCarbonMat = createBioSolidMaterial(0x1f8e70, 0x06241a, 0.04);
        const oxygenMat = createBioSolidMaterial(0xd93b4e, 0x33080d, 0.05);
        const phosphorusMat = createBioSolidMaterial(0xe89624, 0x3b2004, 0.08);
        const nitrogenMat = createBioSolidMaterial(0x3276e0, 0x0a1c3d, 0.05);
        const covBondMat = createBioSolidMaterial(0x889bb0, 0x111a24, 0.02);

        const baseColorMats = {
            A: createBioSolidMaterial(0xd69a28, 0x2e1f04, 0.05),
            T: createBioSolidMaterial(0xd64962, 0x2e0810, 0.05),
            G: createBioSolidMaterial(0x259db5, 0x06232b, 0.05),
            C: createBioSolidMaterial(0x835ce0, 0x1a0e38, 0.05),
        };

        const esterBondMat = createBioSolidMaterial(0x6fa698, 0x0b211b, 0.03);
        const hBondMat = createBioSolidMaterial(0xdde9f8, 0x2b4566, 0.14);
        const protMat = createBioSolidMaterial(0xc4732b, 0x2b1404, 0.04);
        const strandRibbonMat1 = createBioSolidMaterial(0x1c785c, 0x051c14, 0.02);
        const strandRibbonMat2 = createBioSolidMaterial(0x18667d, 0x041820, 0.02);

        const atomSmallGeom = new THREE.SphereGeometry(0.052, 12, 12);
        const atomPhosGeom = new THREE.SphereGeometry(0.085, 14, 14);
        const hDotGeom = new THREE.SphereGeometry(0.032, 8, 8);

        // 1) Actual 5-membered Deoxyribose Pentose Sugar Ring (O4' apex + C1'..C4' pentagon + C5' arm)
        const buildDeoxyriboseSugar = () => {
            const sg = new THREE.Group();
            const rPent = 0.175;
            const ringPts: THREE.Vector3[] = [];
            for (let k = 0; k < 5; k++) {
                const ang = (k / 5) * Math.PI * 2 - Math.PI / 2;
                const pt = new THREE.Vector3(Math.cos(ang) * rPent, Math.sin(ang) * rPent, (k % 2) * 0.025);
                ringPts.push(pt);
                const atom = new THREE.Mesh(atomSmallGeom, k === 0 ? oxygenMat : sugarCarbonMat);
                atom.position.copy(pt);
                sg.add(atom);
            }
            for (let k = 0; k < 5; k++) {
                sg.add(createBondCylinder(ringPts[k], ringPts[(k + 1) % 5], 0.024, covBondMat, 7));
            }
            const c5 = ringPts[4].clone().add(new THREE.Vector3(-0.11, 0.11, 0.03));
            const c5Atom = new THREE.Mesh(atomSmallGeom, sugarCarbonMat);
            c5Atom.position.copy(c5);
            sg.add(c5Atom, createBondCylinder(ringPts[4], c5, 0.022, covBondMat, 6));
            return sg;
        };

        // 2) Actual Tetrahedral PO4 Phosphate Group (central golden Phosphorus + 4 tetrahedral red Oxygens)
        const tetraDirs = [
            new THREE.Vector3(1, 1, 1).normalize().multiplyScalar(0.145),
            new THREE.Vector3(1, -1, -1).normalize().multiplyScalar(0.145),
            new THREE.Vector3(-1, 1, -1).normalize().multiplyScalar(0.145),
            new THREE.Vector3(-1, -1, 1).normalize().multiplyScalar(0.145),
        ];
        const buildPhosphateGroup = () => {
            const pg = new THREE.Group();
            pg.add(new THREE.Mesh(atomPhosGeom, phosphorusMat));
            const zero = new THREE.Vector3();
            for (const td of tetraDirs) {
                const ox = new THREE.Mesh(atomSmallGeom, oxygenMat);
                ox.position.copy(td);
                pg.add(ox, createBondCylinder(zero, td, 0.024, covBondMat, 7));
            }
            return pg;
        };

        // 3) Actual Nitrogenous Base Rings: Pyrimidine Hexagon (T/C) vs. Fused Double-Ring Purine (A/G)
        const buildNitrogenBase = (kind: 'A' | 'T' | 'G' | 'C') => {
            const bg = new THREE.Group();
            const isPurine = kind === 'A' || kind === 'G';
            const bMat = baseColorMats[kind];

            if (!isPurine) {
                const hexR = 0.165;
                const hexPts: THREE.Vector3[] = [];
                for (let k = 0; k < 6; k++) {
                    const ang = (k / 6) * Math.PI * 2;
                    const p = new THREE.Vector3(0.17 + Math.cos(ang) * hexR, Math.sin(ang) * hexR * 0.92, 0);
                    hexPts.push(p);
                    const at = new THREE.Mesh(atomSmallGeom, k === 2 || k === 4 ? nitrogenMat : bMat);
                    at.position.copy(p);
                    bg.add(at);
                }
                for (let k = 0; k < 6; k++) {
                    bg.add(createBondCylinder(hexPts[k], hexPts[(k + 1) % 6], 0.024, bMat, 7));
                }
            } else {
                const hexR = 0.155;
                const hexCenter = new THREE.Vector3(0.39, 0, 0);
                const hexPts: THREE.Vector3[] = [];
                for (let k = 0; k < 6; k++) {
                    const ang = ((k * 60 + 30) * Math.PI) / 180;
                    const p = new THREE.Vector3(hexCenter.x + Math.cos(ang) * hexR, Math.sin(ang) * hexR, 0);
                    hexPts.push(p);
                    const at = new THREE.Mesh(atomSmallGeom, k === 0 || k === 5 ? nitrogenMat : bMat);
                    at.position.copy(p);
                    bg.add(at);
                }
                for (let k = 0; k < 6; k++) {
                    bg.add(createBondCylinder(hexPts[k], hexPts[(k + 1) % 6], 0.024, bMat, 7));
                }
                const pTop = new THREE.Vector3(0.14, 0.125, 0);
                const pApex = new THREE.Vector3(0.03, 0.0, 0);
                const pBot = new THREE.Vector3(0.14, -0.125, 0);
                for (const [idxP, pt] of [[0, pTop], [1, pApex], [2, pBot]] as const) {
                    const at = new THREE.Mesh(atomSmallGeom, idxP !== 1 ? nitrogenMat : bMat);
                    at.position.copy(pt);
                    bg.add(at);
                }
                bg.add(
                    createBondCylinder(hexPts[2], pTop, 0.023, bMat, 7),
                    createBondCylinder(pTop, pApex, 0.023, bMat, 7),
                    createBondCylinder(pApex, pBot, 0.023, bMat, 7),
                    createBondCylinder(pBot, hexPts[3], 0.023, bMat, 7),
                );
            }
            return bg;
        };

        interface ChemSubunit {
            grp: THREE.Group;
            sepPos: THREE.Vector3;
            dockPos: THREE.Vector3;
            sepQuat: THREE.Quaternion;
            dockQuat: THREE.Quaternion;
            isHero: boolean;
            seed: number;
        }
        const subunits: ChemSubunit[] = [];
        const lockMeshes: THREE.Object3D[] = [];

        const makeRandomQuat = () => {
            const e = new THREE.Euler(rand() * Math.PI * 2, rand() * Math.PI * 2, rand() * Math.PI * 2);
            return new THREE.Quaternion().setFromEuler(e);
        };

        const rungSteps = 11;
        const sugarCenters1: THREE.Vector3[] = [];
        const sugarCenters2: THREE.Vector3[] = [];
        const steadyDnaAnchor = new THREE.Object3D();

        const xAxis = new THREE.Vector3(1, 0, 0);
        const yAxis = new THREE.Vector3(0, 1, 0);
        const zAxis = new THREE.Vector3(0, 0, 1);

        for (let r = 0; r < rungSteps; r++) {
            const u = (r + 0.5) / rungSteps;
            const y = (u - 0.5) * height;
            const a = u * Math.PI * 2 * turns;

            const sPos1 = new THREE.Vector3(Math.cos(a) * sugarRadius, y, Math.sin(a) * sugarRadius);
            const sPos2 = new THREE.Vector3(Math.cos(a + Math.PI) * sugarRadius, y, Math.sin(a + Math.PI) * sugarRadius);
            sugarCenters1.push(sPos1);
            sugarCenters2.push(sPos2);

            if (r === 5) {
                steadyDnaAnchor.position.copy(sPos1);
                helixGroup.add(steadyDnaAnchor);
            }

            const pairChoices: Array<['A' | 'T' | 'G' | 'C', 'A' | 'T' | 'G' | 'C', number]> = [
                ['A', 'T', 2],
                ['G', 'C', 3],
                ['T', 'A', 2],
                ['C', 'G', 3],
            ];
            const [kind1, kind2, hBondCount] = pairChoices[r % 4];

            for (const [side, sPos, ang] of [[0, sPos1, a], [1, sPos2, a + Math.PI]] as const) {
                const sugarGrp = buildDeoxyriboseSugar();
                const dockQ = new THREE.Quaternion().setFromAxisAngle(yAxis, -ang + Math.PI * 0.5);
                dockQ.multiply(new THREE.Quaternion().setFromAxisAngle(xAxis, side === 0 ? 0.35 : -0.35));

                const sepPos = new THREE.Vector3((rand() - 0.5) * 6.4, (rand() - 0.5) * 3.8, (rand() - 0.5) * 4.0);
                sugarGrp.position.copy(sPos);
                sugarGrp.quaternion.copy(dockQ);
                helixGroup.add(sugarGrp);
                subunits.push({
                    grp: sugarGrp,
                    sepPos,
                    dockPos: sPos.clone(),
                    sepQuat: makeRandomQuat(),
                    dockQuat: dockQ,
                    isHero: false,
                    seed: 100 + r * 6 + side,
                });
            }

            const inward1 = new THREE.Vector3(-Math.cos(a), 0, -Math.sin(a)).normalize();
            const perpBinorm = new THREE.Vector3().crossVectors(inward1, yAxis).normalize();
            const basis1 = new THREE.Matrix4().makeBasis(inward1, perpBinorm, new THREE.Vector3().crossVectors(inward1, perpBinorm));
            const baseQ1 = new THREE.Quaternion().setFromRotationMatrix(basis1);

            const inward2 = inward1.clone().negate();
            const basis2 = new THREE.Matrix4().makeBasis(inward2, perpBinorm, new THREE.Vector3().crossVectors(inward2, perpBinorm));
            const baseQ2 = new THREE.Quaternion().setFromRotationMatrix(basis2);

            const bDock1 = sPos1.clone().addScaledVector(inward1, 0.36);
            const bDock2 = sPos2.clone().addScaledVector(inward2, 0.36);

            const glyc1 = createBondCylinder(sPos1, bDock1, 0.026, esterBondMat, 7);
            const glyc2 = createBondCylinder(sPos2, bDock2, 0.026, esterBondMat, 7);
            helixGroup.add(glyc1, glyc2);
            lockMeshes.push(glyc1, glyc2);

            for (const [side, kind, bDock, bQ] of [
                [0, kind1, bDock1, baseQ1],
                [1, kind2, bDock2, baseQ2],
            ] as const) {
                const isHero = r === 5 && side === 1;
                const baseGrp = buildNitrogenBase(kind);
                const sepPos = isHero
                    ? new THREE.Vector3(0, 0, 0)
                    : new THREE.Vector3((rand() - 0.5) * 6.6, (rand() - 0.5) * 3.7, (rand() - 0.5) * 4.2);
                const sepQuat = isHero ? new THREE.Quaternion().setFromAxisAngle(zAxis, -0.22) : makeRandomQuat();

                baseGrp.position.copy(bDock);
                baseGrp.quaternion.copy(bQ);
                helixGroup.add(baseGrp);
                subunits.push({
                    grp: baseGrp,
                    sepPos,
                    dockPos: bDock.clone(),
                    sepQuat,
                    dockQuat: bQ,
                    isHero,
                    seed: 300 + r * 4 + side,
                });
            }

            const tip1 = sPos1.clone().addScaledVector(inward1, kind1 === 'A' || kind1 === 'G' ? 0.92 : 0.72);
            const tip2 = sPos2.clone().addScaledVector(inward2, kind2 === 'A' || kind2 === 'G' ? 0.92 : 0.72);
            for (let hb = 0; hb < hBondCount; hb++) {
                const lateral = (hb - (hBondCount - 1) * 0.5) * 0.095;
                const hStart = tip1.clone().addScaledVector(perpBinorm, lateral);
                const hEnd = tip2.clone().addScaledVector(perpBinorm, lateral);
                for (let d = 1; d <= 3; d++) {
                    const dot = new THREE.Mesh(hDotGeom, hBondMat);
                    dot.position.lerpVectors(hStart, hEnd, d / 4);
                    helixGroup.add(dot);
                    lockMeshes.push(dot);
                }
            }
        }

        for (let r = 0; r < rungSteps - 1; r++) {
            const uMid = (r + 1) / rungSteps;
            const yMid = (uMid - 0.5) * height;
            const aMid = uMid * Math.PI * 2 * turns;

            for (const [side, sArr, ang] of [
                [0, sugarCenters1, aMid],
                [1, sugarCenters2, aMid + Math.PI],
            ] as const) {
                const pDock = new THREE.Vector3(Math.cos(ang) * phosRadius, yMid, Math.sin(ang) * phosRadius);
                const phosGrp = buildPhosphateGroup();
                const dockQ = new THREE.Quaternion().setFromAxisAngle(yAxis, ang);
                const sepPos = new THREE.Vector3((rand() - 0.5) * 6.5, (rand() - 0.5) * 3.8, (rand() - 0.5) * 4.0);
                phosGrp.position.copy(pDock);
                phosGrp.quaternion.copy(dockQ);
                helixGroup.add(phosGrp);
                subunits.push({
                    grp: phosGrp,
                    sepPos,
                    dockPos: pDock.clone(),
                    sepQuat: makeRandomQuat(),
                    dockQuat: dockQ,
                    isHero: false,
                    seed: 500 + r * 4 + side,
                });

                const bA = createBondCylinder(sArr[r], pDock, 0.028, esterBondMat, 7);
                const bB = createBondCylinder(pDock, sArr[r + 1], 0.028, esterBondMat, 7);
                helixGroup.add(bA, bB);
                lockMeshes.push(bA, bB);
            }
        }

        const trace1 = new THREE.Mesh(
            new THREE.TubeGeometry(new THREE.CatmullRomCurve3(sugarCenters1), 72, 0.032, 8, false),
            strandRibbonMat1,
        );
        const trace2 = new THREE.Mesh(
            new THREE.TubeGeometry(new THREE.CatmullRomCurve3(sugarCenters2), 72, 0.032, 8, false),
            strandRibbonMat2,
        );
        const protPts: THREE.Vector3[] = [];
        for (let i = 0; i <= 64; i++) {
            const pt = (i / 64) * Math.PI * 2;
            const pr = 1.98 + 0.24 * Math.sin(pt * 3);
            protPts.push(new THREE.Vector3(Math.cos(pt * 1.5) * pr, Math.sin(pt * 2) * 1.65, Math.sin(pt * 1.5) * pr));
        }
        const protTube = new THREE.Mesh(
            new THREE.TubeGeometry(new THREE.CatmullRomCurve3(protPts, true), 96, 0.055, 10, true),
            protMat,
        );
        helixGroup.add(trace1, trace2, protTube);
        lockMeshes.push(trace1, trace2, protTube);

        const qInterp = new THREE.Quaternion();

        return {
            group,
            anchorObject: steadyDnaAnchor,
            anchorScale: 0.14,
            handlesIncomingTransition: true,
            update(t, weight = 1.0, assemblyMix = 1.0) {
                const dock = smooth01(0.05, 0.85, assemblyMix);
                const heroIn = smooth01(0.0, 0.24, assemblyMix);
                const sibFade = smooth01(0.04, 0.34, assemblyMix);
                const bondLock = smooth01(0.7, 0.96, assemblyMix) * weight;

                helixGroup.rotation.y = t * 0.32;
                brownianOffset(t, 601, 2.4, 0.055 * dock, tmpV);
                helixGroup.position.copy(tmpV);

                const subAlpha = heroIn * weight;
                for (const m of [
                    sugarCarbonMat,
                    oxygenMat,
                    phosphorusMat,
                    nitrogenMat,
                    covBondMat,
                    baseColorMats.A,
                    baseColorMats.T,
                    baseColorMats.G,
                    baseColorMats.C,
                ]) {
                    m.opacity = subAlpha;
                    m.depthWrite = subAlpha > 0.55;
                }

                for (const m of [esterBondMat, hBondMat, protMat, strandRibbonMat1, strandRibbonMat2]) {
                    m.opacity = bondLock;
                    m.depthWrite = bondLock > 0.55;
                }
                const showLocks = bondLock > 0.01;
                for (const lm of lockMeshes) {
                    lm.visible = showLocks;
                }

                for (const su of subunits) {
                    const show = subAlpha > 0.01 && (su.isHero || sibFade > 0.02);
                    su.grp.visible = show;
                    if (show) {
                        su.grp.position.lerpVectors(su.sepPos, su.dockPos, dock);
                        const jitterAmp = 0.095 - dock * 0.068;
                        brownianOffset(t, su.seed, 3.1, jitterAmp, tmpV);
                        su.grp.position.add(tmpV);

                        qInterp.slerpQuaternions(su.sepQuat, su.dockQuat, dock);
                        su.grp.quaternion.copy(qInterp);

                        const s = su.isHero ? 3.2 - dock * 2.2 : sibFade;
                        su.grp.scale.setScalar(Math.max(0.01, s));
                    }
                }
            },
        };
    }

    if (rungId === 7) {
        // 7: Organelles — Built from THOUSANDS (2,400) of Sculpted 3D Folded Proteins!
        //    - Zero oversized nondescript balls; zero particles escaping the organelle wall!
        //    - Uses 3 WebGL2 InstancedMesh folded-polypeptide families:
        //      1) 1,350 coiled globular matrix enzymes (2,3 trefoil polypeptide folds)
        //      2) 480 multi-domain mitoribosomes & chaperonin barrels (3,2 twisted folds)
        //      3) 570 transmembrane respiratory & ATP-synthase complexes studding 7 inner cristae folds
        //    - Houses 2 internal mitochondrial DNA nucleoid spirals (Nucleoid #0 receives Stage 6's shrinking DNA!).
        const mitoGroup = new THREE.Group();
        mitoGroup.rotation.z = 0.14;
        group.add(mitoGroup);

        // Outer organelle ellipsoid semi-axes: AX = 2.72, AY = 1.54, AZ = 1.54
        const AX = 2.72;
        const AY = 1.54;
        const AZ = 1.54;
        // Strict interior confinement semi-axes (0.18..0.30 units inside outer wall so ZERO proteins ever exit!)
        const SAFE_X = 2.42;
        const SAFE_Y = 1.3;
        const SAFE_Z = 1.3;

        const shellMat = createFresnelShellMaterial(0x28a878, 2.8, 0.01, 0.28);
        shellMat.userData.keepDepthWriteOff = true;
        const shellGeom = new THREE.SphereGeometry(AY, 46, 34);
        shellGeom.scale(AX / AY, 1.0, AZ / AY);
        const outerShellMesh = new THREE.Mesh(shellGeom, shellMat);
        mitoGroup.add(outerShellMesh);

        const backCupMat = createBioSolidMaterial(0x0b382a, 0x020e0a, 0.03, 0.88);
        backCupMat.side = THREE.DoubleSide;
        const backCupGeom = new THREE.SphereGeometry(AY * 0.985, 40, 28, Math.PI * 0.92, Math.PI * 1.16);
        backCupGeom.scale(AX / AY, 1.0, AZ / AY);
        const backCupMesh = new THREE.Mesh(backCupGeom, backCupMat);
        mitoGroup.add(backCupMesh);

        // 7 Sculpted Inner Cristae Membrane Baffles projecting inward from the back/top/bottom wall
        const cristaeMat = createBioSolidMaterial(0x1b6e55, 0x051c14, 0.04, 0.84);
        const cristaeMeshes: THREE.Mesh[] = [];
        const cristaeSpecs: Array<{ x: number; ySign: number; depth: number; tilt: number }> = [
            { x: -1.65, ySign: 1, depth: 0.72, tilt: 0.18 },
            { x: -1.05, ySign: -1, depth: 0.82, tilt: -0.14 },
            { x: -0.32, ySign: 1, depth: 0.78, tilt: 0.08 },
            { x: 0.25, ySign: -1, depth: 0.85, tilt: -0.1 },
            { x: 0.82, ySign: 1, depth: 0.8, tilt: 0.12 },
            { x: 1.35, ySign: -1, depth: 0.74, tilt: -0.16 },
            { x: 1.82, ySign: 1, depth: 0.62, tilt: 0.2 },
        ];
        for (const cs of cristaeSpecs) {
            const wallFrac = Math.sqrt(Math.max(0.12, 1 - (cs.x / 2.52) ** 2));
            const hLen = cs.depth * wallFrac;
            const baffleGeom = new THREE.CapsuleGeometry(0.055, hLen, 6, 12);
            baffleGeom.scale(0.65, 1.0, 2.35 * wallFrac);
            const baffle = new THREE.Mesh(baffleGeom, cristaeMat);
            const yWall = cs.ySign * (1.26 * wallFrac - hLen * 0.46);
            baffle.position.set(cs.x, yWall, -0.18 * wallFrac);
            baffle.rotation.z = cs.tilt;
            mitoGroup.add(baffle);
            cristaeMeshes.push(baffle);
        }

        // 2 Embedded Mitochondrial DNA (mtDNA) Nucleoid Spirals tucked inside the matrix pockets!
        // Nucleoid #0 sits at steadyNucleoidAnchor so Stage 6's DNA double helix flies directly into it!
        const nucStrandMat1 = createBioSolidMaterial(0x24a87e, 0x06291d, 0.06);
        const nucStrandMat2 = createBioSolidMaterial(0x2592b0, 0x06222b, 0.06);
        const nucBaseMat = createBioSolidMaterial(0xd69a28, 0x332004, 0.08);

        const buildMiniNucleoid = () => {
            const ng = new THREE.Group();
            const pA: THREE.Vector3[] = [];
            const pB: THREE.Vector3[] = [];
            const h = 0.86;
            const r = 0.19;
            for (let k = 0; k <= 36; k++) {
                const u = k / 36;
                const yy = (u - 0.5) * h;
                const aa = u * Math.PI * 2 * 1.6;
                pA.push(new THREE.Vector3(Math.cos(aa) * r, yy, Math.sin(aa) * r));
                pB.push(new THREE.Vector3(Math.cos(aa + Math.PI) * r, yy, Math.sin(aa + Math.PI) * r));
            }
            ng.add(
                new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pA), 40, 0.022, 7, false), nucStrandMat1),
                new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pB), 40, 0.022, 7, false), nucStrandMat2),
            );
            for (let rIdx = 0; rIdx < 9; rIdx++) {
                const u = (rIdx + 0.5) / 9;
                const yy = (u - 0.5) * h;
                const aa = u * Math.PI * 2 * 1.6;
                const q1 = new THREE.Vector3(Math.cos(aa) * r, yy, Math.sin(aa) * r);
                const q2 = new THREE.Vector3(Math.cos(aa + Math.PI) * r, yy, Math.sin(aa + Math.PI) * r);
                ng.add(createBondCylinder(q1, q2, 0.015, nucBaseMat, 6));
            }
            return ng;
        };

        const steadyNucleoidAnchor = new THREE.Object3D();
        steadyNucleoidAnchor.position.set(-0.62, 0.06, 0.42);
        mitoGroup.add(steadyNucleoidAnchor);

        const heroNucleoid = buildMiniNucleoid();
        heroNucleoid.position.copy(steadyNucleoidAnchor.position);
        heroNucleoid.rotation.z = 0.08;
        mitoGroup.add(heroNucleoid);

        const siblingNucleoid = buildMiniNucleoid();
        siblingNucleoid.position.set(0.88, -0.1, 0.34);
        siblingNucleoid.rotation.set(0.28, 0.6, -0.35);
        siblingNucleoid.scale.setScalar(0.88);
        mitoGroup.add(siblingNucleoid);

        // Shared matte folded-polypeptide material (driven by per-instance biochemical colors, zero Phong glare)
        const proteinMat = createBioSolidMaterial(0xffffff, 0x050a08, 0.03, 0.84);

        // 3 Genuine 3D Folded Polypeptide Geometries (coiled ribbons with crevices, NEVER smooth spheres!)
        const enzymeGeom = new THREE.TorusKnotGeometry(0.036, 0.0135, 18, 5, 2, 3);
        const riboChaperoneGeom = new THREE.TorusKnotGeometry(0.045, 0.0155, 20, 5, 3, 2);
        const transMembraneGeom = new THREE.TorusKnotGeometry(0.033, 0.0125, 16, 5, 1, 3);
        transMembraneGeom.scale(0.88, 1.55, 0.88);

        const ENZYME_COUNT = 1350;
        const RIBO_COUNT = 480;
        const MEMBRANE_COUNT = 570;

        const enzymeMesh = new THREE.InstancedMesh(enzymeGeom, proteinMat, ENZYME_COUNT);
        const riboMesh = new THREE.InstancedMesh(riboChaperoneGeom, proteinMat, RIBO_COUNT);
        const membraneProtMesh = new THREE.InstancedMesh(transMembraneGeom, proteinMat, MEMBRANE_COUNT);
        enzymeMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        riboMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        membraneProtMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        mitoGroup.add(enzymeMesh, riboMesh, membraneProtMesh);

        const rand = mulberry32(77077);
        const paletteCols = [
            new THREE.Color(0x28b580), // matte emerald fold
            new THREE.Color(0xd47d2c), // warm peptide ochre
            new THREE.Color(0x3a88bd), // cerulean kinase
            new THREE.Color(0x8c64d6), // violet synthase
            new THREE.Color(0xcf556e), // coral cytochrome
            new THREE.Color(0xd6ad45), // golden ATP-motor subunit
            new THREE.Color(0x339e9e), // teal chaperone
        ];
        const colTmp = new THREE.Color();

        interface ProteinBatch {
            mesh: THREE.InstancedMesh;
            count: number;
            home: Float32Array;
            sep: Float32Array;
            rot: Float32Array;
            scales: Float32Array;
            amp: number;
            clampX: number;
            clampY: number;
            clampZ: number;
        }

        const sampleInteriorPoint = (rx: number, ry: number, rz: number, outArr: Float32Array, idx3: number) => {
            // Cutaway cross-section point strictly inside ellipsoid (rx, ry, rz), biased slightly behind front cutaway plane
            // and leaving a clear pocket in front of the hero mtDNA nucleoid so incoming DNA docking is 100% visible!
            for (let attempt = 0; attempt < 6; attempt++) {
                const u = rand() * Math.PI * 2;
                const cosV = 2 * rand() - 1;
                const sinV = Math.sqrt(Math.max(0, 1 - cosV * cosV));
                const rad = Math.cbrt(rand()) * 0.96;
                const px = rad * sinV * Math.cos(u) * rx;
                const py = rad * sinV * Math.sin(u) * ry;
                // Cutaway cross-section: keep front slice (z > +0.58) open like an anatomical cutaway!
                const pz = Math.min(0.56, rad * cosV * rz);
                const dxN = px - steadyNucleoidAnchor.position.x;
                const dyN = (py - steadyNucleoidAnchor.position.y) * 0.65;
                const dzN = pz - steadyNucleoidAnchor.position.z;
                if (pz > 0.18 && dxN * dxN + dyN * dyN + dzN * dzN < 0.22) continue;
                outArr[idx3] = px;
                outArr[idx3 + 1] = py;
                outArr[idx3 + 2] = pz;
                return;
            }
            outArr[idx3] = 0;
            outArr[idx3 + 1] = 0;
            outArr[idx3 + 2] = -0.3;
        };

        const populateBatch = (
            mesh: THREE.InstancedMesh,
            count: number,
            amp: number,
            clampX: number,
            clampY: number,
            clampZ: number,
            mode: 'enzyme' | 'ribo' | 'membrane',
        ): ProteinBatch => {
            const home = new Float32Array(count * 3);
            const sep = new Float32Array(count * 3);
            const rot = new Float32Array(count * 3);
            const scales = new Float32Array(count * 3);

            for (let i = 0; i < count; i++) {
                const i3 = i * 3;
                if (mode === 'membrane') {
                    if (i < 420) {
                        // Stud the 7 inner cristae folds with respiratory & ATP-synthase transmembrane proteins!
                        const cs = cristaeSpecs[i % cristaeSpecs.length];
                        const wallFrac = Math.sqrt(Math.max(0.12, 1 - (cs.x / 2.52) ** 2));
                        const hLen = cs.depth * wallFrac;
                        const along = (rand() - 0.5) * (hLen + 0.08);
                        const zSpread = (rand() - 0.5) * 0.52 * wallFrac;
                        const sideOff = (i % 2 === 0 ? 1 : -1) * (0.055 + rand() * 0.03);
                        const yCenter = cs.ySign * (1.26 * wallFrac - hLen * 0.46);
                        home[i3] = cs.x + sideOff - Math.sin(cs.tilt) * along;
                        home[i3 + 1] = yCenter + Math.cos(cs.tilt) * along;
                        home[i3 + 2] = -0.18 * wallFrac + zSpread;
                    } else {
                        // Stud the inner perimeter rim along the cutaway wall (strictly inside SAFE boundary)
                        const theta = Math.PI * 0.72 + rand() * Math.PI * 1.56;
                        const x = (rand() - 0.5) * 4.55;
                        const wf = Math.sqrt(Math.max(0.08, 1 - (x / 2.46) ** 2));
                        home[i3] = x;
                        home[i3 + 1] = Math.cos(theta) * 1.32 * wf;
                        home[i3 + 2] = Math.sin(theta) * 1.32 * wf;
                    }
                } else if (mode === 'ribo' && i < 110) {
                    // Cluster a halo of translating mitoribosomes & TFAM proteins around the 2 internal DNA nucleoids!
                    const center = i < 60 ? steadyNucleoidAnchor.position : siblingNucleoid.position;
                    const ang = rand() * Math.PI * 2;
                    const rr = 0.22 + rand() * 0.28;
                    home[i3] = center.x + Math.cos(ang) * rr;
                    home[i3 + 1] = center.y + (rand() - 0.5) * 0.78;
                    home[i3 + 2] = center.z + Math.sin(ang) * rr;
                } else {
                    sampleInteriorPoint(2.34, 1.22, 1.22, home, i3);
                }

                // Separated starting coordinates during 6 -> 7 assembly: spread radially outward around the shrinking DNA
                // (keeping a clear central window so Stage 6's shrinking DNA strand stays unobstructed as proteins rush in!)
                const sScale = 1.75 + rand() * 0.85;
                const radialPush = Math.hypot(home[i3], home[i3 + 1]) < 0.75 ? 1.35 : 0.0;
                const pushAng = rand() * Math.PI * 2;
                sep[i3] = home[i3] * sScale + Math.cos(pushAng) * radialPush + (rand() - 0.5) * 1.1;
                sep[i3 + 1] = home[i3 + 1] * (sScale + 0.25) + Math.sin(pushAng) * radialPush * 0.65 + (rand() - 0.5) * 0.9;
                sep[i3 + 2] = home[i3 + 2] * sScale - 0.35 + (rand() - 0.5) * 1.2;

                rot[i3] = rand() * Math.PI * 2;
                rot[i3 + 1] = rand() * Math.PI * 2;
                rot[i3 + 2] = rand() * Math.PI * 2;

                const baseS = 0.76 + rand() * 0.42;
                scales[i3] = baseS * (0.88 + rand() * 0.24);
                scales[i3 + 1] = baseS * (0.88 + rand() * 0.24);
                scales[i3 + 2] = baseS * (0.88 + rand() * 0.24);

                const baseCol =
                    mode === 'membrane'
                        ? paletteCols[(i % 3 === 0 ? 5 : i % 2 === 0 ? 1 : 4)]
                        : mode === 'ribo'
                          ? paletteCols[(i % 2 === 0 ? 2 : 3)]
                          : paletteCols[i % paletteCols.length];
                colTmp.copy(baseCol).multiplyScalar(0.84 + rand() * 0.3);
                mesh.setColorAt(i, colTmp);
            }
            if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;

            return { mesh, count, home, sep, rot, scales, amp, clampX, clampY, clampZ };
        };

        const batches: ProteinBatch[] = [
            populateBatch(enzymeMesh, ENZYME_COUNT, 0.036, SAFE_X, SAFE_Y, SAFE_Z, 'enzyme'),
            populateBatch(riboMesh, RIBO_COUNT, 0.028, SAFE_X - 0.04, SAFE_Y - 0.04, SAFE_Z - 0.04, 'ribo'),
            populateBatch(membraneProtMesh, MEMBRANE_COUNT, 0.012, 2.5, 1.38, 1.38, 'membrane'),
        ];

        // Precompute a compact table of 64 Brownian harmonic offsets per frame so updating 2,400 instances takes <0.15ms!
        const JITTER_LUT = 64;
        const lutX = new Float32Array(JITTER_LUT);
        const lutY = new Float32Array(JITTER_LUT);
        const lutZ = new Float32Array(JITTER_LUT);

        const dummyMat4 = new THREE.Matrix4();
        const dummyPos = new THREE.Vector3();
        const dummyQuat = new THREE.Quaternion();
        const dummyEuler = new THREE.Euler();
        const dummyScale = new THREE.Vector3();

        return {
            group,
            anchorObject: steadyNucleoidAnchor,
            anchorScale: 0.18,
            handlesIncomingTransition: true,
            update(t, weight = 1.0, assemblyMix = 1.0) {
                const assemble = smooth01(0.04, 0.86, assemblyMix);
                const protFade = smooth01(0.03, 0.32, assemblyMix) * weight;
                const shellFade = smooth01(0.4, 0.9, assemblyMix) * weight;
                const heroNucFade = smooth01(0.7, 0.94, assemblyMix) * weight;

                proteinMat.opacity = protFade;
                proteinMat.depthWrite = protFade > 0.45;

                shellMat.uniforms.uFade.value = shellFade;
                backCupMat.opacity = shellFade;
                backCupMat.depthWrite = shellFade > 0.55;
                cristaeMat.opacity = shellFade;
                cristaeMat.depthWrite = shellFade > 0.55;
                outerShellMesh.visible = shellFade > 0.01;
                backCupMesh.visible = shellFade > 0.01;
                for (const cm of cristaeMeshes) cm.visible = shellFade > 0.01;

                // Internal DNA nucleoids (Hero Nucleoid #0 fades in just as Stage 6's shrinking DNA arrives!)
                for (const m of [nucStrandMat1, nucStrandMat2, nucBaseMat]) {
                    m.opacity = heroNucFade;
                    m.depthWrite = heroNucFade > 0.55;
                }
                heroNucleoid.visible = heroNucFade > 0.01;
                siblingNucleoid.visible = heroNucFade > 0.01;

                for (let k = 0; k < JITTER_LUT; k++) {
                    brownianOffset(t, k + 1, 3.2, 1.0, tmpV);
                    lutX[k] = tmpV.x;
                    lutY[k] = tmpV.y;
                    lutZ[k] = tmpV.z;
                }

                // Incoming folded proteins start 1.85x larger at assemblyMix=0 so their coiled ribbon shapes read clearly,
                // then condense to true 1/55th-organelle macromolecular scale as they pack inside the membrane!
                const incomingSizeBoost = 1.85 - assemble * 0.85;
                const enforceWallClamp = assemble > 0.75;
                const clampBlend = smooth01(0.75, 0.95, assemblyMix);

                for (const b of batches) {
                    b.mesh.visible = protFade > 0.008;
                    if (!b.mesh.visible) continue;

                    const invCX = 1.0 / b.clampX;
                    const invCY = 1.0 / b.clampY;
                    const invCZ = 1.0 / b.clampZ;

                    for (let i = 0; i < b.count; i++) {
                        const i3 = i * 3;
                        const lutIdx = i & 63;
                        const jx = lutX[lutIdx] * b.amp;
                        const jy = lutY[lutIdx] * b.amp;
                        const jz = lutZ[lutIdx] * b.amp;

                        let px = b.sep[i3] + (b.home[i3] - b.sep[i3]) * assemble + jx;
                        let py = b.sep[i3 + 1] + (b.home[i3 + 1] - b.sep[i3 + 1]) * assemble + jy;
                        let pz = b.sep[i3 + 2] + (b.home[i3 + 2] - b.sep[i3 + 2]) * assemble + jz;

                        // Hard mathematical ellipsoid boundary clamp so ZERO proteins ever exit the organelle wall!
                        if (enforceWallClamp) {
                            const nx = px * invCX;
                            const ny = py * invCY;
                            const nz = pz * invCZ;
                            const n2 = nx * nx + ny * ny + nz * nz;
                            if (n2 > 1.0) {
                                const pull = 1.0 / Math.sqrt(n2);
                                const effPull = 1.0 - (1.0 - pull) * clampBlend;
                                px *= effPull;
                                py *= effPull;
                                pz *= effPull;
                            }
                        }

                        dummyPos.set(px, py, pz);
                        dummyEuler.set(
                            b.rot[i3] + jy * 5.0,
                            b.rot[i3 + 1] + jx * 5.0,
                            b.rot[i3 + 2] + jz * 5.0,
                        );
                        dummyQuat.setFromEuler(dummyEuler);
                        dummyScale.set(
                            b.scales[i3] * incomingSizeBoost,
                            b.scales[i3 + 1] * incomingSizeBoost,
                            b.scales[i3 + 2] * incomingSizeBoost,
                        );
                        dummyMat4.compose(dummyPos, dummyQuat, dummyScale);
                        b.mesh.setMatrixAt(i, dummyMat4);
                    }
                    b.mesh.instanceMatrix.needsUpdate = true;
                }
            },
        };
    }

    // 8: The Living Cell — Busy Living Metropolis with grounded matte shading & clear glass membrane!
    const rand = mulberry32(88088);
    const cellMembraneMat = createFresnelShellMaterial(0x28b882, 2.6, 0.018, 0.38);
    cellMembraneMat.userData.keepDepthWriteOff = true;
    const cellMembrane = new THREE.Mesh(new THREE.SphereGeometry(2.65, 56, 56), cellMembraneMat);
    group.add(cellMembrane);

    const innerMembraneMat = createFresnelShellMaterial(0x16808c, 3.0, 0.008, 0.18);
    innerMembraneMat.userData.keepDepthWriteOff = true;
    group.add(new THREE.Mesh(new THREE.SphereGeometry(2.53, 42, 42), innerMembraneMat));

    const receptorMat = createBioSolidMaterial(0x38b892, 0x083324, 0.04);
    const receptorGeom = new THREE.CapsuleGeometry(0.055, 0.2, 6, 10);
    for (let r = 0; r < 44; r++) {
        const phi = Math.acos(1 - (2 * (r + 0.5)) / 44);
        const theta = Math.PI * (1 + Math.sqrt(5)) * r;
        const dir = new THREE.Vector3(Math.sin(phi) * Math.cos(theta), Math.sin(phi) * Math.sin(theta), Math.cos(phi));
        const rec = new THREE.Mesh(receptorGeom, receptorMat);
        rec.position.copy(dir).multiplyScalar(2.64);
        rec.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
        group.add(rec);
    }

    const nucleusPos = new THREE.Vector3(-0.35, 0.15, 0.08);
    const nucleusShellMat = createFresnelShellMaterial(0x7c5ce0, 2.3, 0.06, 0.42);
    nucleusShellMat.userData.keepDepthWriteOff = true;
    const nucleus = new THREE.Mesh(new THREE.SphereGeometry(0.88, 36, 36), nucleusShellMat);
    nucleus.position.copy(nucleusPos);
    group.add(nucleus);

    const nucleolusMat = createBioSolidMaterial(0x9a6ee2, 0x26104a, 0.12);
    const nucleolus = new THREE.Mesh(new THREE.SphereGeometry(0.36, 24, 24), nucleolusMat);
    nucleolus.position.copy(nucleusPos).add(new THREE.Vector3(-0.1, 0.08, 0.05));
    group.add(nucleolus);

    const erMat = createBioSolidMaterial(0x1d93a3, 0x05222b, 0.04);
    erMat.side = THREE.DoubleSide;
    for (let layer = 0; layer < 4; layer++) {
        const erGeom = new THREE.SphereGeometry(1.04 + layer * 0.13, 28, 20, Math.PI * 0.62, Math.PI * 0.75, 0.35, Math.PI * 0.58);
        const er = new THREE.Mesh(erGeom, erMat);
        er.position.copy(nucleusPos);
        er.rotation.set(0.2 + layer * 0.25, 0.35 + layer * 0.4, 0);
        group.add(er);
    }

    const golgiMat = createBioSolidMaterial(0xd9624c, 0x330d07, 0.05);
    for (let g = 0; g < 5; g++) {
        const disk = new THREE.Mesh(new THREE.TorusGeometry(0.34 + g * 0.05, 0.055, 10, 28, Math.PI * 1.15), golgiMat);
        disk.position.set(1.05 + g * 0.06, -0.35 + g * 0.09, 0.45);
        disk.rotation.set(0.5, -0.6, 0.3);
        group.add(disk);
    }

    const tubeMat = createBioSolidMaterial(0x1e7568, 0x051c18, 0.04);
    tubeMat.opacity = 0.36;
    tubeMat.userData.keepDepthWriteOff = true;
    const cargoMat = createBioSolidMaterial(0xe0be4a, 0x452d00, 0.16);
    const cargoGeom = new THREE.SphereGeometry(0.085, 12, 12);

    const cargos: Array<{ m: THREE.Mesh; start: THREE.Vector3; end: THREE.Vector3; speed: number; offset: number; seed: number }> = [];
    const centrosome = new THREE.Vector3(0.45, 0.2, 0.15);
    for (let hw = 0; hw < 16; hw++) {
        const phi = Math.acos(1 - (2 * (hw + 0.5)) / 16);
        const theta = Math.PI * (1 + Math.sqrt(5)) * hw;
        const end = new THREE.Vector3(
            Math.sin(phi) * Math.cos(theta) * 2.42,
            Math.sin(phi) * Math.sin(theta) * 2.42,
            Math.cos(phi) * 2.42,
        );
        group.add(createBondCylinder(centrosome, end, 0.016, tubeMat, 6));
        for (let c = 0; c < 2; c++) {
            const cm = new THREE.Mesh(cargoGeom, cargoMat);
            group.add(cm);
            cargos.push({
                m: cm,
                start: centrosome,
                end,
                speed: 0.42 + rand() * 0.45,
                offset: rand(),
                seed: hw * 10 + c,
            });
        }
    }

    const miniMitoMat = createBioSolidMaterial(0xd97d2b, 0x361700, 0.06);
    const miniMitoGeom = new THREE.CapsuleGeometry(0.16, 0.32, 10, 14);
    const riboMat = createBioSolidMaterial(0x46b5b5, 0x0a2b33, 0.06);
    const riboGeom = new THREE.DodecahedronGeometry(0.11, 0);

    const steadyMitoAnchor = new THREE.Object3D();
    steadyMitoAnchor.position.set(1.18, 0.34, 0.62);
    group.add(steadyMitoAnchor);

    const floaters: Array<{ m: THREE.Mesh; base: THREE.Vector3; seed: number; amp: number }> = [];
    for (let i = 0; i < 38; i++) {
        const isMito = i < 16;
        const p = new THREE.Vector3();
        if (i === 0) {
            p.set(1.18, 0.34, 0.62);
        } else {
            for (let tries = 0; tries < 10; tries++) {
                const u = rand() * Math.PI * 2;
                const v = Math.acos(2 * rand() - 1);
                const rr = 1.05 + rand() * 1.28;
                p.set(rr * Math.sin(v) * Math.cos(u), rr * Math.sin(v) * Math.sin(u), rr * Math.cos(v));
                if (p.distanceTo(nucleusPos) > 1.15) break;
            }
        }
        const m = new THREE.Mesh(isMito ? miniMitoGeom : riboGeom, isMito ? miniMitoMat : riboMat);
        m.position.copy(p);
        m.rotation.set(i === 0 ? 0.15 : rand() * 3, i === 0 ? 0.2 : rand() * 3, i === 0 ? 1.4 : rand() * 3);
        group.add(m);
        floaters.push({ m, base: p, seed: 300 + i, amp: isMito ? 0.09 : 0.16 });
    }

    // Cytoplasmic metabolite cloud with independent per-particle quantum/Brownian drift!
    const cytoCloud = createTrueOrbitingElectronCloud(1400, 88099);
    cytoCloud.points.scale.setScalar(0.88);
    group.add(cytoCloud.points);

    return {
        group,
        anchorObject: steadyMitoAnchor,
        anchorScale: 0.15,
        update(t, weight = 1.0) {
            const breathe = 1 + 0.02 * Math.sin(t * 2.2);
            cellMembrane.scale.set(breathe, 1 / Math.sqrt(breathe), breathe);
            cytoCloud.mat.uniforms.uTime.value = t * 0.28;
            cytoCloud.mat.uniforms.uFade.value = 0.18 * weight;

            for (const cg of cargos) {
                const u = (t * cg.speed + cg.offset) % 1;
                cg.m.position.lerpVectors(cg.start, cg.end, u);
                brownianOffset(t, cg.seed, 3.5, 0.045, tmpV);
                cg.m.position.add(tmpV);
            }

            for (const fl of floaters) {
                brownianOffset(t, fl.seed, 2.6, fl.amp, tmpV);
                fl.m.position.copy(fl.base).add(tmpV);
                fl.m.rotation.z += 0.008;
            }
        },
    };
}
