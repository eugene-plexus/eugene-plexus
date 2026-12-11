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

/**
 * Infinite horizon quantum field shader (Fermion bottom field or Boson top field).
 * Extends 56x56 units with smooth exponential horizon fade (zero visible edges!) and
 * displaces localized Gaussian wave-packets + post-cancellation concentric ring ripples
 * matched 1:1 to particle excitation coordinates `uEvents[16]`.
 */
function createInfiniteQuantumFieldMesh(
    yPos: number,
    pullSign: number,
    baseColorHex: number,
    gridColorHex: number,
    eventsUniform: { value: THREE.Vector4[] },
    ringsUniform: { value: THREE.Vector4[] },
): { mesh: THREE.Mesh; mat: THREE.ShaderMaterial } {
    const geom = new THREE.PlaneGeometry(58, 58, 220, 220);
    geom.rotateX(-Math.PI / 2);

    const mat = new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.NormalBlending,
        uniforms: {
            uTime: { value: 0 },
            uFade: { value: 1.0 },
            uPullSign: { value: pullSign },
            uBaseColor: { value: new THREE.Color(baseColorHex) },
            uGridColor: { value: new THREE.Color(gridColorHex) },
            // xy = (x, z), z = gaussian pinch amplitude, w = gaussian width
            uEvents: eventsUniform,
            // xy = (x, z), z = expanding ring radius, w = ring amplitude (post-cancellation ripple)
            uRings: ringsUniform,
        },
        vertexShader: /* glsl */ `
            uniform float uTime;
            uniform float uPullSign;
            uniform vec4 uEvents[16];
            uniform vec4 uRings[16];

            varying vec2 vXZ;
            varying float vExcitation;

            void main() {
                vec3 p = position;
                vXZ = p.xz;

                // Subtle zero-point background vacuum hum
                float disp = 0.055 * sin(p.x * 0.9 + uTime * 1.4) * cos(p.z * 0.9 - uTime * 1.2);
                float excite = 0.0;

                // Localized Gaussian wave-packet pinches where particles are launching,
                // plus concentric ring ripples radiating after mid-space cancellation!
                for (int i = 0; i < 16; i++) {
                    vec2 d = p.xz - uEvents[i].xy;
                    float r2 = dot(d, d);
                    float pinch = uEvents[i].z * exp(-r2 * uEvents[i].w);
                    disp += uPullSign * pinch;
                    excite += abs(pinch) * 1.35;

                    float ringAmp = uRings[i].w;
                    if (ringAmp > 0.001) {
                        float dist = sqrt(r2);
                        float dr = dist - uRings[i].z;
                        float ringWave = ringAmp * cos(dr * 6.5) * exp(-dr * dr * 2.4);
                        disp += ringWave;
                        excite += abs(ringWave) * 1.8;
                    }
                }

                p.y += disp;
                vExcitation = clamp(excite, 0.0, 1.5);
                gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
            }
        `,
        fragmentShader: /* glsl */ `
            uniform vec3 uBaseColor;
            uniform vec3 uGridColor;
            uniform float uFade;

            varying vec2 vXZ;
            varying float vExcitation;

            void main() {
                // Smooth exponential fade to infinity so zero square boundary is ever visible
                float r2 = dot(vXZ, vXZ);
                float horizonFade = exp(-r2 * 0.0042);
                if (horizonFade < 0.004) discard;

                // Crisp anti-aliased infinite coordinate grid lines
                vec2 grid = abs(fract(vXZ * 0.85 - 0.5) - 0.5) / fwidth(vXZ * 0.85);
                float line = 1.0 - min(min(grid.x, grid.y), 1.0);

                vec3 col = mix(uBaseColor, uGridColor, clamp(line * 0.65 + vExcitation * 0.55, 0.0, 1.0));
                col += uGridColor * (vExcitation * 0.45);

                float alpha = (0.14 + line * 0.18 + vExcitation * 0.28) * horizonFade * uFade;
                gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.88));
            }
        `,
    });
    mat.userData.keepDepthWriteOff = true;

    const mesh = new THREE.Mesh(geom, mat);
    mesh.position.y = yPos;
    return { mesh, mat };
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
export function buildEarlyDiorama(rungId: number): StageDiorama {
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
        // 1: Quantum Fields — TWO Infinite Horizon Translucent Fields:
        //    Bottom = Fermion (Matter) Field; Top = Boson (Force) Field (above camera eye-level!).
        //    Localized Gaussian ripples swell on both fields as counter-traveling excitations launch
        //    toward each other and CANCEL OUT on collision in mid-space!
        const EVENT_COUNT = 16;
        const eventsArr = Array.from({ length: EVENT_COUNT }, () => new THREE.Vector4(0, 0, 0, 2.2));
        const ringsArr = Array.from({ length: EVENT_COUNT }, () => new THREE.Vector4(0, 0, 0, 0));
        const eventsUniform = { value: eventsArr };
        const ringsUniform = { value: ringsArr };

        const Y_FIELD = 1.78;
        const fermionField = createInfiniteQuantumFieldMesh(-Y_FIELD, +1.0, 0x1668b8, 0x5ee6ff, eventsUniform, ringsUniform);
        const bosonField = createInfiniteQuantumFieldMesh(+Y_FIELD, -1.0, 0x6a3de8, 0xffcf66, eventsUniform, ringsUniform);
        group.add(fermionField.mesh, bosonField.mesh);

        const rand = mulberry32(10101);
        const fermionOrbMat = createBioSolidMaterial(0x62e8ff, 0x1898d8, 0.95);
        const bosonOrbMat = createBioSolidMaterial(0xffcf66, 0xb862ff, 0.95);
        const flashRingMat = createFresnelShellMaterial(0x9ee8ff, 2.0, 0.02, 0.72);
        flashRingMat.userData.keepDepthWriteOff = true;

        const orbGeom = new THREE.SphereGeometry(0.11, 18, 18);
        // 3D spherical wave-interference cancellation shell (never looks like a flat edge-on bar at pitch = 0!)
        const cancelRingGeom = new THREE.SphereGeometry(0.24, 20, 20);

        const pairs: Array<{
            x: number;
            z: number;
            speed: number;
            phase: number;
            botOrb: THREE.Mesh;
            topOrb: THREE.Mesh;
            cancelFlash: THREE.Mesh;
        }> = [];

        for (let i = 0; i < EVENT_COUNT; i++) {
            const ang = (i / EVENT_COUNT) * Math.PI * 2 + (rand() - 0.5) * 0.35;
            // Pin two hero cancellation pairs right in center-foreground so wave-particle cancellations read immediately
            const rad = i === 0 ? 0.35 : i === 8 ? 0.95 : 0.75 + (i % 5) * 1.12 + rand() * 0.5;
            const x = i === 0 ? 0.05 : Math.cos(ang) * rad;
            const z = i === 0 ? 0.42 : Math.sin(ang) * rad * 0.85;

            const botOrb = new THREE.Mesh(orbGeom, fermionOrbMat);
            const topOrb = new THREE.Mesh(orbGeom, bosonOrbMat);
            const cancelFlash = new THREE.Mesh(cancelRingGeom, flashRingMat);
            group.add(botOrb, topOrb, cancelFlash);

            pairs.push({
                x,
                z,
                speed: 0.32 + (i % 4) * 0.07,
                phase: i / EVENT_COUNT,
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

                for (let i = 0; i < EVENT_COUNT; i++) {
                    const pr = pairs[i];
                    const u = (t * pr.speed + pr.phase) % 1;

                    if (u < 0.52) {
                        // Phase A (0 .. 0.52): Smooth localized Gaussian wave swell on BOTH fields -> counter-particles travel toward y=0!
                        const travel = u / 0.52; // 0 at field surface -> 1 at collision midpoint!
                        const pinchAmp = 0.56 * Math.sin(Math.min(1, travel * 1.45) * Math.PI);
                        eventsArr[i].set(pr.x, pr.z, pinchAmp, 0.95);
                        ringsArr[i].set(pr.x, pr.z, 0, 0);

                        const startY = Y_FIELD - pinchAmp * 0.85;
                        const curY = startY * (1.0 - Math.pow(travel, 1.15));

                        // Swell out of field wave, peak mid-flight, cancel sharply on collision at travel -> 1!
                        const orbScale = Math.sin(travel * Math.PI) * 1.28;
                        pr.botOrb.visible = true;
                        pr.topOrb.visible = true;
                        pr.botOrb.position.set(pr.x, -curY, pr.z);
                        pr.topOrb.position.set(pr.x, +curY, pr.z);
                        pr.botOrb.scale.setScalar(Math.max(0.01, orbScale));
                        pr.topOrb.scale.setScalar(Math.max(0.01, orbScale));
                        pr.cancelFlash.visible = false;
                    } else {
                        // Phase B (0.52 .. 1.0): Particles mutually CANCELLED OUT! Expanding 3D destructive-interference shell + field ripple rings!
                        const after = (u - 0.52) / 0.48; // 0 .. 1
                        eventsArr[i].set(pr.x, pr.z, 0, 0.95);
                        ringsArr[i].set(pr.x, pr.z, after * 3.4, (1.0 - after) * 0.24);

                        pr.botOrb.visible = false;
                        pr.topOrb.visible = false;

                        if (after < 0.38) {
                            const fProg = after / 0.38;
                            pr.cancelFlash.visible = true;
                            pr.cancelFlash.position.set(pr.x, 0, pr.z);
                            const s = (0.35 + fProg * 1.55) * (1.0 - fProg * 0.35);
                            pr.cancelFlash.scale.set(s * 1.25, s * 0.85, s * 1.25);
                        } else {
                            pr.cancelFlash.visible = false;
                        }
                    }
                }
            },
        };
    }

    if (rungId === 2) {
        // 2: Quarks & Electrons — Free Fermions (solid Red/Green/Blue Quarks + cyan-white Electrons, ZERO orbital rings!)
        //    and linear darting Golden Boson Force-Carrier Wave-Packets!
        //    Handles incoming 1 -> 2 transition keeping the infinite fields 100% steady (no Brownian shaking on fields!).
        const dummyEvents = { value: Array.from({ length: 16 }, () => new THREE.Vector4(0, 0, 0, 2.0)) };
        const dummyRings = { value: Array.from({ length: 16 }, () => new THREE.Vector4(0, 0, 0, 0)) };
        const steadyFermionField = createInfiniteQuantumFieldMesh(-1.78, +1.0, 0x1668b8, 0x5ee6ff, dummyEvents, dummyRings);
        const steadyBosonField = createInfiniteQuantumFieldMesh(+1.78, -1.0, 0x6a3de8, 0xffcf66, dummyEvents, dummyRings);
        group.add(steadyFermionField.mesh, steadyBosonField.mesh);

        const rand = mulberry32(20202);
        const qColors = [
            { core: 0xff477e, rim: 0xff9ebb },
            { core: 0x1ed994, rim: 0x9effd6 },
            { core: 0x2ea8ff, rim: 0x9ee0ff },
        ];
        const qMats = qColors.map((c) => createPlasmaOrbMaterial(c.core, c.rim));
        const qGeom = new THREE.SphereGeometry(0.28, 28, 28);

        // 18 free Quarks (6 red, 6 green, 6 blue) drifting & jittering independently (not bound yet!)
        const quarks: Array<{ m: THREE.Mesh; spawnY: number; home: THREE.Vector3; seed: number }> = [];
        for (let i = 0; i < 18; i++) {
            const m = new THREE.Mesh(qGeom, qMats[i % 3]);
            const home = new THREE.Vector3(
                (rand() - 0.5) * 5.2,
                (rand() - 0.5) * 2.3,
                (rand() - 0.5) * 3.4,
            );
            m.position.copy(home);
            group.add(m);
            quarks.push({ m, spawnY: -1.75, home, seed: i + 1 });
        }

        // 12 free Electrons (smaller cyan-white fermions jittering rapidly, NO Bohr rings!)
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

        // 16 Boson Force-Carrier Wave-Packets (golden/amber glowing pulses darting linearly between fermions — NOT orbiting!)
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

                const emerge = smooth01(0.04, 0.78, assemblyMix);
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
                    q.m.scale.setScalar(Math.max(0.01, emerge));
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
        // 3: Protons & Neutrons — MANY (12) Separated, Unbound Composite Fermions (6 Protons + 6 Neutrons)!
        //    Inside EVERY one of the 12 translucent shells, 3 Quarks & golden Gluon Bosons buzz with fast Brownian motion!
        const rand = mulberry32(30303);
        const qColors = [
            { core: 0xff477e, rim: 0xff9ebb },
            { core: 0x1ed994, rim: 0x9effd6 },
            { core: 0x2ea8ff, rim: 0x9ee0ff },
        ];
        const qMats = qColors.map((c) => createPlasmaOrbMaterial(c.core, c.rim));
        const qGeom = new THREE.SphereGeometry(0.135, 20, 20);
        const gluonMat = createBioSolidMaterial(0xffe694, 0xff9d2e, 0.9);
        const juncGeom = new THREE.SphereGeometry(0.065, 12, 12);

        const protonShellMat = createFresnelShellMaterial(0xff647c, 2.0, 0.08, 0.72);
        protonShellMat.userData.keepDepthWriteOff = true;
        const neutronShellMat = createFresnelShellMaterial(0x4cc3ff, 2.0, 0.08, 0.72);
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
                const m = new THREE.Mesh(qGeom, qMats[qi]);
                const boundLocal = triadLocals[qi].clone();
                // Unbound spread offset at assemblyMix = 0 (matching Stage 2's scattered free quarks!)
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
                qMats.forEach((qm, idx) => {
                    qm.uniforms.uTime.value = t * 1.8 + idx;
                    qm.uniforms.uFade.value = qAppear;
                });

                // Across 0 -> 1: scattered free quarks snap into 12 separate triads as translucent shells lock around them!
                const confine = smooth01(0.05, 0.85, assemblyMix);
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

        const qColors = [
            { core: 0xff477e, rim: 0xff9ebb },
            { core: 0x1ed994, rim: 0x9effd6 },
            { core: 0x2ea8ff, rim: 0x9ee0ff },
        ];
        const qMats = qColors.map((c) => createPlasmaOrbMaterial(c.core, c.rim));
        const qGeom = new THREE.SphereGeometry(0.135, 16, 16);
        const gluonMat = createBioSolidMaterial(0xffe694, 0xff9d2e, 0.9);

        const transProtonShellMat = createFresnelShellMaterial(0xff647c, 2.0, 0.08, 0.72);
        transProtonShellMat.userData.keepDepthWriteOff = true;
        const transNeutronShellMat = createFresnelShellMaterial(0x4cc3ff, 2.0, 0.08, 0.72);
        transNeutronShellMat.userData.keepDepthWriteOff = true;

        const opaqueProtonMat = createBioSolidMaterial(0xff5268, 0x881122, 0.45);
        const opaqueNeutronMat = createBioSolidMaterial(0x3b8eff, 0x103377, 0.42);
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

            // Translucent composite-fermion interior (quarks + gluon tubes + Fresnel bag)
            const interiorGrp = new THREE.Group();
            interiorGrp.add(new THREE.Mesh(hadronGeom, isProton ? transProtonShellMat : transNeutronShellMat));

            const qList: Array<{ m: THREE.Mesh; base: THREE.Vector3; tube: THREE.Mesh; seed: number }> = [];
            for (let qi = 0; qi < 3; qi++) {
                const m = new THREE.Mesh(qGeom, qMats[qi]);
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
        // 6: Proteins & RNA/DNA — Multi-Molecule Assembly!
        //    Across assemblyMix (0 -> 1), 36 full Multi-Atom Molecules (each showing distinct bonded C/N/O/P
        //    spheres & shared electron cloud halos!) swarm from separated space and polymerize into the
        //    Double-Helix rails, base-pair staircase, and co-folded Protein chain—solidifying at completion!
        const helixGroup = new THREE.Group();
        helixGroup.rotation.z = 0.24;
        group.add(helixGroup);

        const turns = 2.0;
        const height = 5.0;
        const radius = 1.08;
        const rand = mulberry32(60606);

        const pts1: THREE.Vector3[] = [];
        const pts2: THREE.Vector3[] = [];
        for (let i = 0; i <= 76; i++) {
            const u = i / 76;
            const y = (u - 0.5) * height;
            const a = u * Math.PI * 2 * turns;
            pts1.push(new THREE.Vector3(Math.cos(a) * radius, y, Math.sin(a) * radius));
            pts2.push(new THREE.Vector3(Math.cos(a + Math.PI) * radius, y, Math.sin(a + Math.PI) * radius));
        }

        const bbMat1 = createBioSolidMaterial(0x28e09e, 0x0a5538, 0.35);
        const bbMat2 = createBioSolidMaterial(0x1cb5d8, 0x084455, 0.35);
        const rail1 = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts1), 96, 0.105, 14, false), bbMat1);
        const rail2 = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts2), 96, 0.105, 14, false), bbMat2);
        helixGroup.add(rail1, rail2);

        const baseMats = [
            createBioSolidMaterial(0xffbe3b, 0x664400, 0.35),
            createBioSolidMaterial(0xff5d73, 0x661122, 0.35),
            createBioSolidMaterial(0x48cae4, 0x114455, 0.35),
            createBioSolidMaterial(0x9d75ff, 0x331a66, 0.35),
        ];

        const protPts: THREE.Vector3[] = [];
        for (let i = 0; i <= 64; i++) {
            const t = (i / 64) * Math.PI * 2;
            const pr = 1.9 + 0.28 * Math.sin(t * 3);
            protPts.push(new THREE.Vector3(Math.cos(t * 1.5) * pr, Math.sin(t * 2) * 1.7, Math.sin(t * 1.5) * pr));
        }
        const protMat = createBioSolidMaterial(0xff9f43, 0x552800, 0.32);
        const protCurve = new THREE.CatmullRomCurve3(protPts, true);
        const protTube = new THREE.Mesh(new THREE.TubeGeometry(protCurve, 110, 0.085, 12, true), protMat);
        helixGroup.add(protTube);

        // Build 32 full miniature Multi-Atom Ball-and-Stick Molecules (nucleotides + amino acids)
        // that physically assemble into the DNA rungs and protein fold across 0 -> 1!
        const miniC = createBioSolidMaterial(0x2d3b4e, 0x0d1826, 0.25);
        const miniO = createBioSolidMaterial(0xff4d5e, 0x66111a, 0.35);
        const miniN = createBioSolidMaterial(0x3a86ff, 0x102e66, 0.35);
        const miniBond = createBioSolidMaterial(0x9fb4cc, 0x223344, 0.2);
        const sharedCloudMat = createFresnelShellMaterial(0x46f0b0, 2.0, 0.04, 0.45);
        sharedCloudMat.userData.keepDepthWriteOff = true;

        const makeMiniMolecule = (accentMat: THREE.Material) => {
            const mg = new THREE.Group();
            const ringPts: THREE.Vector3[] = [];
            const sg = new THREE.SphereGeometry(0.085, 12, 12);
            for (let k = 0; k < 5; k++) {
                const ka = (k / 5) * Math.PI * 2;
                const kp = new THREE.Vector3(Math.cos(ka) * 0.17, Math.sin(ka) * 0.17, (k % 2) * 0.04);
                ringPts.push(kp);
                const at = new THREE.Mesh(sg, k === 0 ? accentMat : k === 2 ? miniN : k === 4 ? miniO : miniC);
                at.position.copy(kp);
                mg.add(at);
            }
            for (let k = 0; k < 5; k++) {
                mg.add(createBondCylinder(ringPts[k], ringPts[(k + 1) % 5], 0.024, miniBond, 6));
            }
            const cloud = new THREE.Mesh(new THREE.SphereGeometry(0.32, 14, 14), sharedCloudMat);
            cloud.scale.set(1.25, 0.85, 1.0);
            mg.add(cloud);
            return mg;
        };

        const molUnits: Array<{
            grp: THREE.Group;
            sepPos: THREE.Vector3;
            dockPos: THREE.Vector3;
            isHero: boolean;
            seed: number;
        }> = [];

        const solidRungs: Array<{ obj: THREE.Object3D; base: THREE.Vector3; seed: number }> = [];
        const beadGeom = new THREE.SphereGeometry(0.155, 14, 14);
        let dnaAnchor: THREE.Object3D = helixGroup;

        const rungSteps = 14;
        for (let r = 0; r < rungSteps; r++) {
            const u = (r + 0.5) / rungSteps;
            const y = (u - 0.5) * height;
            const a = u * Math.PI * 2 * turns;
            const p1 = new THREE.Vector3(Math.cos(a) * radius, y, Math.sin(a) * radius);
            const p2 = new THREE.Vector3(Math.cos(a + Math.PI) * radius, y, Math.sin(a + Math.PI) * radius);
            const mid = new THREE.Vector3(0, y, 0);

            const pairType = r % 2 === 0 ? [0, 1] : [2, 3];
            const r1 = createBondCylinder(p1, mid.clone().lerp(p1, 0.06), 0.072, baseMats[pairType[0]], 10);
            const r2 = createBondCylinder(p2, mid.clone().lerp(p2, 0.06), 0.072, baseMats[pairType[1]], 10);
            const b1 = new THREE.Mesh(beadGeom, bbMat1);
            b1.position.copy(p1);
            const b2 = new THREE.Mesh(beadGeom, bbMat2);
            b2.position.copy(p2);
            helixGroup.add(r1, r2, b1, b2);
            if (r === 7) dnaAnchor = r1;

            solidRungs.push(
                { obj: r1, base: r1.position.clone(), seed: r * 4 + 1 },
                { obj: r2, base: r2.position.clone(), seed: r * 4 + 2 },
                { obj: b1, base: p1.clone(), seed: r * 4 + 3 },
                { obj: b2, base: p2.clone(), seed: r * 4 + 4 },
            );

            // Two complementary nucleotide molecules per DNA rung!
            for (const [sideIdx, dockP] of [[0, p1.clone().lerp(mid, 0.42)], [1, p2.clone().lerp(mid, 0.42)]] as const) {
                const isHero = r === 7 && sideIdx === 0;
                const mUnit = makeMiniMolecule(baseMats[pairType[sideIdx]]);
                const sepPos = isHero
                    ? new THREE.Vector3(0, 0, 0)
                    : new THREE.Vector3((rand() - 0.5) * 6.8, (rand() - 0.5) * 3.6, (rand() - 0.5) * 4.2);
                mUnit.position.copy(dockP);
                helixGroup.add(mUnit);
                molUnits.push({ grp: mUnit, sepPos, dockPos: dockP, isHero, seed: 200 + molUnits.length });
            }
        }

        // 10 Amino-acid molecules docking along the folded protein curve!
        for (let k = 0; k < 10; k++) {
            const dockP = protCurve.getPointAt(k / 10);
            const mUnit = makeMiniMolecule(protMat);
            const sepPos = new THREE.Vector3((rand() - 0.5) * 6.4, (rand() - 0.5) * 4.4, (rand() - 0.5) * 4.4);
            mUnit.position.copy(dockP);
            helixGroup.add(mUnit);
            molUnits.push({ grp: mUnit, sepPos, dockPos: dockP, isHero: false, seed: 400 + k });
        }

        return {
            group,
            anchorObject: dnaAnchor,
            anchorScale: 0.14,
            handlesIncomingTransition: true,
            update(t, weight = 1.0, assemblyMix = 1.0) {
                const dock = smooth01(0.06, 0.84, assemblyMix);
                const sibFade = smooth01(0.03, 0.28, assemblyMix);
                const solidify = smooth01(0.76, 0.99, assemblyMix) * weight;
                const molKeep = smooth01(0.0, 0.26, assemblyMix) * (1.0 - smooth01(0.8, 0.99, assemblyMix)) * weight;

                // Ambient rotation must never multiply elapsed `t` by `dock` (which caused 360° wheel-step spin!)
                helixGroup.rotation.y = t * 0.35;
                brownianOffset(t, 601, 2.6, 0.08 * dock, tmpV);
                helixGroup.position.copy(tmpV);

                // Solid polymerized tubes/rungs appear ONLY as docking completes!
                for (const m of [bbMat1, bbMat2, protMat, ...baseMats]) {
                    m.opacity = solidify;
                    m.depthWrite = solidify > 0.55;
                }
                rail1.visible = solidify > 0.01;
                rail2.visible = solidify > 0.01;
                protTube.visible = solidify > 0.01;

                for (const sr of solidRungs) {
                    sr.obj.visible = solidify > 0.01;
                    if (sr.obj.visible) {
                        brownianOffset(t, sr.seed, 3.2, 0.045, tmpV);
                        sr.obj.position.copy(sr.base).add(tmpV);
                    }
                }

                // 38 full multi-atom molecules swarm and dock into the double helix & protein fold!
                for (const m of [miniC, miniO, miniN, miniBond]) {
                    m.opacity = molKeep;
                    m.depthWrite = molKeep > 0.55;
                }
                sharedCloudMat.uniforms.uFade.value = molKeep;

                for (const mu of molUnits) {
                    const show = molKeep > 0.01 && (mu.isHero || sibFade > 0.02);
                    mu.grp.visible = show;
                    if (show) {
                        mu.grp.position.lerpVectors(mu.sepPos, mu.dockPos, dock);
                        brownianOffset(t, mu.seed, 3.3, 0.095, tmpV);
                        mu.grp.position.add(tmpV);
                        mu.grp.rotation.set(tmpV.y * 4, t * 1.4 + mu.seed, tmpV.x * 4);
                        const s = mu.isHero ? 3.8 - dock * 2.8 : sibFade;
                        mu.grp.scale.setScalar(Math.max(0.01, s));
                    }
                }
            },
        };
    }

    if (rungId === 7) {
        // 7: Organelles — Cutaway Organelle crowded with Multi-Sphere Molecular Clusters in FAST Brownian motion!
        const mitoGroup = new THREE.Group();
        mitoGroup.rotation.z = 0.16;

        const shellMat = createFresnelShellMaterial(0x3ce6a4, 2.1, 0.05, 0.58);
        shellMat.userData.keepDepthWriteOff = true;
        const shellGeom = new THREE.SphereGeometry(1.55, 42, 32);
        shellGeom.scale(1.75, 1.05, 1.05);
        mitoGroup.add(new THREE.Mesh(shellGeom, shellMat));

        const backCupMat = createBioSolidMaterial(0x16785c, 0x05281e, 0.25);
        backCupMat.side = THREE.DoubleSide;
        const backCupGeom = new THREE.SphereGeometry(1.52, 36, 28, Math.PI * 0.96, Math.PI * 1.08);
        backCupGeom.scale(1.75, 1.05, 1.05);
        mitoGroup.add(new THREE.Mesh(backCupGeom, backCupMat));

        const rand = mulberry32(77077);
        const clusterPalettes = [
            createBioSolidMaterial(0x3ce6a4, 0x0c4a32, 0.32),
            createBioSolidMaterial(0xff9f43, 0x5c2c00, 0.35),
            createBioSolidMaterial(0x4ea8de, 0x10385c, 0.35),
            createBioSolidMaterial(0xb388ff, 0x381866, 0.35),
            createBioSolidMaterial(0xff6b8b, 0x5c1428, 0.35),
        ];
        const subSphereGeom = new THREE.SphereGeometry(0.15, 16, 16);
        const smallAtomGeom = new THREE.SphereGeometry(0.08, 12, 12);
        const atpMat = createBioSolidMaterial(0xffd166, 0xcc7700, 0.75);

        const clusters: Array<{ grp: THREE.Group; base: THREE.Vector3; seed: number; amp: number; rotSpeed: number }> = [];
        const steadyClusterAnchor = new THREE.Object3D();

        for (let c = 0; c < 16; c++) {
            const cGrp = new THREE.Group();
            const matA = clusterPalettes[c % clusterPalettes.length];
            const matB = clusterPalettes[(c + 2) % clusterPalettes.length];
            const subCount = 6 + (c % 4);
            for (let s = 0; s < subCount; s++) {
                const a = (s / subCount) * Math.PI * 2;
                const m = new THREE.Mesh(subSphereGeom, s % 2 === 0 ? matA : matB);
                m.position.set(
                    Math.cos(a) * 0.17 + (rand() - 0.5) * 0.08,
                    ((s % 3) - 1) * 0.14,
                    Math.sin(a) * 0.17 + (rand() - 0.5) * 0.08,
                );
                m.scale.setScalar(0.8 + rand() * 0.45);
                cGrp.add(m);
            }
            const x = ((c / 15) - 0.5) * 4.1 + (rand() - 0.5) * 0.3;
            const maxR = Math.sqrt(Math.max(0.12, 1 - (x / 2.55) ** 2)) * 1.15;
            const ang = rand() * Math.PI * 2;
            const rr = Math.sqrt(rand()) * maxR;
            const base = new THREE.Vector3(x, Math.cos(ang) * rr, Math.sin(ang) * rr);
            cGrp.position.copy(base);
            mitoGroup.add(cGrp);
            if (c === 8) {
                steadyClusterAnchor.position.copy(base);
                mitoGroup.add(steadyClusterAnchor);
            }
            clusters.push({ grp: cGrp, base, seed: c + 1, amp: 0.13, rotSpeed: 1.8 + rand() * 2.0 });
        }

        for (let m = 0; m < 34; m++) {
            const triad = new THREE.Group();
            const cMat = m % 2 === 0 ? atpMat : clusterPalettes[m % clusterPalettes.length];
            for (let k = 0; k < 3; k++) {
                const atom = new THREE.Mesh(smallAtomGeom, k === 0 ? atpMat : cMat);
                const ka = (k / 3) * Math.PI * 2;
                atom.position.set(Math.cos(ka) * 0.075, Math.sin(ka) * 0.075, 0);
                triad.add(atom);
            }
            const x = (rand() - 0.5) * 4.3;
            const maxR = Math.sqrt(Math.max(0.1, 1 - (x / 2.6) ** 2)) * 1.25;
            const ang = rand() * Math.PI * 2;
            const rr = Math.sqrt(rand()) * maxR;
            const base = new THREE.Vector3(x, Math.cos(ang) * rr, Math.sin(ang) * rr);
            triad.position.copy(base);
            mitoGroup.add(triad);
            clusters.push({ grp: triad, base, seed: 100 + m, amp: 0.24, rotSpeed: 3.5 + rand() * 3.0 });
        }

        group.add(mitoGroup);
        return {
            group,
            anchorObject: steadyClusterAnchor,
            anchorScale: 0.14,
            update(t) {
                for (const cl of clusters) {
                    brownianOffset(t, cl.seed, 3.3, cl.amp, tmpV);
                    cl.grp.position.copy(cl.base).add(tmpV);
                    cl.grp.rotation.x = tmpV.y * cl.rotSpeed * 3.0;
                    cl.grp.rotation.y = tmpV.x * cl.rotSpeed * 3.0;
                }
            },
        };
    }

    // 8: The Living Cell — Densely Packed, Busy iJEP-style Living Metropolis!
    const rand = mulberry32(88088);
    const cellMembraneMat = createFresnelShellMaterial(0x38e8a8, 2.0, 0.07, 0.72);
    cellMembraneMat.userData.keepDepthWriteOff = true;
    const cellMembrane = new THREE.Mesh(new THREE.SphereGeometry(2.65, 56, 56), cellMembraneMat);
    group.add(cellMembrane);

    const innerMembraneMat = createFresnelShellMaterial(0x18a8b8, 2.8, 0.02, 0.36);
    innerMembraneMat.userData.keepDepthWriteOff = true;
    group.add(new THREE.Mesh(new THREE.SphereGeometry(2.53, 42, 42), innerMembraneMat));

    const receptorMat = createBioSolidMaterial(0x52f2c2, 0x11664c, 0.32);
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
    const nucleusShellMat = createFresnelShellMaterial(0x9b7bff, 1.8, 0.28, 0.75);
    nucleusShellMat.userData.keepDepthWriteOff = true;
    const nucleus = new THREE.Mesh(new THREE.SphereGeometry(0.88, 36, 36), nucleusShellMat);
    nucleus.position.copy(nucleusPos);
    group.add(nucleus);

    const nucleolusMat = createBioSolidMaterial(0xc89eff, 0x5c28aa, 0.65);
    const nucleolus = new THREE.Mesh(new THREE.SphereGeometry(0.36, 24, 24), nucleolusMat);
    nucleolus.position.copy(nucleusPos).add(new THREE.Vector3(-0.1, 0.08, 0.05));
    group.add(nucleolus);

    const erMat = createBioSolidMaterial(0x24bfd1, 0x0b4455, 0.32);
    erMat.side = THREE.DoubleSide;
    for (let layer = 0; layer < 4; layer++) {
        const erGeom = new THREE.SphereGeometry(1.04 + layer * 0.13, 28, 20, Math.PI * 0.62, Math.PI * 0.75, 0.35, Math.PI * 0.58);
        const er = new THREE.Mesh(erGeom, erMat);
        er.position.copy(nucleusPos);
        er.rotation.set(0.2 + layer * 0.25, 0.35 + layer * 0.4, 0);
        group.add(er);
    }

    const golgiMat = createBioSolidMaterial(0xff7e67, 0x661c10, 0.35);
    for (let g = 0; g < 5; g++) {
        const disk = new THREE.Mesh(new THREE.TorusGeometry(0.34 + g * 0.05, 0.055, 10, 28, Math.PI * 1.15), golgiMat);
        disk.position.set(1.05 + g * 0.06, -0.35 + g * 0.09, 0.45);
        disk.rotation.set(0.5, -0.6, 0.3);
        group.add(disk);
    }

    const tubeMat = createBioSolidMaterial(0x289988, 0x0a3830, 0.25);
    tubeMat.opacity = 0.48;
    tubeMat.userData.keepDepthWriteOff = true;
    const cargoMat = createBioSolidMaterial(0xffe066, 0xcc8800, 0.8);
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

    const miniMitoMat = createBioSolidMaterial(0xff9f43, 0x6e2f00, 0.45);
    const miniMitoGeom = new THREE.CapsuleGeometry(0.16, 0.32, 10, 14);
    const riboMat = createBioSolidMaterial(0x64dfdf, 0x125566, 0.45);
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
        update(t) {
            const breathe = 1 + 0.02 * Math.sin(t * 2.2);
            cellMembrane.scale.set(breathe, 1 / Math.sqrt(breathe), breathe);
            cytoCloud.mat.uniforms.uTime.value = t * 0.28;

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
