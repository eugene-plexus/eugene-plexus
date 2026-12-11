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

/** Deterministic PRNG for repeatable clouds and macromolecular crowding */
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

let cachedSoftDot: THREE.CanvasTexture | null = null;
function getSoftDotTexture(): THREE.CanvasTexture {
    if (cachedSoftDot) return cachedSoftDot;
    const c = document.createElement('canvas');
    c.width = 32;
    c.height = 32;
    const g = c.getContext('2d')!;
    const grad = g.createRadialGradient(16, 16, 0, 16, 16, 16);
    grad.addColorStop(0, 'rgba(255,255,255,1)');
    grad.addColorStop(0.4, 'rgba(255,255,255,0.65)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 32, 32);
    cachedSoftDot = new THREE.CanvasTexture(c);
    return cachedSoftDot;
}

/** Build solid 3D diorama for early layers (-1 .. 8) */
export function buildEarlyDiorama(rungId: number): StageDiorama {
    const group = new THREE.Group();
    const tmpV = new THREE.Vector3();

    if (rungId === -1) {
        // -1: Planck Foam / "It from Bit" — 3D lattice of octahedral qubit crystals + quantum jitter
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
        // 0: Quantum Strings — Three matte-iridescent 3D closed Torus-Knot filaments vibrating at high frequency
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
        meshes[0].add(stringAnchor);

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
        // 1: Quantum Fields — TWO parallel translucent undulating 3D fields (bottom + top)
        //    with quantum excitation particles flowing rapidly back and forth between them!
        const segs = 44;

        const buildFieldLayer = (yPos: number, surfColor: number, wireColor: number) => {
            const geom = new THREE.PlaneGeometry(6.8, 6.8, segs, segs);
            geom.rotateX(-Math.PI * 0.48);
            const base = Float32Array.from(geom.attributes.position.array as Float32Array);

            const surfMat = new THREE.MeshStandardMaterial({
                color: surfColor,
                emissive: surfColor,
                emissiveIntensity: 0.35,
                roughness: 0.72,
                metalness: 0.05,
                side: THREE.DoubleSide,
                transparent: true,
                opacity: 0.22,
                depthWrite: false,
            });
            surfMat.userData.keepDepthWriteOff = true;
            const surf = new THREE.Mesh(geom, surfMat);
            surf.position.y = yPos;
            group.add(surf);

            const wireMat = new THREE.MeshBasicMaterial({
                color: wireColor,
                wireframe: true,
                transparent: true,
                opacity: 0.17,
                depthWrite: false,
            });
            wireMat.userData.keepDepthWriteOff = true;
            const wire = new THREE.Mesh(geom, wireMat);
            wire.position.y = yPos;
            group.add(wire);

            return { geom, base, yPos };
        };

        const bottomField = buildFieldLayer(-1.25, 0x1e88e5, 0x5cd8ff);
        const topField = buildFieldLayer(1.25, 0x7c4dff, 0xc490ff);

        // 52 excitation particles streaming between the bottom field and the top field!
        const flowCount = 52;
        const orbGeom = new THREE.SphereGeometry(0.095, 16, 16);
        const upMat = createBioSolidMaterial(0x62e8ff, 0x1ea4dd, 0.9);
        const downMat = createBioSolidMaterial(0xff7eb6, 0xb82568, 0.9);

        const movers: Array<{
            m: THREE.Mesh;
            x: number;
            z: number;
            speed: number;
            phase: number;
            upward: boolean;
            seed: number;
        }> = [];

        const rand = mulberry32(91011);
        for (let i = 0; i < flowCount; i++) {
            const upward = i % 2 === 0;
            const m = new THREE.Mesh(orbGeom, upward ? upMat : downMat);
            const ang = rand() * Math.PI * 2;
            const rad = Math.sqrt(rand()) * 2.85;
            group.add(m);
            movers.push({
                m,
                x: Math.cos(ang) * rad,
                z: Math.sin(ang) * rad,
                speed: 0.65 + rand() * 0.75,
                phase: rand(),
                upward,
                seed: i + 1,
            });
        }

        const evalWave = (bx: number, bz: number, t: number, isTop: boolean) => {
            const r = Math.hypot(bx, bz);
            return isTop
                ? 0.28 * Math.cos(bx * 1.4 - t * 2.4) * Math.sin(bz * 1.4 + t * 2.0) + 0.18 * Math.cos(r * 2.3 - t * 3.1)
                : 0.28 * Math.sin(bx * 1.4 + t * 2.3) * Math.cos(bz * 1.4 - t * 1.9) + 0.18 * Math.sin(r * 2.3 - t * 2.9);
        };

        const fieldAnchor = new THREE.Object3D();
        fieldAnchor.position.set(0.55, -0.15, 0.45);
        group.add(fieldAnchor);

        return {
            group,
            anchorObject: fieldAnchor,
            anchorScale: 0.15,
            update(t) {
                for (const [idx, layer] of [bottomField, topField].entries()) {
                    const isTop = idx === 1;
                    const posAttr = layer.geom.attributes.position as THREE.BufferAttribute;
                    const arr = posAttr.array as Float32Array;
                    for (let i = 0; i < posAttr.count; i++) {
                        const bx = layer.base[i * 3];
                        const by = layer.base[i * 3 + 1];
                        const bz = layer.base[i * 3 + 2];
                        arr[i * 3 + 1] = by + evalWave(bx, bz, t, isTop);
                    }
                    posAttr.needsUpdate = true;
                    layer.geom.computeVertexNormals();
                }

                for (const mv of movers) {
                    const u = (t * mv.speed + mv.phase) % 1;
                    const yBot = bottomField.yPos + evalWave(mv.x, mv.z, t, false);
                    const yTop = topField.yPos + evalWave(mv.x, mv.z, t, true);
                    const y = mv.upward ? yBot + (yTop - yBot) * u : yTop + (yBot - yTop) * u;

                    brownianOffset(t, mv.seed, 2.8, 0.14 * Math.sin(u * Math.PI), tmpV);
                    mv.m.position.set(mv.x + tmpV.x, y + tmpV.y * 0.35, mv.z + tmpV.z);
                    // Swell smoothly as particle emerges from one field and merges into the other
                    const s = Math.max(0.01, Math.sin(u * Math.PI) * 1.25);
                    mv.m.scale.setScalar(s);
                }
            },
        };
    }

    if (rungId === 2) {
        // 2: Quarks & Electrons — Three solid velvety QCD Quark spheres with FAST Brownian motion
        //    + zipping electrons + rapid virtual vacuum sparks firing in/out!
        const quarkSpecs = [
            { pos: new THREE.Vector3(0, 1.18, 0.15), core: 0xff477e, rim: 0xff9ebb },
            { pos: new THREE.Vector3(-1.16, -0.74, -0.18), core: 0x1ed994, rim: 0x9effd6 },
            { pos: new THREE.Vector3(1.16, -0.74, 0.18), core: 0x2ea8ff, rim: 0x9ee0ff },
        ];
        const quarkGeom = new THREE.SphereGeometry(0.62, 42, 42);
        const quarkMeshes: Array<{ mesh: THREE.Mesh; halo: THREE.Mesh; base: THREE.Vector3; mat: THREE.ShaderMaterial; seed: number }> = [];

        quarkSpecs.forEach((qs, idx) => {
            const mat = createPlasmaOrbMaterial(qs.core, qs.rim);
            const mesh = new THREE.Mesh(quarkGeom, mat);
            mesh.position.copy(qs.pos);
            group.add(mesh);

            const haloMat = createFresnelShellMaterial(qs.core, 2.2, 0.03, 0.48);
            haloMat.userData.keepDepthWriteOff = true;
            const halo = new THREE.Mesh(new THREE.SphereGeometry(0.79, 28, 28), haloMat);
            halo.position.copy(qs.pos);
            group.add(halo);

            quarkMeshes.push({ mesh, halo, base: qs.pos.clone(), mat, seed: idx + 11 });
        });

        // Fast-zipping electrons with quantum jitter
        const electronOrbits: Array<{ electron: THREE.Mesh; speed: number; radius: number; seed: number }> = [];
        const eGeom = new THREE.SphereGeometry(0.15, 18, 18);
        const eMat = createBioSolidMaterial(0xe8f9ff, 0x58ccff, 1.15);
        const ringMat = createBioSolidMaterial(0x3a88cc, 0x154477, 0.35);
        ringMat.opacity = 0.24;
        ringMat.userData.keepDepthWriteOff = true;

        for (let i = 0; i < 3; i++) {
            const orbitGroup = new THREE.Group();
            orbitGroup.rotation.set(0.55 + i * 0.85, i * 1.05, i * 0.45);
            const radius = 2.52 + (i % 2) * 0.24;
            orbitGroup.add(new THREE.Mesh(new THREE.TorusGeometry(radius, 0.014, 10, 84), ringMat));

            const electron = new THREE.Mesh(eGeom, eMat);
            orbitGroup.add(electron);
            group.add(orbitGroup);
            electronOrbits.push({ electron, speed: 5.4 + i * 1.1, radius, seed: i + 30 });
        }

        // Rapid virtual vacuum sparks crackling in and out of existence around the quarks
        const sparkCount = 46;
        const sparkGeom = new THREE.SphereGeometry(0.08, 10, 10);
        const sparkMat = createBioSolidMaterial(0x9ee8ff, 0x44bbff, 0.95);
        const sparks: Array<{ m: THREE.Mesh; base: THREE.Vector3; speed: number; offset: number; seed: number }> = [];
        const rand = mulberry32(22022);
        for (let s = 0; s < sparkCount; s++) {
            const u = rand() * Math.PI * 2;
            const v = Math.acos(2 * rand() - 1);
            const r = 1.65 + rand() * 1.75;
            const m = new THREE.Mesh(sparkGeom, sparkMat);
            const p = new THREE.Vector3(
                r * Math.sin(v) * Math.cos(u),
                r * Math.sin(v) * Math.sin(u),
                r * Math.cos(v),
            );
            m.position.copy(p);
            group.add(m);
            sparks.push({ m, base: p, speed: 2.8 + rand() * 2.5, offset: rand() * Math.PI * 2, seed: s + 50 });
        }

        return {
            group,
            // Stage 1's Quantum Fields condense straight into the top Red Quark orb!
            anchorObject: quarkMeshes[0].mesh,
            anchorScale: 0.18,
            update(t) {
                quarkMeshes.forEach((q) => {
                    q.mat.uniforms.uTime.value = t * 1.6 + q.seed;
                    brownianOffset(t, q.seed, 2.7, 0.22, tmpV);
                    q.mesh.position.copy(q.base).add(tmpV);
                    q.halo.position.copy(q.mesh.position);
                });
                electronOrbits.forEach((eo) => {
                    const a = t * eo.speed + eo.seed;
                    brownianOffset(t, eo.seed, 3.2, 0.09, tmpV);
                    eo.electron.position.set(
                        Math.cos(a) * eo.radius + tmpV.x,
                        Math.sin(a) * eo.radius + tmpV.y,
                        tmpV.z,
                    );
                });
                sparks.forEach((sp) => {
                    const wave = Math.sin(t * sp.speed * 3.0 + sp.offset);
                    const pop = Math.max(0.001, wave > 0.2 ? (wave - 0.2) / 0.8 : 0.001);
                    sp.m.scale.setScalar(pop);
                    brownianOffset(t, sp.seed, 3.4, 0.14, tmpV);
                    sp.m.position.copy(sp.base).add(tmpV);
                });
            },
        };
    }

    if (rungId === 3) {
        // 3: Protons & Neutrons — 3 solid Quarks violently tugging & jittering with fast Brownian motion
        //    inside the translucent Proton shell while Y-shaped Gluon tubes stretch live!
        const hadronShellMat = createFresnelShellMaterial(0x4cc3ff, 2.1, 0.06, 0.72);
        hadronShellMat.userData.keepDepthWriteOff = true;
        const hadronShell = new THREE.Mesh(new THREE.SphereGeometry(2.28, 56, 56), hadronShellMat);
        group.add(hadronShell);

        const quarkSpecs = [
            { pos: new THREE.Vector3(0, 1.12, 0.12), core: 0xff477e, rim: 0xff9ebb },
            { pos: new THREE.Vector3(-1.06, -0.68, -0.16), core: 0x1ed994, rim: 0x9effd6 },
            { pos: new THREE.Vector3(1.06, -0.68, 0.16), core: 0x2ea8ff, rim: 0x9ee0ff },
        ];
        const qGeom = new THREE.SphereGeometry(0.48, 36, 36);
        const gluonMat = createBioSolidMaterial(0xffe999, 0xff9d2e, 0.88);
        const junctionCore = new THREE.Mesh(new THREE.SphereGeometry(0.21, 20, 20), gluonMat);
        group.add(junctionCore);

        const perimeterMat = createBioSolidMaterial(0x7be0ff, 0x2288dd, 0.62);
        const qItems: Array<{
            mesh: THREE.Mesh;
            yTube: THREE.Mesh;
            edgeTube: THREE.Mesh;
            base: THREE.Vector3;
            mat: THREE.ShaderMaterial;
            seed: number;
        }> = [];

        quarkSpecs.forEach((qs, idx) => {
            const mat = createPlasmaOrbMaterial(qs.core, qs.rim);
            const mesh = new THREE.Mesh(qGeom, mat);
            mesh.position.copy(qs.pos);
            group.add(mesh);

            const yTube = createBondCylinder(new THREE.Vector3(0, 0, 0), qs.pos, 0.1, gluonMat, 14);
            group.add(yTube);

            const nextPos = quarkSpecs[(idx + 1) % 3].pos;
            const edgeTube = createBondCylinder(qs.pos, nextPos, 0.048, perimeterMat, 10);
            group.add(edgeTube);

            qItems.push({ mesh, yTube, edgeTube, base: qs.pos.clone(), mat, seed: idx + 21 });
        });

        // Boiling sea-quark / virtual gluon micro-sparks darting inside the proton bag
        const seaGeom = new THREE.SphereGeometry(0.065, 10, 10);
        const seaMat = createBioSolidMaterial(0xfff0b8, 0xffaa33, 0.85);
        const seaSparks: Array<{ m: THREE.Mesh; base: THREE.Vector3; seed: number }> = [];
        const rand = mulberry32(33033);
        for (let i = 0; i < 24; i++) {
            const u = rand() * Math.PI * 2;
            const v = Math.acos(2 * rand() - 1);
            const r = 0.45 + rand() * 1.45;
            const p = new THREE.Vector3(r * Math.sin(v) * Math.cos(u), r * Math.sin(v) * Math.sin(u), r * Math.cos(v));
            const m = new THREE.Mesh(seaGeom, seaMat);
            m.position.copy(p);
            group.add(m);
            seaSparks.push({ m, base: p, seed: i + 80 });
        }

        const juncPos = new THREE.Vector3();
        return {
            group,
            // Stage 2's 3 Quarks lock directly onto the 3 confined Quarks of the Proton!
            anchorObject: group,
            anchorScale: 0.9,
            update(t) {
                brownianOffset(t, 99, 3.0, 0.12, juncPos);
                junctionCore.position.copy(juncPos);

                qItems.forEach((q) => {
                    q.mat.uniforms.uTime.value = t * 1.8 + q.seed;
                    brownianOffset(t, q.seed, 2.9, 0.24, tmpV);
                    q.mesh.position.copy(q.base).add(tmpV);
                    updateBondCylinder(q.yTube, juncPos, q.mesh.position);
                });
                for (let i = 0; i < 3; i++) {
                    updateBondCylinder(qItems[i].edgeTube, qItems[i].mesh.position, qItems[(i + 1) % 3].mesh.position);
                }
                seaSparks.forEach((sp) => {
                    brownianOffset(t, sp.seed, 3.6, 0.28, tmpV);
                    sp.m.position.copy(sp.base).add(tmpV);
                });
                brownianOffset(t, 77, 2.0, 0.04, tmpV);
                hadronShell.position.copy(tmpV);
            },
        };
    }

    if (rungId === 4) {
        // 4: Atoms — Solid Red/Blue Proton & Neutron Nucleus vibrating with fast Brownian motion,
        //    surrounded by FAST-SPINNING v1 Particle Electron Clouds (no solid clouds or point electrons!)
        const nucleusGroup = new THREE.Group();
        const protonMat = createBioSolidMaterial(0xff5268, 0x881122, 0.45);
        const neutronMat = createBioSolidMaterial(0x3b8eff, 0x103377, 0.42);
        const nucleonGeom = new THREE.SphereGeometry(0.28, 24, 24);

        const offsets: Array<[number, number, number]> = [
            [0.28, 0.22, 0.2], [-0.24, -0.18, 0.1], [0.2, -0.2, -0.12], [-0.2, 0.2, -0.12],
            [0, 0.31, -0.16], [0, -0.31, 0.16], [0.31, 0, 0.16], [-0.31, 0, -0.16],
            [0.13, 0.11, 0.31], [-0.13, -0.11, -0.31], [-0.14, 0.14, 0.27], [0.14, -0.14, -0.27],
        ];
        const nucleons: Array<{ m: THREE.Mesh; base: THREE.Vector3; seed: number }> = [];
        offsets.forEach(([x, y, z], idx) => {
            const m = new THREE.Mesh(nucleonGeom, idx % 2 === 0 ? protonMat : neutronMat);
            const base = new THREE.Vector3(x, y, z);
            m.position.copy(base);
            nucleusGroup.add(m);
            nucleons.push({ m, base, seed: idx + 1 });
        });
        group.add(nucleusGroup);

        // Fast-spinning v1 Particle Electron Clouds (3 tilted high-speed quantum probability shells!)
        const rand = mulberry32(44044);
        const cloudShells: Array<{ points: THREE.Points; speedX: number; speedY: number; speedZ: number }> = [];
        const shellColors = [
            new THREE.Color(0x56c4ff),
            new THREE.Color(0x8be4ff),
            new THREE.Color(0x6b8cff),
        ];

        for (let sh = 0; sh < 3; sh++) {
            const count = 4200;
            const posArr = new Float32Array(count * 3);
            const colArr = new Float32Array(count * 3);
            const baseCol = shellColors[sh];

            for (let i = 0; i < count; i++) {
                const u = rand() * Math.PI * 2;
                const v = Math.acos(2 * rand() - 1);
                const cosV = Math.cos(v);
                // Quantum 2p / hybrid orbital density band: concentrated on tilted shells & lobes
                const bandR =
                    sh === 0
                        ? 1.35 + (rand() - 0.5) * 0.42
                        : (1.75 + Math.pow(rand(), 0.75) * 1.25) * (0.42 + 0.68 * Math.abs(cosV));
                const x = bandR * Math.sin(v) * Math.cos(u);
                const y = bandR * Math.sin(v) * Math.sin(u) * (sh === 0 ? 0.85 : 0.58);
                const z = bandR * cosV;

                posArr[i * 3] = x;
                posArr[i * 3 + 1] = y;
                posArr[i * 3 + 2] = z;

                const bright = 0.72 + 0.45 * rand();
                colArr[i * 3] = baseCol.r * bright;
                colArr[i * 3 + 1] = baseCol.g * bright;
                colArr[i * 3 + 2] = baseCol.b * bright;
            }

            const cGeom = new THREE.BufferGeometry();
            cGeom.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
            cGeom.setAttribute('color', new THREE.BufferAttribute(colArr, 3));

            const cMat = new THREE.PointsMaterial({
                size: 0.085,
                map: getSoftDotTexture(),
                vertexColors: true,
                transparent: true,
                opacity: 0.72,
                depthWrite: false,
                blending: THREE.AdditiveBlending,
            });
            cMat.userData.baseOpacity = 0.72;

            const cloud = new THREE.Points(cGeom, cMat);
            cloud.rotation.set(sh * 1.05, sh * 0.75, sh * 0.52);
            group.add(cloud);
            cloudShells.push({
                points: cloud,
                speedX: (sh === 1 ? -1 : 1) * (2.6 + sh * 0.9),
                speedY: 4.2 + sh * 1.1,
                speedZ: (sh % 2 === 0 ? 1 : -1) * (1.9 + sh * 0.7),
            });
        }

        return {
            group,
            // Stage 3's Proton physically shrinks and flies into Red Proton #0 inside the Atomic Nucleus!
            anchorObject: nucleons[0].m,
            anchorScale: 0.14,
            update(t) {
                // Fast nuclear jitter on the nucleus & each individual proton/neutron
                brownianOffset(t, 301, 2.8, 0.06, tmpV);
                nucleusGroup.position.copy(tmpV);
                nucleusGroup.rotation.y = t * 1.1;
                nucleusGroup.rotation.x = t * 0.7;

                for (const n of nucleons) {
                    brownianOffset(t, n.seed, 3.5, 0.052, tmpV);
                    n.m.position.copy(n.base).add(tmpV);
                }

                // High-velocity spinning electron probability clouds!
                for (const cs of cloudShells) {
                    cs.points.rotation.x = t * cs.speedX;
                    cs.points.rotation.y = t * cs.speedY;
                    cs.points.rotation.z = t * cs.speedZ;
                }
            },
        };
    }

    if (rungId === 5) {
        // 5: Molecules — Same beloved 3D ball-and-stick model (velvety matte, no Phong glare) + FAST thermal Brownian motion!
        const matCarbon = createBioSolidMaterial(0x2d3b4e, 0x0d1826, 0.25);
        const matOxygen = createBioSolidMaterial(0xff4d5e, 0x66111a, 0.35);
        const matNitrogen = createBioSolidMaterial(0x3a86ff, 0x102e66, 0.35);
        const matHydrogen = createBioSolidMaterial(0xeef5ff, 0x335577, 0.25);
        const matBond = createBioSolidMaterial(0x9fb4cc, 0x223344, 0.2);

        const sheathMat = createFresnelShellMaterial(0x56c4ff, 2.3, 0.02, 0.28);
        sheathMat.userData.keepDepthWriteOff = true;

        const atoms: Array<{
            base: THREE.Vector3;
            cur: THREE.Vector3;
            mesh: THREE.Mesh;
            sheath: THREE.Mesh;
            seed: number;
        }> = [];
        const bondLinks: Array<{ mesh: THREE.Mesh; ia: number; ib: number; offset?: THREE.Vector3 }> = [];

        const molInner = new THREE.Group();
        molInner.scale.setScalar(0.8);
        group.add(molInner);

        const addAtom = (pos: THREE.Vector3, r: number, mat: THREE.Material) => {
            const mesh = new THREE.Mesh(new THREE.SphereGeometry(r, 28, 28), mat);
            mesh.position.copy(pos);
            const sheath = new THREE.Mesh(new THREE.SphereGeometry(r * 1.36, 18, 18), sheathMat);
            sheath.position.copy(pos);
            molInner.add(mesh, sheath);
            const idx = atoms.length;
            atoms.push({ base: pos.clone(), cur: pos.clone(), mesh, sheath, seed: idx + 1 });
            return idx;
        };

        for (let k = 0; k < 6; k++) {
            const a = (k / 6) * Math.PI * 2;
            const z = (k % 2 === 0 ? 1 : -1) * 0.24;
            addAtom(new THREE.Vector3(Math.cos(a) * 1.35, Math.sin(a) * 1.35, z), 0.44, k === 1 ? matNitrogen : matCarbon);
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
            const bMesh = createBondCylinder(atoms[k].base, outerPos, 0.095, matBond);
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
                const m1 = createBondCylinder(atoms[k].base.clone().add(off1), atoms[ib].base.clone().add(off1), 0.072, matBond);
                const m2 = createBondCylinder(atoms[k].base.clone().add(off2), atoms[ib].base.clone().add(off2), 0.072, matBond);
                molInner.add(m1, m2);
                bondLinks.push({ mesh: m1, ia: k, ib, offset: off1 }, { mesh: m2, ia: k, ib, offset: off2 });
            } else {
                const m = createBondCylinder(atoms[k].base, atoms[ib].base, 0.105, matBond);
                molInner.add(m);
                bondLinks.push({ mesh: m, ia: k, ib });
            }
        }

        const p1 = new THREE.Vector3();
        const p2 = new THREE.Vector3();

        return {
            group,
            // Stage 4's Atom shrinks and takes its exact seat as Carbon Atom #0 in the Molecule ring!
            anchorObject: atoms[0].mesh,
            anchorScale: 0.19,
            update(t) {
                // Whole-molecule thermal Brownian jostling
                brownianOffset(t, 501, 2.5, 0.11, tmpV);
                molInner.position.copy(tmpV);
                molInner.rotation.z = tmpV.x * 0.45;

                // Per-atom high-frequency thermal bond vibration
                for (const at of atoms) {
                    brownianOffset(t, at.seed, 3.4, 0.068, tmpV);
                    at.cur.copy(at.base).add(tmpV);
                    at.mesh.position.copy(at.cur);
                    at.sheath.position.copy(at.cur);
                }
                for (const bl of bondLinks) {
                    p1.copy(atoms[bl.ia].cur);
                    p2.copy(atoms[bl.ib].cur);
                    if (bl.offset) {
                        p1.add(bl.offset);
                        p2.add(bl.offset);
                    }
                    updateBondCylinder(bl.mesh, p1, p2);
                }
            },
        };
    }

    if (rungId === 6) {
        // 6: Proteins & RNA/DNA — Solid Double Helix + Folded Protein Ribbon with FAST thermal Brownian motion!
        const helixGroup = new THREE.Group();
        const turns = 2.0;
        const height = 5.1;
        const radius = 1.08;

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
        helixGroup.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts1), 96, 0.11, 14, false), bbMat1));
        helixGroup.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts2), 96, 0.11, 14, false), bbMat2));

        const baseMats = [
            createBioSolidMaterial(0xffbe3b, 0x664400, 0.35),
            createBioSolidMaterial(0xff5d73, 0x661122, 0.35),
            createBioSolidMaterial(0x48cae4, 0x114455, 0.35),
            createBioSolidMaterial(0x9d75ff, 0x331a66, 0.35),
        ];
        const beadGeom = new THREE.SphereGeometry(0.16, 16, 16);
        const jitterParts: Array<{ obj: THREE.Object3D; base: THREE.Vector3; seed: number; amp: number }> = [];

        let dnaAnchor: THREE.Object3D = helixGroup;
        const rungSteps = 18;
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
            helixGroup.add(r1, r2);
            if (r === 9) dnaAnchor = r1;
            jitterParts.push(
                { obj: r1, base: r1.position.clone(), seed: r * 4 + 1, amp: 0.042 },
                { obj: r2, base: r2.position.clone(), seed: r * 4 + 2, amp: 0.042 },
            );

            const b1 = new THREE.Mesh(beadGeom, bbMat1);
            b1.position.copy(p1);
            const b2 = new THREE.Mesh(beadGeom, bbMat2);
            b2.position.copy(p2);
            helixGroup.add(b1, b2);
            jitterParts.push(
                { obj: b1, base: p1.clone(), seed: r * 4 + 3, amp: 0.05 },
                { obj: b2, base: p2.clone(), seed: r * 4 + 4, amp: 0.05 },
            );
        }

        const protPts: THREE.Vector3[] = [];
        for (let i = 0; i <= 64; i++) {
            const t = (i / 64) * Math.PI * 2;
            const pr = 1.92 + 0.28 * Math.sin(t * 3);
            protPts.push(new THREE.Vector3(Math.cos(t * 1.5) * pr, Math.sin(t * 2) * 1.72, Math.sin(t * 1.5) * pr));
        }
        const protMat = createBioSolidMaterial(0xff9f43, 0x552800, 0.32);
        const protTube = new THREE.Mesh(
            new THREE.TubeGeometry(new THREE.CatmullRomCurve3(protPts, true), 110, 0.085, 12, true),
            protMat,
        );
        helixGroup.add(protTube);
        jitterParts.push({ obj: protTube, base: new THREE.Vector3(), seed: 777, amp: 0.06 });

        // Surrounding Brownian water/ion solvent molecules jostling around the DNA/protein
        const rand = mulberry32(66066);
        const solvGeom = new THREE.SphereGeometry(0.075, 10, 10);
        const solvMat = createBioSolidMaterial(0x64dfdf, 0x115566, 0.45);
        for (let s = 0; s < 32; s++) {
            const ang = rand() * Math.PI * 2;
            const rr = 1.35 + rand() * 1.25;
            const yy = (rand() - 0.5) * 4.4;
            const sm = new THREE.Mesh(solvGeom, solvMat);
            const sp = new THREE.Vector3(Math.cos(ang) * rr, yy, Math.sin(ang) * rr);
            sm.position.copy(sp);
            helixGroup.add(sm);
            jitterParts.push({ obj: sm, base: sp, seed: 900 + s, amp: 0.16 });
        }

        helixGroup.rotation.z = 0.26;
        group.add(helixGroup);

        return {
            group,
            // Stage 5's Molecule shrinks directly into Nucleotide Base #9 on the DNA Double Helix!
            anchorObject: dnaAnchor,
            anchorScale: 0.15,
            update(t) {
                helixGroup.rotation.y = t * 0.35;
                brownianOffset(t, 601, 2.6, 0.085, tmpV);
                helixGroup.position.copy(tmpV);

                for (const jp of jitterParts) {
                    brownianOffset(t, jp.seed, 3.2, jp.amp, tmpV);
                    jp.obj.position.copy(jp.base).add(tmpV);
                }
            },
        };
    }

    if (rungId === 7) {
        // 7: Organelles — Translucent Cutaway Organelle Workshop crowded with Multi-Sphere Molecular Clusters
        //    (ribosomes, enzyme barrels, and swarming ATP/substrate molecule triads) in FAST Brownian motion!
        const mitoGroup = new THREE.Group();
        mitoGroup.rotation.z = 0.16;

        // Translucent cutaway outer organelle boundary + soft folded cristae cradle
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

        // Build multi-sphere Macromolecular Clusters (globular enzyme / ribosome complexes made of clustered molecules!)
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

        // 16 large globular multi-molecule enzyme/ribosome clusters packed inside the organelle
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
            clusters.push({ grp: cGrp, base, seed: c + 1, amp: 0.13, rotSpeed: 1.8 + rand() * 2.0 });
        }

        // 34 small 3-atom metabolite / ATP molecule triads swarming rapidly between the enzyme clusters!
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
            // Stage 6's DNA & Protein takes its seat as Enzyme/Ribosome Cluster #8 inside the Organelle!
            anchorObject: clusters[8].grp,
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

    // 44 Surface receptor protein channels across the cell wall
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

    // Solid Violet Cell Nucleus + Bright Inner Nucleolus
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

    // 4 Layered Endoplasmic Reticulum cups + 5-stack Golden-Coral Golgi Apparatus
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

    // 16 Radiating Cytoskeletal Microtubule Highways + Cargo Vesicles actively zipping along them!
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

        // 2 motor-protein cargo vesicles per microtubule highway!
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

    // 16 Mitochondria + 22 Ribosome/Lysosome Complexes bustling in Brownian cytoplasmic motion!
    const miniMitoMat = createBioSolidMaterial(0xff9f43, 0x6e2f00, 0.45);
    const miniMitoGeom = new THREE.CapsuleGeometry(0.16, 0.32, 10, 14);
    const riboMat = createBioSolidMaterial(0x64dfdf, 0x125566, 0.45);
    const riboGeom = new THREE.DodecahedronGeometry(0.11, 0);

    const floaters: Array<{ m: THREE.Mesh; base: THREE.Vector3; seed: number; amp: number }> = [];
    for (let i = 0; i < 38; i++) {
        const isMito = i < 16;
        let p = new THREE.Vector3();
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

    // Dense 1,800-particle cytoplasmic metabolite cloud swirling inside the cell boundary!
    const cytoCount = 1800;
    const cytoPos = new Float32Array(cytoCount * 3);
    for (let i = 0; i < cytoCount; i++) {
        const u = rand() * Math.PI * 2;
        const v = Math.acos(2 * rand() - 1);
        const rr = Math.cbrt(rand()) * 2.42;
        cytoPos[i * 3] = rr * Math.sin(v) * Math.cos(u);
        cytoPos[i * 3 + 1] = rr * Math.sin(v) * Math.sin(u);
        cytoPos[i * 3 + 2] = rr * Math.cos(v);
    }
    const cytoGeom = new THREE.BufferGeometry();
    cytoGeom.setAttribute('position', new THREE.BufferAttribute(cytoPos, 3));
    const cytoMat = new THREE.PointsMaterial({
        color: 0x7bf5c8,
        size: 0.065,
        map: getSoftDotTexture(),
        transparent: true,
        opacity: 0.52,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
    });
    cytoMat.userData.baseOpacity = 0.52;
    const cytoCloud = new THREE.Points(cytoGeom, cytoMat);
    group.add(cytoCloud);

    return {
        group,
        // Stage 7's Organelle shrinks and glides straight into Mitochondrion #0 inside the Living Cell!
        anchorObject: floaters[0].m,
        anchorScale: 0.15,
        update(t) {
            const breathe = 1 + 0.02 * Math.sin(t * 2.2);
            cellMembrane.scale.set(breathe, 1 / Math.sqrt(breathe), breathe);
            cytoCloud.rotation.y = t * 0.25;
            cytoCloud.rotation.x = Math.sin(t * 1.4) * 0.08;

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
