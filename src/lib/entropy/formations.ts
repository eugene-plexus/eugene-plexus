import * as THREE from 'three';
import type { RungSpec } from './rungs';

export const PARTICLE_COUNT = 36000;
export const FILAMENT_SEGMENTS = 1600; // 3200 vertices

export interface RungGeometryBuffers {
    rungId: number;
    posAttr: THREE.BufferAttribute;
    colAttr: THREE.BufferAttribute;
    /** x = baseSize, y = phaseSeed (0..1), z = motionRole (0=core, 1=orbital, 2=ambient) */
    metaAttr: THREE.BufferAttribute;
    /** Sub-cluster anchor inside THIS rung where shrunken copies of the PREVIOUS rung assemble */
    anchorAttr: THREE.BufferAttribute;
    /** Filament line segment endpoints (FILAMENT_SEGMENTS * 2 * 3 floats) */
    linePosAttr: THREE.BufferAttribute;
    lineColAttr: THREE.BufferAttribute;
}

/** Fast deterministic PRNG so every sculpture is crisp and repeatable */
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

function mixColor(
    out: Float32Array,
    idx3: number,
    c1: [number, number, number],
    c2: [number, number, number],
    t: number,
    boost = 1.0,
) {
    const u = Math.max(0, Math.min(1, t));
    out[idx3] = (c1[0] + (c2[0] - c1[0]) * u) * boost;
    out[idx3 + 1] = (c1[1] + (c2[1] - c1[1]) * u) * boost;
    out[idx3 + 2] = (c1[2] + (c2[2] - c1[2]) * u) * boost;
}

function setLine(
    lPos: Float32Array,
    lCol: Float32Array,
    segIdx: number,
    ax: number,
    ay: number,
    az: number,
    bx: number,
    by: number,
    bz: number,
    c1: [number, number, number],
    c2: [number, number, number],
    intensity = 1.0,
) {
    if (segIdx >= FILAMENT_SEGMENTS) return;
    const o = segIdx * 6;
    lPos[o] = ax;
    lPos[o + 1] = ay;
    lPos[o + 2] = az;
    lPos[o + 3] = bx;
    lPos[o + 4] = by;
    lPos[o + 5] = bz;

    lCol[o] = c1[0] * intensity;
    lCol[o + 1] = c1[1] * intensity;
    lCol[o + 2] = c1[2] * intensity;
    lCol[o + 3] = c2[0] * intensity;
    lCol[o + 4] = c2[1] * intensity;
    lCol[o + 5] = c2[2] * intensity;
}

/** Approximate continental silhouette mask (lon -PI..PI, lat -PI/2..PI/2) for Rung 14 Earth Datasphere */
function isContinent(lon: number, lat: number): boolean {
    const dLon = (lon * 180) / Math.PI;
    const dLat = (lat * 180) / Math.PI;
    // North America
    if (dLat > 15 && dLat < 68 && dLon > -135 && dLon < -58 - (dLat - 25) * 0.35) return true;
    // South America
    if (dLat > -52 && dLat <= 15 && dLon > -80 + Math.abs(dLat + 15) * 0.25 && dLon < -35) return true;
    // Europe
    if (dLat > 36 && dLat < 68 && dLon > -10 && dLon < 45) return true;
    // Africa
    if (dLat > -34 && dLat <= 36 && dLon > -17 + Math.max(0, -dLat) * 0.45 && dLon < 50 - Math.max(0, -dLat) * 0.3) return true;
    // Asia
    if (dLat > 10 && dLat < 70 && dLon >= 45 && dLon < 142) return true;
    // India & SE Asia
    if (dLat > -8 && dLat <= 22 && dLon > 72 && dLon < 125) return true;
    // Australia
    if (dLat > -39 && dLat < -12 && dLon > 113 && dLon < 153) return true;
    return false;
}

export function buildRungBuffers(rung: RungSpec): RungGeometryBuffers {
    const rand = mulberry32(104729 + (rung.id + 10) * 7919);
    const pos = new Float32Array(PARTICLE_COUNT * 3);
    const col = new Float32Array(PARTICLE_COUNT * 3);
    const meta = new Float32Array(PARTICLE_COUNT * 3);
    const anchors = new Float32Array(PARTICLE_COUNT * 3);

    const linePos = new Float32Array(FILAMENT_SEGMENTS * 6);
    const lineCol = new Float32Array(FILAMENT_SEGMENTS * 6);

    const { primary, secondary, accent } = rung.palette;
    const id = rung.id;

    // Sub-cluster anchor centers for compositional zoom assembly
    const clusterCenters: Array<[number, number, number]> = [];
    let lineCursor = 0;

    // Helper for Gaussian jitter
    const gauss = () => (rand() + rand() + rand() - 1.5) * 0.66;

    if (id === -1) {
        // -1: Planck Foam / "It from Bit" — 3D entangled qubit lattice + holographic boundary shell
        for (let gx = -2; gx <= 2; gx += 2) {
            for (let gy = -2; gy <= 2; gy += 2) {
                for (let gz = -2; gz <= 2; gz += 2) {
                    clusterCenters.push([gx * 0.85, gy * 0.85, gz * 0.85]);
                }
            }
        }
        const gridNodes: Array<[number, number, number]> = [];
        for (let x = -3; x <= 3; x++) {
            for (let y = -3; y <= 3; y++) {
                for (let z = -3; z <= 3; z++) {
                    if (x * x + y * y + z * z <= 11) {
                        gridNodes.push([
                            x * 0.92 + (rand() - 0.5) * 0.22,
                            y * 0.92 + (rand() - 0.5) * 0.22,
                            z * 0.92 + (rand() - 0.5) * 0.22,
                        ]);
                    }
                }
            }
        }
        for (let i = 0; i < gridNodes.length && lineCursor < FILAMENT_SEGMENTS; i++) {
            for (let j = i + 1; j < gridNodes.length && lineCursor < FILAMENT_SEGMENTS; j++) {
                const a = gridNodes[i];
                const b = gridNodes[j];
                const d2 = (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;
                if (d2 < 1.35) {
                    setLine(linePos, lineCol, lineCursor++, a[0], a[1], a[2], b[0], b[1], b[2], primary, secondary, 0.75);
                }
            }
        }
        for (let i = 0; i < PARTICLE_COUNT; i++) {
            const i3 = i * 3;
            if (i < PARTICLE_COUNT * 0.62) {
                const n = gridNodes[i % gridNodes.length];
                const spread = 0.14;
                pos[i3] = n[0] + gauss() * spread;
                pos[i3 + 1] = n[1] + gauss() * spread;
                pos[i3 + 2] = n[2] + gauss() * spread;
                mixColor(col, i3, primary, accent, rand() > 0.8 ? 0.9 : 0.25, 1.15);
                meta[i3] = 1.0 + rand() * 0.8;
                meta[i3 + 1] = rand();
                meta[i3 + 2] = 0;
            } else {
                // Holographic horizon shell
                const u = rand() * Math.PI * 2;
                const v = Math.acos(2 * rand() - 1);
                const r = 3.55 + (rand() - 0.5) * 0.12;
                pos[i3] = r * Math.sin(v) * Math.cos(u);
                pos[i3 + 1] = r * Math.sin(v) * Math.sin(u);
                pos[i3 + 2] = r * Math.cos(v);
                mixColor(col, i3, secondary, primary, rand(), 0.85);
                meta[i3] = 0.75 + rand() * 0.5;
                meta[i3 + 1] = rand();
                meta[i3 + 2] = 1;
            }
        }
    } else if (id === 0) {
        // 0: Quantum Strings — Multi-harmonic 3D torus-knot vibrating filaments
        const loops = [
            { p: 2, q: 3, R: 2.0, r: 0.75, tiltX: 0.3, tiltZ: 0.2 },
            { p: 3, q: 5, R: 1.65, r: 0.6, tiltX: -0.7, tiltZ: 0.8 },
            { p: 1, q: 4, R: 2.35, r: 0.45, tiltX: 0.9, tiltZ: -0.5 },
        ];
        loops.forEach((L, li) => {
            for (let k = 0; k < 4; k++) {
                const a = (k / 4) * Math.PI * 2 + li;
                clusterCenters.push([Math.cos(a) * L.R, Math.sin(a * 2) * L.r, Math.sin(a) * L.R]);
            }
            const segs = 420;
            let prev: [number, number, number] | null = null;
            for (let s = 0; s <= segs && lineCursor < FILAMENT_SEGMENTS; s++) {
                const t = (s / segs) * Math.PI * 2;
                const rad = L.R + L.r * Math.cos(L.q * t);
                let x = rad * Math.cos(L.p * t);
                let y = L.r * Math.sin(L.q * t) + 0.18 * Math.sin(11 * t);
                let z = rad * Math.sin(L.p * t);
                // Tilt
                const cy = y * Math.cos(L.tiltX) - z * Math.sin(L.tiltX);
                const cz = y * Math.sin(L.tiltX) + z * Math.cos(L.tiltX);
                y = cy;
                z = cz;
                const cur: [number, number, number] = [x, y, z];
                if (prev) {
                    setLine(linePos, lineCol, lineCursor++, prev[0], prev[1], prev[2], cur[0], cur[1], cur[2], li === 0 ? accent : primary, secondary, 1.0);
                }
                prev = cur;
            }
        });
        for (let i = 0; i < PARTICLE_COUNT; i++) {
            const i3 = i * 3;
            const L = loops[i % loops.length];
            const t = rand() * Math.PI * 2;
            const harmonic = 0.14 * Math.sin(12 * t);
            const rad = L.R + (L.r + harmonic) * Math.cos(L.q * t);
            let x = rad * Math.cos(L.p * t) + gauss() * 0.08;
            let y = (L.r + harmonic) * Math.sin(L.q * t) + gauss() * 0.08;
            let z = rad * Math.sin(L.p * t) + gauss() * 0.08;
            const cy = y * Math.cos(L.tiltX) - z * Math.sin(L.tiltX);
            const cz = y * Math.sin(L.tiltX) + z * Math.cos(L.tiltX);
            pos[i3] = x;
            pos[i3 + 1] = cy;
            pos[i3 + 2] = cz;
            mixColor(col, i3, i % 3 === 0 ? secondary : primary, accent, Math.abs(Math.sin(6 * t)), 1.15);
            meta[i3] = 0.9 + rand() * 0.9;
            meta[i3 + 1] = t / (Math.PI * 2);
            meta[i3 + 2] = 1;
        }
    } else if (id === 1) {
        // 1: Quantum Fields — Multi-plane 3D interference wave sheets + virtual pair fountain arcs
        for (let k = 0; k < 8; k++) {
            const a = (k / 8) * Math.PI * 2;
            clusterCenters.push([Math.cos(a) * 2.1, (k % 3 - 1) * 0.85, Math.sin(a) * 2.1]);
        }
        const gridN = 26;
        for (let gx = 0; gx < gridN && lineCursor < FILAMENT_SEGMENTS; gx++) {
            for (let gz = 0; gz < gridN - 1 && lineCursor < FILAMENT_SEGMENTS; gz += 2) {
                const x = ((gx / (gridN - 1)) - 0.5) * 6.8;
                const z1 = ((gz / (gridN - 1)) - 0.5) * 6.8;
                const z2 = (((gz + 1) / (gridN - 1)) - 0.5) * 6.8;
                const y1 = 0.42 * Math.sin(x * 1.4) * Math.cos(z1 * 1.4);
                const y2 = 0.42 * Math.sin(x * 1.4) * Math.cos(z2 * 1.4);
                setLine(linePos, lineCol, lineCursor++, x, y1, z1, x, y2, z2, primary, secondary, 0.55);
            }
        }
        for (let i = 0; i < PARTICLE_COUNT; i++) {
            const i3 = i * 3;
            if (i < PARTICLE_COUNT * 0.78) {
                const plane = (i % 3) - 1;
                const x = (rand() - 0.5) * 7.2;
                const z = (rand() - 0.5) * 7.2;
                const r = Math.hypot(x, z);
                const wave = 0.45 * Math.sin(x * 1.45 + plane) * Math.cos(z * 1.45 - plane) + 0.25 * Math.cos(r * 2.2);
                pos[i3] = x;
                pos[i3 + 1] = plane * 1.05 + wave + gauss() * 0.05;
                pos[i3 + 2] = z;
                const crest = Math.max(0, Math.min(1, (wave + 0.6) / 1.2));
                mixColor(col, i3, secondary, primary, crest, plane === 0 ? 1.15 : 0.72);
                meta[i3] = 0.8 + crest * 0.9;
                meta[i3 + 1] = rand();
                meta[i3 + 2] = 2;
            } else {
                // Virtual particle-antiparticle excitations popping out of vacuum
                const idx = i % 8;
                const cx = clusterCenters[idx][0] * 0.85;
                const cz = clusterCenters[idx][2] * 0.85;
                const u = rand() * Math.PI;
                const dir = i % 2 === 0 ? 1 : -1;
                pos[i3] = cx + dir * Math.sin(u) * 0.55 + gauss() * 0.06;
                pos[i3 + 1] = (Math.sin(u) - 0.3) * 1.65 + gauss() * 0.06;
                pos[i3 + 2] = cz + Math.cos(u) * 0.45 + gauss() * 0.06;
                mixColor(col, i3, primary, accent, Math.sin(u), 1.35);
                meta[i3] = 1.15 + rand() * 0.9;
                meta[i3 + 1] = rand();
                meta[i3 + 2] = 0;
            }
        }
    } else if (id === 2) {
        // 2: Quarks & Electrons — 3 intense QCD color-vortex knots + sweeping relativistic electron ribbons
        const quarkCores: Array<[number, number, number]> = [
            [0, 1.55, 0.2],
            [-1.42, -0.88, -0.3],
            [1.42, -0.88, 0.25],
        ];
        quarkCores.forEach((c) => clusterCenters.push(c));
        // Relativistic lepton spiral filaments
        for (let e = 0; e < 3; e++) {
            const phase = (e * Math.PI * 2) / 3;
            let prev: [number, number, number] | null = null;
            for (let s = 0; s <= 180 && lineCursor < FILAMENT_SEGMENTS; s++) {
                const t = (s / 180) * Math.PI * 2;
                const x = Math.cos(t + phase) * 3.15;
                const y = Math.sin(t * 2 + phase) * 1.15;
                const z = Math.sin(t + phase) * 3.15;
                if (prev) setLine(linePos, lineCol, lineCursor++, prev[0], prev[1], prev[2], x, y, z, accent, secondary, 0.75);
                prev = [x, y, z];
            }
        }
        const qTints: Array<[number, number, number]> = [
            [0.98, 0.42, 0.58], // QCD rose-red
            [0.28, 0.95, 0.72], // QCD emerald-green
            [0.32, 0.72, 1.0],  // QCD electric-blue
        ];
        for (let i = 0; i < PARTICLE_COUNT; i++) {
            const i3 = i * 3;
            if (i < PARTICLE_COUNT * 0.76) {
                const qi = i % 3;
                const c = quarkCores[qi];
                const r = Math.pow(rand(), 1.6) * 1.25;
                const theta = rand() * Math.PI * 2 + r * 3.2;
                const phi = Math.acos(2 * rand() - 1);
                pos[i3] = c[0] + r * Math.sin(phi) * Math.cos(theta);
                pos[i3 + 1] = c[1] + r * Math.sin(phi) * Math.sin(theta);
                pos[i3 + 2] = c[2] + r * Math.cos(phi);
                mixColor(col, i3, qTints[qi], accent, Math.max(0, 1 - r / 0.85), 1.25);
                meta[i3] = 0.95 + (1.25 - r) * 1.1;
                meta[i3 + 1] = rand();
                meta[i3 + 2] = 0;
            } else {
                // Electron clouds / fast lepton tracks
                const ei = i % 3;
                const t = rand() * Math.PI * 2;
                const phase = (ei * Math.PI * 2) / 3;
                pos[i3] = Math.cos(t + phase) * 3.15 + gauss() * 0.1;
                pos[i3 + 1] = Math.sin(t * 2 + phase) * 1.15 + gauss() * 0.1;
                pos[i3 + 2] = Math.sin(t + phase) * 3.15 + gauss() * 0.1;
                mixColor(col, i3, primary, accent, 0.75, 1.3);
                meta[i3] = 0.85 + rand() * 0.8;
                meta[i3 + 1] = rand();
                meta[i3 + 2] = 1;
            }
        }
    } else if (id === 3) {
        // 3: Protons & Neutrons — 3 valence quarks joined by Y-shaped QCD gluon flux tube inside confinement bag
        const qPos: Array<[number, number, number]> = [
            [0, 1.48, 0.15],
            [-1.32, -0.82, -0.25],
            [1.32, -0.82, 0.2],
        ];
        qPos.forEach((c) => clusterCenters.push(c));
        // Y-shaped gluon flux-tube filaments meeting at (0,0,0) + inter-quark springs
        qPos.forEach((q) => {
            for (let strand = 0; strand < 14; strand++) {
                let prev: [number, number, number] = [0, 0, 0];
                const steps = 24;
                for (let s = 1; s <= steps && lineCursor < FILAMENT_SEGMENTS; s++) {
                    const u = s / steps;
                    const wob = Math.sin(u * Math.PI) * 0.22;
                    const ang = strand * 0.9 + u * 10;
                    const x = q[0] * u + Math.cos(ang) * wob;
                    const y = q[1] * u + Math.sin(ang) * wob;
                    const z = q[2] * u + Math.sin(ang * 0.7) * wob;
                    setLine(linePos, lineCol, lineCursor++, prev[0], prev[1], prev[2], x, y, z, accent, primary, 1.15);
                    prev = [x, y, z];
                }
            }
        });
        for (let i = 0; i < PARTICLE_COUNT; i++) {
            const i3 = i * 3;
            if (i < PARTICLE_COUNT * 0.36) {
                // 3 ultra-dense valence quark cores
                const qi = i % 3;
                const q = qPos[qi];
                const r = Math.pow(rand(), 2.0) * 0.65;
                const u = rand() * Math.PI * 2;
                const v = Math.acos(2 * rand() - 1);
                pos[i3] = q[0] + r * Math.sin(v) * Math.cos(u);
                pos[i3 + 1] = q[1] + r * Math.sin(v) * Math.sin(u);
                pos[i3 + 2] = q[2] + r * Math.cos(v);
                mixColor(col, i3, primary, accent, 1 - r / 0.65, 1.45);
                meta[i3] = 1.2 + (0.7 - r) * 1.5;
                meta[i3 + 1] = rand();
                meta[i3 + 2] = 0;
            } else if (i < PARTICLE_COUNT * 0.68) {
                // Y-junction gluon flux tubes
                const qi = i % 3;
                const q = qPos[qi];
                const u = rand();
                const tubeR = 0.24 * Math.sin(u * Math.PI) + 0.05;
                const a = rand() * Math.PI * 2;
                pos[i3] = q[0] * u + Math.cos(a) * tubeR;
                pos[i3 + 1] = q[1] * u + Math.sin(a) * tubeR;
                pos[i3 + 2] = q[2] * u + gauss() * tubeR;
                mixColor(col, i3, secondary, accent, Math.sin(u * Math.PI), 1.3);
                meta[i3] = 0.95 + rand() * 0.7;
                meta[i3 + 1] = u;
                meta[i3 + 2] = 0;
            } else {
                // Hadron confinement sphere & virtual quark-antiquark sea
                const u = rand() * Math.PI * 2;
                const v = Math.acos(2 * rand() - 1);
                const r = 2.45 + gauss() * 0.14;
                pos[i3] = r * Math.sin(v) * Math.cos(u);
                pos[i3 + 1] = r * Math.sin(v) * Math.sin(u);
                pos[i3 + 2] = r * Math.cos(v);
                mixColor(col, i3, secondary, primary, rand(), 0.78);
                meta[i3] = 0.75 + rand() * 0.55;
                meta[i3 + 1] = rand();
                meta[i3 + 2] = 1;
            }
        }
    } else if (id === 4) {
        // 4: Atoms — Multi-nucleon core + authentic 3D quantum probability orbitals (1s, 2p lobes, 3d rings)
        const nucleons: Array<[number, number, number]> = [
            [0.2, 0.18, 0], [-0.2, -0.18, 0.1], [0.15, -0.2, -0.18],
            [-0.18, 0.16, -0.15], [0, 0.05, 0.24], [0, -0.05, -0.24],
        ];
        nucleons.forEach((n) => clusterCenters.push(n));
        // Elliptical orbital tracks
        for (let ring = 0; ring < 4; ring++) {
            const tiltX = ring * 0.78;
            const tiltY = ring * 1.1;
            let prev: [number, number, number] | null = null;
            for (let s = 0; s <= 160 && lineCursor < FILAMENT_SEGMENTS; s++) {
                const a = (s / 160) * Math.PI * 2;
                let x = Math.cos(a) * 3.25;
                let y = Math.sin(a) * 1.55;
                let z = 0;
                const y1 = y * Math.cos(tiltX) - z * Math.sin(tiltX);
                const z1 = y * Math.sin(tiltX) + z * Math.cos(tiltX);
                const x2 = x * Math.cos(tiltY) + z1 * Math.sin(tiltY);
                const z2 = -x * Math.sin(tiltY) + z1 * Math.cos(tiltY);
                if (prev) setLine(linePos, lineCol, lineCursor++, prev[0], prev[1], prev[2], x2, y1, z2, primary, accent, 0.55);
                prev = [x2, y1, z2];
            }
        }
        for (let i = 0; i < PARTICLE_COUNT; i++) {
            const i3 = i * 3;
            if (i < PARTICLE_COUNT * 0.22) {
                // Blazing Carbon/Silicon atomic nucleus forged in stars
                const n = nucleons[i % nucleons.length];
                const r = Math.pow(rand(), 1.8) * 0.34;
                const u = rand() * Math.PI * 2;
                const v = Math.acos(2 * rand() - 1);
                pos[i3] = n[0] + r * Math.sin(v) * Math.cos(u);
                pos[i3 + 1] = n[1] + r * Math.sin(v) * Math.sin(u);
                pos[i3 + 2] = n[2] + r * Math.cos(v);
                mixColor(col, i3, [1.0, 0.68, 0.28], accent, 0.65, 1.55);
                meta[i3] = 1.2 + rand() * 0.9;
                meta[i3 + 1] = rand();
                meta[i3 + 2] = 0;
            } else {
                // 3D 2p_x, 2p_y, 2p_z dumbbell probability clouds!
                const axis = i % 3;
                const u = rand() * Math.PI * 2;
                const v = Math.acos(2 * rand() - 1);
                const cosV = Math.cos(v);
                // |Y_10|^2 ~ cos^2(theta) probability density
                const lobeR = (1.1 + Math.pow(rand(), 0.7) * 2.4) * (0.25 + 0.85 * Math.abs(cosV));
                const lx = lobeR * Math.sin(v) * Math.cos(u);
                const ly = lobeR * Math.sin(v) * Math.sin(u);
                const lz = lobeR * cosV;
                if (axis === 0) {
                    pos[i3] = lz; pos[i3 + 1] = lx; pos[i3 + 2] = ly;
                } else if (axis === 1) {
                    pos[i3] = lx; pos[i3 + 1] = lz; pos[i3 + 2] = ly;
                } else {
                    pos[i3] = lx; pos[i3 + 1] = ly; pos[i3 + 2] = lz;
                }
                mixColor(col, i3, secondary, primary, Math.abs(cosV), 1.05);
                meta[i3] = 0.75 + Math.abs(cosV) * 0.7;
                meta[i3 + 1] = rand();
                meta[i3 + 2] = 1;
            }
        }
    } else if (id === 5) {
        // 5: Molecules — Aromatic hexagonal carbon ring + bonded tetrahedral functional atoms
        const atoms: Array<{ p: [number, number, number]; heavy: boolean }> = [];
        for (let k = 0; k < 6; k++) {
            const a = (k / 6) * Math.PI * 2;
            const zBuckle = (k % 2 === 0 ? 1 : -1) * 0.25;
            atoms.push({ p: [Math.cos(a) * 1.55, Math.sin(a) * 1.55, zBuckle], heavy: true });
            // Outer substituent / H / OH groups
            atoms.push({
                p: [Math.cos(a) * 2.85, Math.sin(a) * 2.85, -zBuckle * 1.8],
                heavy: k % 2 === 0,
            });
        }
        atoms.forEach((a) => clusterCenters.push(a.p));
        // Covalent bond multi-strand bridges
        const bonds: Array<[number, number]> = [
            [0, 2], [2, 4], [4, 6], [6, 8], [8, 10], [10, 0],
            [0, 1], [2, 3], [4, 5], [6, 7], [8, 9], [10, 11],
        ];
        bonds.forEach(([ia, ib]) => {
            const A = atoms[ia].p;
            const B = atoms[ib].p;
            for (let s = 0; s < 18 && lineCursor < FILAMENT_SEGMENTS; s++) {
                const ang = (s / 18) * Math.PI * 2;
                const off = 0.08;
                setLine(
                    linePos, lineCol, lineCursor++,
                    A[0] + Math.cos(ang) * off, A[1] + Math.sin(ang) * off, A[2],
                    B[0] + Math.cos(ang) * off, B[1] + Math.sin(ang) * off, B[2],
                    primary, accent, 0.95,
                );
            }
        });
        for (let i = 0; i < PARTICLE_COUNT; i++) {
            const i3 = i * 3;
            if (i < PARTICLE_COUNT * 0.65) {
                const at = atoms[i % atoms.length];
                const rad = (at.heavy ? 0.52 : 0.34) * Math.pow(rand(), 0.7);
                const u = rand() * Math.PI * 2;
                const v = Math.acos(2 * rand() - 1);
                pos[i3] = at.p[0] + rad * Math.sin(v) * Math.cos(u);
                pos[i3 + 1] = at.p[1] + rad * Math.sin(v) * Math.sin(u);
                pos[i3 + 2] = at.p[2] + rad * Math.cos(v);
                mixColor(col, i3, at.heavy ? primary : secondary, accent, 1 - rad / 0.55, 1.25);
                meta[i3] = 0.95 + (0.6 - rad) * 1.1;
                meta[i3 + 1] = rand();
                meta[i3 + 2] = 0;
            } else {
                // Shared covalent electron bridges
                const [ia, ib] = bonds[i % bonds.length];
                const A = atoms[ia].p;
                const B = atoms[ib].p;
                const u = rand();
                pos[i3] = A[0] + (B[0] - A[0]) * u + gauss() * 0.11;
                pos[i3 + 1] = A[1] + (B[1] - A[1]) * u + gauss() * 0.11;
                pos[i3 + 2] = A[2] + (B[2] - A[2]) * u + gauss() * 0.11;
                mixColor(col, i3, primary, accent, Math.sin(u * Math.PI), 1.2);
                meta[i3] = 0.8 + rand() * 0.6;
                meta[i3 + 1] = u;
                meta[i3 + 2] = 1;
            }
        }
    } else if (id === 6) {
        // 6: Proteins & RNA/DNA — Iconic 3D Watson-Crick Double Helix + folded alpha-protein ribbon
        const rungsCount = 24;
        for (let r = 0; r < rungsCount; r++) {
            const u = r / (rungsCount - 1);
            const y = (u - 0.5) * 6.2;
            const ang = u * Math.PI * 4.2;
            const x1 = Math.cos(ang) * 1.28;
            const z1 = Math.sin(ang) * 1.28;
            const x2 = Math.cos(ang + Math.PI) * 1.28;
            const z2 = Math.sin(ang + Math.PI) * 1.28;
            if (r % 2 === 0) clusterCenters.push([(x1 + x2) * 0.5, y, (z1 + z2) * 0.5]);
            // Base-pair hydrogen bond rungs
            for (let k = 0; k < 4 && lineCursor < FILAMENT_SEGMENTS; k++) {
                const jy = (k - 1.5) * 0.02;
                setLine(linePos, lineCol, lineCursor++, x1, y + jy, z1, 0, y + jy, 0, primary, accent, 1.1);
                setLine(linePos, lineCol, lineCursor++, 0, y + jy, 0, x2, y + jy, z2, accent, secondary, 1.1);
            }
        }
        // Sugar-phosphate backbone ribbons
        for (let strand = 0; strand < 2; strand++) {
            let prev: [number, number, number] | null = null;
            for (let s = 0; s <= 200 && lineCursor < FILAMENT_SEGMENTS; s++) {
                const u = s / 200;
                const y = (u - 0.5) * 6.3;
                const ang = u * Math.PI * 4.2 + strand * Math.PI;
                const cur: [number, number, number] = [Math.cos(ang) * 1.3, y, Math.sin(ang) * 1.3];
                if (prev) setLine(linePos, lineCol, lineCursor++, prev[0], prev[1], prev[2], cur[0], cur[1], cur[2], primary, secondary, 1.15);
                prev = cur;
            }
        }
        for (let i = 0; i < PARTICLE_COUNT; i++) {
            const i3 = i * 3;
            if (i < PARTICLE_COUNT * 0.52) {
                // Double helix backbones
                const strand = i % 2;
                const u = rand();
                const y = (u - 0.5) * 6.3;
                const ang = u * Math.PI * 4.2 + strand * Math.PI;
                pos[i3] = Math.cos(ang) * 1.3 + gauss() * 0.11;
                pos[i3 + 1] = y + gauss() * 0.08;
                pos[i3 + 2] = Math.sin(ang) * 1.3 + gauss() * 0.11;
                mixColor(col, i3, primary, secondary, strand * 0.6 + 0.2, 1.25);
                meta[i3] = 1.0 + rand() * 0.8;
                meta[i3 + 1] = u;
                meta[i3 + 2] = 0;
            } else if (i < PARTICLE_COUNT * 0.78) {
                // Base-pair code rungs (A, C, G, T)
                const r = i % rungsCount;
                const u = r / (rungsCount - 1);
                const y = (u - 0.5) * 6.2;
                const ang = u * Math.PI * 4.2;
                const span = (rand() - 0.5) * 2.4;
                pos[i3] = Math.cos(ang) * span + gauss() * 0.05;
                pos[i3 + 1] = y + gauss() * 0.05;
                pos[i3 + 2] = Math.sin(ang) * span + gauss() * 0.05;
                mixColor(col, i3, accent, primary, Math.abs(span) / 1.25, 1.35);
                meta[i3] = 0.9 + rand() * 0.7;
                meta[i3 + 1] = rand();
                meta[i3 + 2] = 0;
            } else {
                // Co-folded catalytic protein halo around the helix
                const t = rand() * Math.PI * 2;
                const R = 2.45 + 0.35 * Math.sin(t * 5);
                pos[i3] = Math.cos(t * 2) * R + gauss() * 0.15;
                pos[i3 + 1] = Math.sin(t * 3) * 2.1 + gauss() * 0.15;
                pos[i3 + 2] = Math.sin(t * 2) * R + gauss() * 0.15;
                mixColor(col, i3, secondary, accent, 0.45, 0.95);
                meta[i3] = 0.8 + rand() * 0.6;
                meta[i3 + 1] = rand();
                meta[i3 + 2] = 1;
            }
        }
    } else if (id === 7) {
        // 7: Organelles — Sculpted 3D Mitochondrion capsule with folded inner cristae baffles & golden ATP sparks
        for (let b = -3; b <= 3; b++) {
            clusterCenters.push([b * 0.72, (b % 2) * 0.35, 0]);
        }
        // Cristae baffle filament folds
        for (let fold = -4; fold <= 4; fold++) {
            const xBase = fold * 0.58;
            const maxR = Math.sqrt(Math.max(0.05, 1 - (xBase / 3.0) ** 2)) * 1.45;
            let prev: [number, number, number] | null = null;
            for (let s = 0; s <= 70 && lineCursor < FILAMENT_SEGMENTS; s++) {
                const a = (s / 70) * Math.PI * 2;
                const indent = 1 - 0.55 * Math.pow(Math.max(0, Math.sin(a * 2 + fold)), 2);
                const y = Math.cos(a) * maxR * indent;
                const z = Math.sin(a) * maxR * indent;
                const x = xBase + 0.14 * Math.sin(a * 3);
                if (prev) setLine(linePos, lineCol, lineCursor++, prev[0], prev[1], prev[2], x, y, z, primary, accent, 0.95);
                prev = [x, y, z];
            }
        }
        for (let i = 0; i < PARTICLE_COUNT; i++) {
            const i3 = i * 3;
            if (i < PARTICLE_COUNT * 0.42) {
                // Outer capsule membrane (prolate ellipsoid)
                const u = rand() * Math.PI * 2;
                const v = Math.acos(2 * rand() - 1);
                pos[i3] = 3.15 * Math.cos(v) + gauss() * 0.06;
                pos[i3 + 1] = 1.62 * Math.sin(v) * Math.cos(u) + gauss() * 0.06;
                pos[i3 + 2] = 1.55 * Math.sin(v) * Math.sin(u) + gauss() * 0.06;
                mixColor(col, i3, secondary, primary, 0.55, 0.92);
                meta[i3] = 0.8 + rand() * 0.5;
                meta[i3 + 1] = rand();
                meta[i3 + 2] = 1;
            } else if (i < PARTICLE_COUNT * 0.82) {
                // Inner folded cristae sheets
                const x = (rand() - 0.5) * 5.2;
                const env = Math.sqrt(Math.max(0.04, 1 - (x / 2.95) ** 2)) * 1.38;
                const a = rand() * Math.PI * 2;
                const cristaWave = 0.45 + 0.55 * Math.abs(Math.sin(x * 4.5));
                const r = env * cristaWave * (0.65 + 0.35 * rand());
                pos[i3] = x;
                pos[i3 + 1] = Math.cos(a) * r;
                pos[i3 + 2] = Math.sin(a) * r;
                mixColor(col, i3, primary, accent, 1 - cristaWave, 1.2);
                meta[i3] = 0.95 + rand() * 0.7;
                meta[i3 + 1] = rand();
                meta[i3 + 2] = 0;
            } else {
                // Golden ATP energy packets streaming outward
                const u = rand() * Math.PI * 2;
                const v = Math.acos(2 * rand() - 1);
                const d = 0.6 + rand() * 2.8;
                pos[i3] = d * 1.2 * Math.cos(v);
                pos[i3 + 1] = d * 0.85 * Math.sin(v) * Math.cos(u);
                pos[i3 + 2] = d * 0.85 * Math.sin(v) * Math.sin(u);
                mixColor(col, i3, accent, [1, 0.95, 0.75], 0.5, 1.5);
                meta[i3] = 1.2 + rand() * 1.0;
                meta[i3 + 1] = rand();
                meta[i3 + 2] = 2;
            }
        }
    } else if (id === 8) {
        // 8: The Living Cell — Translucent lipid sphere + genetic nucleus + orbiting organelles + cytoskeleton
        const orgPos: Array<[number, number, number]> = [
            [-0.45, 0.25, 0.15], // Nucleus
            [1.55, 0.75, 0.45], [-1.65, -0.85, 0.65], [0.85, -1.55, -0.55],
            [-1.15, 1.35, -0.85], [1.45, -0.45, -1.25], [0.25, 1.65, 1.05],
        ];
        orgPos.forEach((o) => clusterCenters.push(o));
        // Cytoskeletal actin/microtubule filaments radiating from centrosome near nucleus
        for (let f = 0; f < 44; f++) {
            const u = rand() * Math.PI * 2;
            const v = Math.acos(2 * rand() - 1);
            const tx = 2.95 * Math.sin(v) * Math.cos(u);
            const ty = 2.95 * Math.sin(v) * Math.sin(u);
            const tz = 2.95 * Math.cos(v);
            let prev: [number, number, number] = [-0.2, 0.1, 0.1];
            for (let s = 1; s <= 18 && lineCursor < FILAMENT_SEGMENTS; s++) {
                const k = s / 18;
                const nx = -0.2 + (tx + 0.2) * k + Math.sin(k * 5 + f) * 0.14;
                const ny = 0.1 + (ty - 0.1) * k + Math.cos(k * 5 + f) * 0.14;
                const nz = 0.1 + (tz - 0.1) * k;
                setLine(linePos, lineCol, lineCursor++, prev[0], prev[1], prev[2], nx, ny, nz, secondary, primary, 0.55);
                prev = [nx, ny, nz];
            }
        }
        for (let i = 0; i < PARTICLE_COUNT; i++) {
            const i3 = i * 3;
            if (i < PARTICLE_COUNT * 0.42) {
                // Phospholipid bilayer outer cell membrane
                const u = rand() * Math.PI * 2;
                const v = Math.acos(2 * rand() - 1);
                const layer = i % 2 === 0 ? 3.05 : 2.92;
                const ripple = 1 + 0.035 * Math.sin(u * 5) * Math.cos(v * 5);
                const r = layer * ripple;
                pos[i3] = r * Math.sin(v) * Math.cos(u);
                pos[i3 + 1] = r * Math.sin(v) * Math.sin(u);
                pos[i3 + 2] = r * Math.cos(v);
                mixColor(col, i3, primary, secondary, i % 2 === 0 ? 0.2 : 0.7, 1.48);
                meta[i3] = 1.12 + rand() * 0.65;
                meta[i3 + 1] = rand();
                meta[i3 + 2] = 1;
            } else if (i < PARTICLE_COUNT * 0.66) {
                // Glowing cell nucleus + condensed chromatin core
                const nuc = orgPos[0];
                const shell = rand() > 0.45;
                const r = shell ? 1.02 + gauss() * 0.04 : Math.pow(rand(), 0.7) * 0.85;
                const u = rand() * Math.PI * 2;
                const v = Math.acos(2 * rand() - 1);
                pos[i3] = nuc[0] + r * Math.sin(v) * Math.cos(u);
                pos[i3 + 1] = nuc[1] + r * Math.sin(v) * Math.sin(u);
                pos[i3 + 2] = nuc[2] + r * Math.cos(v);
                mixColor(col, i3, primary, accent, shell ? 0.35 : 0.85, 1.3);
                meta[i3] = 1.0 + rand() * 0.8;
                meta[i3 + 1] = rand();
                meta[i3 + 2] = 0;
            } else {
                // Orbiting mitochondria & metabolic ATP sparks inside cytoplasm
                const oi = 1 + (i % (orgPos.length - 1));
                const o = orgPos[oi];
                const u = rand() * Math.PI * 2;
                const v = Math.acos(2 * rand() - 1);
                const r = Math.pow(rand(), 0.6) * 0.46;
                pos[i3] = o[0] + r * 1.45 * Math.cos(v);
                pos[i3 + 1] = o[1] + r * 0.85 * Math.sin(v) * Math.cos(u);
                pos[i3 + 2] = o[2] + r * 0.85 * Math.sin(v) * Math.sin(u);
                mixColor(col, i3, accent, primary, r / 0.46, 1.35);
                meta[i3] = 0.95 + rand() * 0.75;
                meta[i3 + 1] = rand();
                meta[i3 + 2] = 0;
            }
        }
    } else if (id === 9) {
        // 9: Tissues & Organs — Curved 3D hexagonal cellular tissue sheet + branching fractal vascular tree
        const cells: Array<[number, number, number]> = [];
        for (let q = -2; q <= 2; q++) {
            for (let r = -2; r <= 2; r++) {
                if (Math.abs(q + r) <= 2) {
                    const hx = (q + r * 0.5) * 1.28;
                    const hy = r * 1.11;
                    const hz = -0.22 * (hx * hx + hy * hy) * 0.35; // gentle organ dome curvature
                    cells.push([hx, hy, hz]);
                }
            }
        }
        cells.forEach((c) => clusterCenters.push(c));
        // Intercellular gap junctions + vascular supply branches
        for (let i = 0; i < cells.length; i++) {
            for (let j = i + 1; j < cells.length && lineCursor < FILAMENT_SEGMENTS; j++) {
                const a = cells[i], b = cells[j];
                const d = Math.hypot(a[0] - b[0], a[1] - b[1]);
                if (d < 1.45) {
                    setLine(linePos, lineCol, lineCursor++, a[0], a[1], a[2], b[0], b[1], b[2], primary, secondary, 0.8);
                }
            }
            // Vascular capillary feeding from behind (+z) into each cell
            const c = cells[i];
            const midX = c[0] * 0.48, midY = c[1] * 0.48;
            setLine(linePos, lineCol, lineCursor++, 0, -2.9, 1.35, midX, midY - 0.6, 0.85, accent, [0.98, 0.36, 0.42], 1.15);
            setLine(linePos, lineCol, lineCursor++, midX, midY - 0.6, 0.85, c[0], c[1], c[2] + 0.15, [0.98, 0.36, 0.42], accent, 1.15);
        }
        for (let i = 0; i < PARTICLE_COUNT; i++) {
            const i3 = i * 3;
            const c = cells[i % cells.length];
            if (i < PARTICLE_COUNT * 0.72) {
                // Individual specialized cells (membrane ring + glowing nucleus)
                const isNuc = i % 4 === 0;
                const a = rand() * Math.PI * 2;
                const rad = isNuc ? rand() * 0.18 : 0.52 + gauss() * 0.05;
                pos[i3] = c[0] + Math.cos(a) * rad;
                pos[i3 + 1] = c[1] + Math.sin(a) * rad;
                pos[i3 + 2] = c[2] + gauss() * 0.14;
                mixColor(col, i3, primary, accent, isNuc ? 0.88 : 0.22, isNuc ? 1.35 : 0.95);
                meta[i3] = isNuc ? 1.25 : 0.82;
                meta[i3 + 1] = (c[0] + 3.5) / 7.0;
                meta[i3 + 2] = 0;
            } else {
                // Oxygenated vascular blood-flow stream behind & through tissue
                const u = rand();
                const mx = c[0] * u;
                const my = -2.9 * (1 - u) + c[1] * u;
                const mz = 1.35 * (1 - u) + (c[2] + 0.1) * u;
                pos[i3] = mx + gauss() * 0.08;
                pos[i3 + 1] = my + gauss() * 0.08;
                pos[i3 + 2] = mz + gauss() * 0.08;
                mixColor(col, i3, [0.98, 0.35, 0.45], accent, u, 1.3);
                meta[i3] = 0.95 + rand() * 0.7;
                meta[i3 + 1] = u;
                meta[i3 + 2] = 1;
            }
        }
    } else if (id === 10) {
        // 10: Person — Sculpted 3D Two-Hemisphere Human Cortical Connectome + Brainstem & Nervous Trunk
        const hubs: Array<[number, number, number]> = [];
        for (let hemi = -1; hemi <= 1; hemi += 2) {
            hubs.push(
                [hemi * 0.85, 1.15, 0.95],  // Prefrontal cortex
                [hemi * 1.15, 1.35, 0.05],  // Motor/sensory parietal
                [hemi * 1.32, 0.45, 0.25],  // Temporal lobe
                [hemi * 0.78, 0.62, -1.25], // Occipital visual cortex
                [hemi * 0.55, -0.15, -0.85], // Cerebellum
            );
        }
        hubs.push([0, -1.15, -0.25], [0, -2.35, -0.3]); // Brainstem & spinal trunk
        hubs.forEach((h) => clusterCenters.push(h));

        // White-matter connectome tracts & corpus callosum arcs
        for (let i = 0; i < hubs.length; i++) {
            for (let j = i + 1; j < hubs.length && lineCursor < FILAMENT_SEGMENTS; j++) {
                const A = hubs[i], B = hubs[j];
                const d = Math.hypot(A[0] - B[0], A[1] - B[1], A[2] - B[2]);
                if (d < 2.35) {
                    const steps = 10;
                    let prev: [number, number, number] = A;
                    for (let s = 1; s <= steps && lineCursor < FILAMENT_SEGMENTS; s++) {
                        const u = s / steps;
                        const arch = Math.sin(u * Math.PI) * 0.24;
                        const nx = (A[0] + (B[0] - A[0]) * u) * (1 - arch * 0.25);
                        const ny = A[1] + (B[1] - A[1]) * u + arch;
                        const nz = A[2] + (B[2] - A[2]) * u;
                        setLine(linePos, lineCol, lineCursor++, prev[0], prev[1], prev[2], nx, ny, nz, primary, accent, 0.85);
                        prev = [nx, ny, nz];
                    }
                }
            }
        }
        for (let i = 0; i < PARTICLE_COUNT; i++) {
            const i3 = i * 3;
            if (i < PARTICLE_COUNT * 0.76) {
                // Anatomical bi-hemisphere cerebral cortex with gyri surface folds!
                const hemi = i % 2 === 0 ? 1 : -1;
                const u = rand() * Math.PI; // 0..PI one hemisphere
                const v = Math.acos(2 * rand() - 1);
                const shell = 0.82 + 0.18 * Math.pow(rand(), 0.35);
                let x = hemi * (0.16 + Math.sin(v) * Math.sin(u) * 1.48 * shell);
                let y = 0.72 + Math.cos(v) * 1.28 * shell;
                let z = Math.sin(v) * Math.cos(u) * 1.82 * shell;
                // Flatten inferior temporal base slightly + gyri fold ripple
                if (y < 0.25) y = 0.25 + (y - 0.25) * 0.45;
                const gyri = 0.07 * Math.sin(x * 7.5 + z * 5.0) * Math.cos(y * 7.0);
                x += gyri;
                y += gyri;
                pos[i3] = x;
                pos[i3 + 1] = y;
                pos[i3 + 2] = z;
                const frontalGlow = Math.max(0, Math.min(1, (z + 1.2) / 2.8));
                mixColor(col, i3, primary, accent, frontalGlow * (rand() > 0.7 ? 1 : 0.4), 1.18);
                meta[i3] = 0.85 + frontalGlow * 0.75;
                meta[i3 + 1] = rand();
                meta[i3 + 2] = 0;
            } else {
                // Descending spinal cord, heart/autonomic plexus & peripheral nerve constellation
                const u = rand();
                const y = 0.15 - u * 3.1;
                const spread = u < 0.25 ? 0.25 : Math.sin((u - 0.2) * 3.2) * 1.35 * (rand() > 0.45 ? 1 : 0.18);
                const side = i % 2 === 0 ? 1 : -1;
                pos[i3] = side * spread * rand() + gauss() * 0.08;
                pos[i3 + 1] = y;
                pos[i3 + 2] = -0.22 + gauss() * 0.14;
                mixColor(col, i3, secondary, accent, 1 - u, 1.05);
                meta[i3] = 0.8 + rand() * 0.6;
                meta[i3 + 1] = u;
                meta[i3 + 2] = 1;
            }
        }
    } else if (id === 11) {
        // 11: Family & Tribe — Circle of 7 luminous human neural figures around a rising hearth fire + overhead story arcs
        const memberCount = 7;
        const members: Array<[number, number, number]> = [];
        for (let m = 0; m < memberCount; m++) {
            const a = (m / memberCount) * Math.PI * 2;
            members.push([Math.cos(a) * 2.55, -0.25, Math.sin(a) * 2.55]);
        }
        members.forEach((m) => clusterCenters.push(m));

        // Braided spoken-language story arcs leaping from skull to skull across the fire
        for (let m = 0; m < memberCount; m++) {
            for (let hop = 1; hop <= 2; hop++) {
                const A = members[m];
                const B = members[(m + hop) % memberCount];
                const steps = 26;
                let prev: [number, number, number] = [A[0], A[1] + 0.85, A[2]];
                for (let s = 1; s <= steps && lineCursor < FILAMENT_SEGMENTS; s++) {
                    const u = s / steps;
                    const x = A[0] + (B[0] - A[0]) * u;
                    const z = A[2] + (B[2] - A[2]) * u;
                    const y = A[1] + 0.85 + Math.sin(u * Math.PI) * (1.15 + hop * 0.45) + Math.sin(u * Math.PI * 8) * 0.06;
                    setLine(linePos, lineCol, lineCursor++, prev[0], prev[1], prev[2], x, y, z, primary, accent, 1.05);
                    prev = [x, y, z];
                }
            }
        }
        for (let i = 0; i < PARTICLE_COUNT; i++) {
            const i3 = i * 3;
            if (i < PARTICLE_COUNT * 0.28) {
                // Central hearth fire & rising ember helix ("picking up the burning stick")
                const h = Math.pow(rand(), 1.2) * 3.4;
                const coneR = (1 - h / 3.8) * 0.65 * Math.sqrt(rand()) + 0.06;
                const a = rand() * Math.PI * 2 + h * 2.4;
                pos[i3] = Math.cos(a) * coneR;
                pos[i3 + 1] = -1.15 + h;
                pos[i3 + 2] = Math.sin(a) * coneR;
                mixColor(col, i3, secondary, accent, Math.max(0, 1 - h / 2.6), 1.55);
                meta[i3] = 1.05 + (1 - h / 3.5) * 1.1;
                meta[i3 + 1] = rand();
                meta[i3 + 2] = 2;
            } else if (i < PARTICLE_COUNT * 0.78) {
                // 7 luminous human figures (glowing head/brain sphere + torso silhouette)
                const m = members[i % memberCount];
                const isHead = rand() > 0.42;
                if (isHead) {
                    const r = Math.pow(rand(), 0.6) * 0.42;
                    const u = rand() * Math.PI * 2;
                    const v = Math.acos(2 * rand() - 1);
                    pos[i3] = m[0] + r * Math.sin(v) * Math.cos(u);
                    pos[i3 + 1] = m[1] + 0.85 + r * Math.cos(v);
                    pos[i3 + 2] = m[2] + r * Math.sin(v) * Math.sin(u);
                    mixColor(col, i3, primary, accent, 0.72, 1.3);
                    meta[i3] = 1.05;
                } else {
                    const h = rand() * 1.15;
                    const w = (0.18 + h * 0.26) * Math.sqrt(rand());
                    const a = rand() * Math.PI * 2;
                    pos[i3] = m[0] + Math.cos(a) * w;
                    pos[i3 + 1] = m[1] - 0.65 + h;
                    pos[i3 + 2] = m[2] + Math.sin(a) * w * 0.65;
                    mixColor(col, i3, secondary, primary, h / 1.15, 0.95);
                    meta[i3] = 0.82;
                }
                meta[i3 + 1] = rand();
                meta[i3 + 2] = 0;
            } else {
                // Acoustic story particles arcing overhead between minds
                const m = i % memberCount;
                const A = members[m];
                const B = members[(m + 2) % memberCount];
                const u = rand();
                pos[i3] = A[0] + (B[0] - A[0]) * u + gauss() * 0.09;
                pos[i3 + 1] = A[1] + 0.85 + Math.sin(u * Math.PI) * 1.55 + gauss() * 0.09;
                pos[i3 + 2] = A[2] + (B[2] - A[2]) * u + gauss() * 0.09;
                mixColor(col, i3, primary, accent, Math.sin(u * Math.PI), 1.35);
                meta[i3] = 0.95 + rand() * 0.7;
                meta[i3 + 1] = u;
                meta[i3 + 2] = 1;
            }
        }
    } else if (id === 12) {
        // 12: Books & Libraries (Society) — Monumental 3D Cylindrical Archive Rotunda of luminous open tomes & tablets
        const tiers = 4;
        const bays = 8;
        const tomes: Array<{ p: [number, number, number]; ang: number }> = [];
        for (let t = 0; t < tiers; t++) {
            const y = (t - (tiers - 1) / 2) * 1.25;
            for (let b = 0; b < bays; b++) {
                const ang = (b / bays) * Math.PI * 2 + (t % 2) * (Math.PI / bays);
                const R = 2.75;
                const p: [number, number, number] = [Math.cos(ang) * R, y, Math.sin(ang) * R];
                tomes.push({ p, ang });
                if (t % 2 === 0) clusterCenters.push(p);
            }
        }
        // Inscribed lines & citation beams linking archives into central civic pillar
        tomes.forEach((tm, idx) => {
            const nx = -Math.sin(tm.ang), nz = Math.cos(tm.ang);
            for (let row = -2; row <= 2 && lineCursor < FILAMENT_SEGMENTS; row++) {
                const y = tm.p[1] + row * 0.14;
                setLine(
                    linePos, lineCol, lineCursor++,
                    tm.p[0] - nx * 0.42, y, tm.p[2] - nz * 0.42,
                    tm.p[0] + nx * 0.42, y, tm.p[2] + nz * 0.42,
                    primary, accent, 0.95,
                );
            }
            if (idx % 2 === 0 && lineCursor < FILAMENT_SEGMENTS) {
                setLine(linePos, lineCol, lineCursor++, tm.p[0] * 0.88, tm.p[1], tm.p[2] * 0.88, 0, tm.p[1] * 0.5, 0, secondary, accent, 0.5);
            }
        });
        for (let i = 0; i < PARTICLE_COUNT; i++) {
            const i3 = i * 3;
            if (i < PARTICLE_COUNT * 0.75) {
                // Open codex / tablet pages arranged around the great library rotunda
                const tm = tomes[i % tomes.length];
                const pageSide = i % 2 === 0 ? 1 : -1;
                const u = rand() * 0.52; // page width from spine
                const v = (rand() - 0.5) * 0.85; // page height
                const openFold = Math.sin(u * Math.PI) * 0.16; // curved open book page!
                const tx = -Math.sin(tm.ang) * pageSide * u - Math.cos(tm.ang) * openFold;
                const tz = Math.cos(tm.ang) * pageSide * u - Math.sin(tm.ang) * openFold;
                // Quantize slightly into lines of written text!
                const textLine = Math.round(v * 7) / 7;
                pos[i3] = tm.p[0] + tx;
                pos[i3 + 1] = tm.p[1] + textLine + gauss() * 0.015;
                pos[i3 + 2] = tm.p[2] + tz;
                mixColor(col, i3, primary, accent, u * 1.5, 1.2);
                meta[i3] = 0.88 + rand() * 0.6;
                meta[i3 + 1] = rand();
                meta[i3 + 2] = 0;
            } else {
                // Central glowing pillar of cumulative human law, mathematics & science
                const y = (rand() - 0.5) * 5.6;
                const a = rand() * Math.PI * 2 + y * 1.5;
                const r = 0.45 * Math.sqrt(rand());
                pos[i3] = Math.cos(a) * r;
                pos[i3 + 1] = y;
                pos[i3 + 2] = Math.sin(a) * r;
                mixColor(col, i3, primary, accent, 0.82, 1.4);
                meta[i3] = 1.0 + rand() * 0.8;
                meta[i3 + 1] = (y + 2.8) / 5.6;
                meta[i3 + 2] = 1;
            }
        }
    } else if (id === 13) {
        // 13: Computers & Hard Drives — Multi-Platter Magnetic Disk Stack + Orthogonal Silicon Microprocessor Die
        for (let p = -1; p <= 1; p++) {
            for (let k = 0; k < 4; k++) {
                const a = (k / 4) * Math.PI * 2 + p;
                clusterCenters.push([Math.cos(a) * 1.85, p * 1.05, Math.sin(a) * 1.85]);
            }
        }
        // Manhattan-routed silicon logic traces on central wafer plane + read/write actuator beams
        for (let b = 0; b < 110 && lineCursor < FILAMENT_SEGMENTS; b++) {
            const lane = ((b % 11) - 5) * 0.48;
            const span = 2.65;
            if (b % 2 === 0) {
                setLine(linePos, lineCol, lineCursor++, -span, -1.55, lane, span, -1.55, lane, primary, accent, 0.8);
            } else {
                setLine(linePos, lineCol, lineCursor++, lane, -1.55, -span, lane, -1.55, span, secondary, primary, 0.8);
            }
        }
        // Concentric platter sector tracks
        for (let pl = 0; pl < 2; pl++) {
            const py = 0.35 + pl * 0.95;
            for (let tr = 0; tr < 3; tr++) {
                const rad = 1.15 + tr * 0.65;
                let prev: [number, number, number] | null = null;
                for (let s = 0; s <= 90 && lineCursor < FILAMENT_SEGMENTS; s++) {
                    const a = (s / 90) * Math.PI * 2;
                    const cur: [number, number, number] = [Math.cos(a) * rad, py, Math.sin(a) * rad];
                    if (prev) setLine(linePos, lineCol, lineCursor++, prev[0], prev[1], prev[2], cur[0], cur[1], cur[2], primary, accent, 0.7);
                    prev = cur;
                }
            }
        }
        for (let i = 0; i < PARTICLE_COUNT; i++) {
            const i3 = i * 3;
            if (i < PARTICLE_COUNT * 0.54) {
                // Concentric spinning magnetic storage platters with quantized binary bit sectors
                const pl = i % 2;
                const py = 0.35 + pl * 0.95;
                const track = 0.75 + Math.floor(rand() * 14) * 0.16;
                const sectorAngle = Math.floor(rand() * 96) * ((Math.PI * 2) / 96);
                pos[i3] = Math.cos(sectorAngle) * track;
                pos[i3 + 1] = py + (rand() - 0.5) * 0.03;
                pos[i3 + 2] = Math.sin(sectorAngle) * track;
                const bitOne = ((Math.floor(track * 10) + Math.floor(sectorAngle * 20)) & 1) === 1;
                mixColor(col, i3, primary, accent, bitOne ? 0.9 : 0.15, bitOne ? 1.35 : 0.75);
                meta[i3] = bitOne ? 1.1 : 0.72;
                meta[i3 + 1] = sectorAngle / (Math.PI * 2);
                meta[i3 + 2] = 1;
            } else {
                // Silicon CPU wafer die & vertical TSV data bus pillars
                if (rand() > 0.25) {
                    const gx = Math.round((rand() - 0.5) * 24) * 0.22;
                    const gz = Math.round((rand() - 0.5) * 24) * 0.22;
                    pos[i3] = gx;
                    pos[i3 + 1] = -1.55 + (Math.abs(gx) < 0.9 && Math.abs(gz) < 0.9 ? 0.18 : 0);
                    pos[i3 + 2] = gz;
                    const core = Math.abs(gx) < 0.95 && Math.abs(gz) < 0.95;
                    mixColor(col, i3, secondary, accent, core ? 0.85 : 0.3, core ? 1.45 : 0.95);
                    meta[i3] = core ? 1.2 : 0.85;
                } else {
                    // Vertical bus streams linking CPU die to disk platters
                    const a = (i % 8) * ((Math.PI * 2) / 8);
                    const y = -1.55 + rand() * 2.85;
                    pos[i3] = Math.cos(a) * 0.55;
                    pos[i3 + 1] = y;
                    pos[i3 + 2] = Math.sin(a) * 0.55;
                    mixColor(col, i3, primary, accent, 0.9, 1.4);
                    meta[i3] = 1.05;
                }
                meta[i3 + 1] = rand();
                meta[i3 + 2] = 0;
            }
        }
    } else if (id === 14) {
        // 14: The Internet — 3D Planetary Datasphere Globe + Continental Hubs + Great-Circle Fiber/Satellite Packet Arcs
        const R = 2.65;
        // Major global Internet exchange hubs (lon, lat in degrees)
        const hubsDeg: Array<[number, number]> = [
            [-77, 39], [-122, 37], [-46, -23], [0, 51], [8, 50],
            [18, -34], [55, 25], [73, 19], [103, 1], [121, 31], [139, 35], [151, -33],
        ];
        const hubPts: Array<[number, number, number]> = hubsDeg.map(([dLon, dLat]) => {
            const lon = (dLon * Math.PI) / 180;
            const lat = (dLat * Math.PI) / 180;
            return [
                R * Math.cos(lat) * Math.cos(lon),
                R * Math.sin(lat),
                -R * Math.cos(lat) * Math.sin(lon),
            ];
        });
        hubPts.forEach((h) => clusterCenters.push(h));

        // Soaring 3D great-circle optical/satellite arcs connecting continents
        for (let i = 0; i < hubPts.length; i++) {
            for (let j = i + 1; j < hubPts.length && lineCursor < FILAMENT_SEGMENTS; j++) {
                if ((i + j) % 2 !== 0 && Math.abs(i - j) > 2) continue;
                const vA = new THREE.Vector3(...hubPts[i]);
                const vB = new THREE.Vector3(...hubPts[j]);
                const steps = 22;
                let prev = vA.clone();
                for (let s = 1; s <= steps && lineCursor < FILAMENT_SEGMENTS; s++) {
                    const u = s / steps;
                    const cur = vA.clone().lerp(vB, u).normalize().multiplyScalar(R + Math.sin(u * Math.PI) * 0.62);
                    setLine(linePos, lineCol, lineCursor++, prev.x, prev.y, prev.z, cur.x, cur.y, cur.z, secondary, accent, 0.95);
                    prev = cur;
                }
            }
        }
        for (let i = 0; i < PARTICLE_COUNT; i++) {
            const i3 = i * 3;
            if (i < PARTICLE_COUNT * 0.72) {
                // Rejection-bias sampling so continents gleam densely while oceans show subtle grid
                let lon = (rand() - 0.5) * Math.PI * 2;
                let lat = Math.asin(2 * rand() - 1);
                let land = isContinent(lon, lat);
                if (!land && rand() < 0.78) {
                    lon = (rand() - 0.5) * Math.PI * 2;
                    lat = Math.asin(2 * rand() - 1);
                    land = isContinent(lon, lat);
                }
                pos[i3] = R * Math.cos(lat) * Math.cos(lon);
                pos[i3 + 1] = R * Math.sin(lat);
                pos[i3 + 2] = -R * Math.cos(lat) * Math.sin(lon);
                mixColor(col, i3, primary, accent, land ? 0.45 + rand() * 0.5 : 0.05, land ? 1.3 : 0.45);
                meta[i3] = land ? 0.95 + rand() * 0.6 : 0.55;
                meta[i3 + 1] = rand();
                meta[i3 + 2] = 0;
            } else {
                // High-altitude LEO satellite mesh & arcing light-speed data packets
                const hi = i % hubPts.length;
                const hj = (hi + 3 + (i % 4)) % hubPts.length;
                const vA = new THREE.Vector3(...hubPts[hi]);
                const vB = new THREE.Vector3(...hubPts[hj]);
                const u = rand();
                const p = vA.lerp(vB, u).normalize().multiplyScalar(R + Math.sin(u * Math.PI) * 0.62);
                pos[i3] = p.x + gauss() * 0.03;
                pos[i3 + 1] = p.y + gauss() * 0.03;
                pos[i3 + 2] = p.z + gauss() * 0.03;
                mixColor(col, i3, secondary, accent, Math.sin(u * Math.PI), 1.45);
                meta[i3] = 1.05 + rand() * 0.8;
                meta[i3 + 1] = u;
                meta[i3 + 2] = 1;
            }
        }
    } else if (id === 15) {
        // 15: AI — Multi-Head 3D Transformer Attention Lattice Compressing Planetary Data into a Radiant Latent Crystal
        const layerZ = [-2.55, -0.95, 0.75];
        const attentionNodes: Array<Array<[number, number, number]>> = [];
        layerZ.forEach((zPos, li) => {
            const nSide = 4 - li; // 4x4 -> 3x3 -> 2x2 funneling inward!
            const span = 1.95 - li * 0.45;
            const lay: Array<[number, number, number]> = [];
            for (let gx = 0; gx < nSide; gx++) {
                for (let gy = 0; gy < nSide; gy++) {
                    const x = nSide === 1 ? 0 : ((gx / (nSide - 1)) - 0.5) * span * 2;
                    const y = nSide === 1 ? 0 : ((gy / (nSide - 1)) - 0.5) * span * 2;
                    const pt: [number, number, number] = [x, y, zPos];
                    lay.push(pt);
                    if (li < 2) clusterCenters.push(pt);
                }
            }
            attentionNodes.push(lay);
        });
        // Golden icosahedral latent core at z = +2.15
        const phiG = (1 + Math.sqrt(5)) / 2;
        const icoScale = 0.68;
        const coreCenter: [number, number, number] = [0, 0, 2.05];
        const icoVerts: Array<[number, number, number]> = [
            [-1, phiG, 0], [1, phiG, 0], [-1, -phiG, 0], [1, -phiG, 0],
            [0, -1, phiG], [0, 1, phiG], [0, -1, -phiG], [0, 1, -phiG],
            [phiG, 0, -1], [phiG, 0, 1], [-phiG, 0, -1], [-phiG, 0, 1],
        ].map(([vx, vy, vz]) => {
            const len = Math.hypot(vx, vy, vz);
            return [(vx / len) * icoScale, (vy / len) * icoScale, coreCenter[2] + (vz / len) * icoScale];
        });

        // All-to-all attention beams across transformer layers -> converging on the latent jewel
        for (let l = 0; l < attentionNodes.length - 1; l++) {
            for (const A of attentionNodes[l]) {
                for (const B of attentionNodes[l + 1]) {
                    if (lineCursor < FILAMENT_SEGMENTS) {
                        setLine(linePos, lineCol, lineCursor++, A[0], A[1], A[2], B[0], B[1], B[2], primary, secondary, 0.72);
                    }
                }
            }
        }
        for (const A of attentionNodes[attentionNodes.length - 1]) {
            for (const V of icoVerts) {
                if (lineCursor < FILAMENT_SEGMENTS) {
                    setLine(linePos, lineCol, lineCursor++, A[0], A[1], A[2], V[0], V[1], V[2], secondary, accent, 1.15);
                }
            }
        }
        // Icosahedron edges
        for (let i = 0; i < icoVerts.length; i++) {
            for (let j = i + 1; j < icoVerts.length && lineCursor < FILAMENT_SEGMENTS; j++) {
                const A = icoVerts[i], B = icoVerts[j];
                const d = Math.hypot(A[0] - B[0], A[1] - B[1], A[2] - B[2]);
                if (d < icoScale * 1.15) {
                    setLine(linePos, lineCol, lineCursor++, A[0], A[1], A[2], B[0], B[1], B[2], accent, [1, 1, 1], 1.45);
                }
            }
        }

        for (let i = 0; i < PARTICLE_COUNT; i++) {
            const i3 = i * 3;
            if (i < PARTICLE_COUNT * 0.44) {
                // Attention tensor planes & dense synaptic weight nodes
                const li = i % attentionNodes.length;
                const lay = attentionNodes[li];
                const node = lay[i % lay.length];
                if (rand() < 0.55) {
                    const r = Math.pow(rand(), 1.5) * 0.24;
                    const u = rand() * Math.PI * 2;
                    const v = Math.acos(2 * rand() - 1);
                    pos[i3] = node[0] + r * Math.sin(v) * Math.cos(u);
                    pos[i3 + 1] = node[1] + r * Math.sin(v) * Math.sin(u);
                    pos[i3 + 2] = node[2] + r * Math.cos(v);
                    mixColor(col, i3, primary, accent, 0.7, 1.35);
                    meta[i3] = 1.15;
                } else {
                    // Matrix grid halo on each tensor plane
                    const span = 2.15 - li * 0.42;
                    pos[i3] = (rand() - 0.5) * span * 2;
                    pos[i3 + 1] = (rand() - 0.5) * span * 2;
                    pos[i3 + 2] = layerZ[li] + gauss() * 0.03;
                    mixColor(col, i3, primary, secondary, li / 2, 0.85);
                    meta[i3] = 0.78;
                }
                meta[i3 + 1] = rand();
                meta[i3 + 2] = 0;
            } else if (i < PARTICLE_COUNT * 0.74) {
                // Compressed high-dimensional Latent Knowledge Crystal
                const vA = icoVerts[i % icoVerts.length];
                const vB = icoVerts[(i * 7 + 3) % icoVerts.length];
                const u = rand();
                const pull = 0.85 + 0.15 * rand();
                pos[i3] = (vA[0] + (vB[0] - vA[0]) * u) * pull;
                pos[i3 + 1] = (vA[1] + (vB[1] - vA[1]) * u) * pull;
                pos[i3 + 2] = coreCenter[2] + ((vA[2] - coreCenter[2]) * (1 - u) + (vB[2] - coreCenter[2]) * u) * pull;
                mixColor(col, i3, secondary, accent, 0.75 + 0.25 * rand(), 1.55);
                meta[i3] = 1.15 + rand() * 0.85;
                meta[i3 + 1] = rand();
                meta[i3 + 2] = 0;
            } else {
                // Raw token funnel swirling from outer world into Layer 0
                const u = rand();
                const a = rand() * Math.PI * 2 + u * 3.0;
                const funnelR = (1 - u) * 3.1 + 0.35;
                pos[i3] = Math.cos(a) * funnelR;
                pos[i3 + 1] = Math.sin(a) * funnelR;
                pos[i3 + 2] = -3.6 + u * 5.65;
                mixColor(col, i3, primary, accent, u, 1.1);
                meta[i3] = 0.85 + u * 0.6;
                meta[i3 + 1] = u;
                meta[i3 + 2] = 1;
            }
        }
    } else if (id === 16) {
        // 16: Autonomous Technosphere — Self-assembling hexagonal planetary crust & orbital power swarms
        for (let k = 0; k < 10; k++) {
            const a = (k / 10) * Math.PI * 2;
            clusterCenters.push([Math.cos(a) * 2.2, -0.4 + (k % 2) * 0.8, Math.sin(a) * 2.2]);
        }
        const domes: Array<[number, number, number]> = [];
        for (let q = -3; q <= 3; q++) {
            for (let r = -3; r <= 3; r++) {
                if (Math.abs(q + r) <= 3) {
                    const x = (q + r * 0.5) * 0.95;
                    const z = r * 0.82;
                    const y = -1.25 + Math.sqrt(Math.max(0, 12 - x * x - z * z)) * 0.35;
                    domes.push([x, y, z]);
                }
            }
        }
        for (let i = 0; i < domes.length; i++) {
            for (let j = i + 1; j < domes.length && lineCursor < FILAMENT_SEGMENTS; j++) {
                const A = domes[i], B = domes[j];
                if (Math.hypot(A[0] - B[0], A[2] - B[2]) < 1.1) {
                    setLine(linePos, lineCol, lineCursor++, A[0], A[1], A[2], B[0], B[1], B[2], primary, secondary, 0.85);
                }
            }
        }
        for (let i = 0; i < PARTICLE_COUNT; i++) {
            const i3 = i * 3;
            if (i < PARTICLE_COUNT * 0.68) {
                const d = domes[i % domes.length];
                const a = Math.floor(rand() * 6) * (Math.PI / 3) + rand() * 0.2;
                const rad = rand() * 0.44;
                pos[i3] = d[0] + Math.cos(a) * rad;
                pos[i3 + 1] = d[1] + (0.44 - rad) * 0.35;
                pos[i3 + 2] = d[2] + Math.sin(a) * rad;
                mixColor(col, i3, primary, accent, 1 - rad / 0.44, 1.25);
                meta[i3] = 0.9 + rand() * 0.6;
                meta[i3 + 1] = rand();
                meta[i3 + 2] = 0;
            } else {
                // Autonomous drone & orbital power-beam arcs above the grid
                const dA = domes[i % domes.length];
                const dB = domes[(i * 5 + 7) % domes.length];
                const u = rand();
                pos[i3] = dA[0] + (dB[0] - dA[0]) * u;
                pos[i3 + 1] = dA[1] + (dB[1] - dA[1]) * u + Math.sin(u * Math.PI) * 1.45;
                pos[i3 + 2] = dA[2] + (dB[2] - dA[2]) * u;
                mixColor(col, i3, secondary, accent, Math.sin(u * Math.PI), 1.35);
                meta[i3] = 1.0;
                meta[i3 + 1] = u;
                meta[i3 + 2] = 1;
            }
        }
    } else if (id === 17) {
        // 17: Stellar / Dyson Compute — Blazing central fusion star + 6 nested Matrioshka collector rings
        const rings = 6;
        for (let r = 0; r < rings; r++) {
            const rad = 1.45 + r * 0.38;
            const tiltX = (r * 0.52) - 1.1;
            const tiltZ = r * 0.68;
            clusterCenters.push([Math.cos(r) * rad, Math.sin(tiltX) * rad * 0.5, Math.sin(r) * rad]);
            let prev: [number, number, number] | null = null;
            for (let s = 0; s <= 120 && lineCursor < FILAMENT_SEGMENTS; s++) {
                const a = (s / 120) * Math.PI * 2;
                let x = Math.cos(a) * rad;
                let y = 0;
                let z = Math.sin(a) * rad;
                const y1 = y * Math.cos(tiltX) - z * Math.sin(tiltX);
                const z1 = y * Math.sin(tiltX) + z * Math.cos(tiltX);
                const x2 = x * Math.cos(tiltZ) - y1 * Math.sin(tiltZ);
                const y2 = x * Math.sin(tiltZ) + y1 * Math.cos(tiltZ);
                if (prev) setLine(linePos, lineCol, lineCursor++, prev[0], prev[1], prev[2], x2, y2, z1, primary, secondary, 0.72);
                prev = [x2, y2, z1];
            }
        }
        for (let i = 0; i < PARTICLE_COUNT; i++) {
            const i3 = i * 3;
            if (i < PARTICLE_COUNT * 0.26) {
                // Radiant central star
                const r = Math.pow(rand(), 1.4) * 0.82;
                const u = rand() * Math.PI * 2;
                const v = Math.acos(2 * rand() - 1);
                pos[i3] = r * Math.sin(v) * Math.cos(u);
                pos[i3 + 1] = r * Math.sin(v) * Math.sin(u);
                pos[i3 + 2] = r * Math.cos(v);
                mixColor(col, i3, primary, accent, 1 - r / 0.85, 1.75);
                meta[i3] = 1.35 + (0.85 - r);
                meta[i3 + 1] = rand();
                meta[i3 + 2] = 0;
            } else {
                // Orbiting Matrioshka collector swarm nodes
                const rIdx = i % rings;
                const rad = 1.45 + rIdx * 0.38;
                const tiltX = (rIdx * 0.52) - 1.1;
                const tiltZ = rIdx * 0.68;
                const a = rand() * Math.PI * 2;
                const band = (rand() - 0.5) * 0.18;
                const x = Math.cos(a) * rad;
                const y = band;
                const z = Math.sin(a) * rad;
                const y1 = y * Math.cos(tiltX) - z * Math.sin(tiltX);
                const z1 = y * Math.sin(tiltX) + z * Math.cos(tiltX);
                const x2 = x * Math.cos(tiltZ) - y1 * Math.sin(tiltZ);
                const y2 = x * Math.sin(tiltZ) + y1 * Math.cos(tiltZ);
                pos[i3] = x2;
                pos[i3 + 1] = y2;
                pos[i3 + 2] = z1;
                mixColor(col, i3, primary, secondary, rIdx / (rings - 1), 1.25);
                meta[i3] = 0.9 + rand() * 0.7;
                meta[i3 + 1] = a / (Math.PI * 2);
                meta[i3 + 2] = 1;
            }
        }
    } else {
        // 18: Reversible / Omega Mind — 4D Projected Tesseract Hypercube Lattice around a Black-Hole Photon Ring
        const verts4D: Array<[number, number, number]> = [];
        for (let mask = 0; mask < 16; mask++) {
            const x = mask & 1 ? 1 : -1;
            const y = mask & 2 ? 1 : -1;
            const z = mask & 4 ? 1 : -1;
            const w = mask & 8 ? 1 : -1;
            const scale = w > 0 ? 2.45 : 1.18;
            const pt: [number, number, number] = [x * scale, y * scale, z * scale];
            verts4D.push(pt);
            if (w > 0) clusterCenters.push(pt);
        }
        const edges: Array<[number, number]> = [];
        for (let a = 0; a < 16; a++) {
            for (let bit = 0; bit < 4; bit++) {
                const b = a ^ (1 << bit);
                if (a < b) {
                    edges.push([a, b]);
                    const A = verts4D[a], B = verts4D[b];
                    setLine(linePos, lineCol, lineCursor++, A[0], A[1], A[2], B[0], B[1], B[2], primary, accent, 1.25);
                }
            }
        }
        for (let i = 0; i < PARTICLE_COUNT; i++) {
            const i3 = i * 3;
            if (i < PARTICLE_COUNT * 0.68) {
                // Lossless reversible hypercube crystal beams
                const [ea, eb] = edges[i % edges.length];
                const A = verts4D[ea], B = verts4D[eb];
                const u = rand();
                pos[i3] = A[0] + (B[0] - A[0]) * u + gauss() * 0.035;
                pos[i3 + 1] = A[1] + (B[1] - A[1]) * u + gauss() * 0.035;
                pos[i3 + 2] = A[2] + (B[2] - A[2]) * u + gauss() * 0.035;
                mixColor(col, i3, primary, accent, Math.abs(u - 0.5) * 1.8, 1.35);
                meta[i3] = 0.95 + rand() * 0.7;
                meta[i3 + 1] = u;
                meta[i3 + 2] = 0;
            } else {
                // Hawking-gradient accretion photon ring surrounding quiet dark horizon core
                const a = rand() * Math.PI * 2;
                const r = 0.72 + Math.pow(rand(), 2) * 0.35;
                pos[i3] = Math.cos(a) * r;
                pos[i3 + 1] = gauss() * 0.04;
                pos[i3 + 2] = Math.sin(a) * r;
                mixColor(col, i3, primary, [1, 1, 1], 0.85, 1.65);
                meta[i3] = 1.15;
                meta[i3 + 1] = a / (Math.PI * 2);
                meta[i3 + 2] = 1;
            }
        }
    }

    // Fallback safety if clusterCenters was sparse
    if (clusterCenters.length === 0) {
        clusterCenters.push([0, 0, 0]);
    }

    // Assign every particle a deterministic sub-cluster anchor inside THIS rung
    // so when morphing from (Rung - 1) -> (THIS Rung), copies of (Rung - 1) visibly condense at these centers!
    const blockSize = Math.max(1, Math.floor(PARTICLE_COUNT / clusterCenters.length));
    for (let i = 0; i < PARTICLE_COUNT; i++) {
        const c = clusterCenters[Math.min(clusterCenters.length - 1, Math.floor(i / blockSize))];
        const i3 = i * 3;
        anchors[i3] = c[0];
        anchors[i3 + 1] = c[1];
        anchors[i3 + 2] = c[2];
    }

    return {
        rungId: id,
        posAttr: new THREE.BufferAttribute(pos, 3),
        colAttr: new THREE.BufferAttribute(col, 3),
        metaAttr: new THREE.BufferAttribute(meta, 3),
        anchorAttr: new THREE.BufferAttribute(anchors, 3),
        linePosAttr: new THREE.BufferAttribute(linePos, 3),
        lineColAttr: new THREE.BufferAttribute(lineCol, 3),
    };
}
