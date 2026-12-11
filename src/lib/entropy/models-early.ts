import * as THREE from 'three';
import {
    createBioSolidMaterial,
    createBondCylinder,
    createFresnelShellMaterial,
    createHardwareMaterial,
    createPlasmaOrbMaterial,
    type StageDiorama,
} from './materials';

/** Build solid 3D diorama for early layers (-1 .. 8) */
export function buildEarlyDiorama(rungId: number): StageDiorama {
    const group = new THREE.Group();

    if (rungId === -1) {
        // -1: Planck Foam / "It from Bit" — 3D lattice of solid octahedral qubit crystals + tubular wormhole struts
        const nodeMat = createHardwareMaterial(0x8a6eff, 0.72, 0.16, 0x3b2288, 0.45);
        const accentMat = createHardwareMaterial(0x38e8ff, 0.65, 0.14, 0x117799, 0.55);
        const strutMat = createBioSolidMaterial(0x5a48cc, 0x224488, 0.35, 0.3);

        const nodes: Array<{ mesh: THREE.Mesh; base: THREE.Vector3; phase: number }> = [];
        const octGeom = new THREE.OctahedronGeometry(0.24, 0);

        for (let x = -1; x <= 1; x++) {
            for (let y = -1; y <= 1; y++) {
                for (let z = -1; z <= 1; z++) {
                    const pos = new THREE.Vector3(x * 1.32, y * 1.32, z * 1.32);
                    const isCorner = Math.abs(x) + Math.abs(y) + Math.abs(z) >= 2;
                    const m = new THREE.Mesh(octGeom, isCorner ? accentMat : nodeMat);
                    m.position.copy(pos);
                    group.add(m);
                    nodes.push({ mesh: m, base: pos.clone(), phase: (x * 3 + y * 5 + z * 7) * 0.6 });
                }
            }
        }
        for (let i = 0; i < nodes.length; i++) {
            for (let j = i + 1; j < nodes.length; j++) {
                if (nodes[i].base.distanceTo(nodes[j].base) < 1.4) {
                    group.add(createBondCylinder(nodes[i].base, nodes[j].base, 0.032, strutMat, 8));
                }
            }
        }
        const shell = new THREE.Mesh(
            new THREE.IcosahedronGeometry(3.05, 2),
            createFresnelShellMaterial(0x7c5cff, 2.6, 0.03, 0.5),
        );
        shell.material.userData.keepDepthWriteOff = true;
        group.add(shell);

        return {
            group,
            update(t) {
                for (const n of nodes) {
                    n.mesh.rotation.y = t * 1.1 + n.phase;
                    n.mesh.rotation.x = t * 0.7 - n.phase;
                    const s = 0.88 + 0.18 * Math.sin(t * 2.4 + n.phase);
                    n.mesh.scale.setScalar(s);
                }
            },
        };
    }

    if (rungId === 0) {
        // 0: Quantum Strings — Three sculptural, glossy 3D closed Torus-Knot filaments vibrating in harmonics
        const configs = [
            { p: 2, q: 3, R: 1.55, tube: 0.115, col: 0x9b72ff, em: 0x3b1b8c, rx: 0.25, ry: 0.1 },
            { p: 3, q: 5, R: 1.32, tube: 0.085, col: 0x2fe2ff, em: 0x0e5577, rx: -0.65, ry: 0.8 },
            { p: 1, q: 3, R: 1.85, tube: 0.07, col: 0xff85e4, em: 0x661a55, rx: 0.85, ry: -0.5 },
        ];
        const meshes: THREE.Mesh[] = [];
        configs.forEach((cfg) => {
            const geom = new THREE.TorusKnotGeometry(cfg.R, cfg.tube, 180, 22, cfg.p, cfg.q);
            const mat = createHardwareMaterial(cfg.col, 0.65, 0.16, cfg.em, 0.55);
            const m = new THREE.Mesh(geom, mat);
            m.rotation.set(cfg.rx, cfg.ry, 0);
            group.add(m);
            meshes.push(m);
        });
        return {
            group,
            update(t) {
                meshes.forEach((m, i) => {
                    m.rotation.z = t * (0.35 + i * 0.14) * (i % 2 === 0 ? 1 : -1);
                    const pulse = 1 + 0.045 * Math.sin(t * 3.5 + i * 2.0);
                    m.scale.set(pulse, 1 / pulse, pulse);
                });
            },
        };
    }

    if (rungId === 1) {
        // 1: Quantum Fields — Glossy undulating 3D wave-field surface + solid virtual particle pairs popping in/out!
        const segs = 48;
        const planeGeom = new THREE.PlaneGeometry(7.2, 7.2, segs, segs);
        planeGeom.rotateX(-Math.PI * 0.44);
        const basePos = Float32Array.from(planeGeom.attributes.position.array as Float32Array);

        const fieldMat = new THREE.MeshPhysicalMaterial({
            color: 0x1a78c2,
            emissive: 0x07264a,
            emissiveIntensity: 0.55,
            roughness: 0.18,
            metalness: 0.35,
            clearcoat: 0.85,
            side: THREE.DoubleSide,
            transparent: true,
            opacity: 0.86,
        });
        const fieldMesh = new THREE.Mesh(planeGeom, fieldMat);
        fieldMesh.position.y = -0.35;
        group.add(fieldMesh);

        // Subtle wireframe overlay on the wave sheet so the 3D field curvature reads instantly
        const wireMat = new THREE.MeshBasicMaterial({
            color: 0x62d8ff,
            wireframe: true,
            transparent: true,
            opacity: 0.18,
        });
        wireMat.userData.keepDepthWriteOff = true;
        const wireMesh = new THREE.Mesh(planeGeom, wireMat);
        wireMesh.position.y = -0.345;
        group.add(wireMesh);

        // Virtual particle-antiparticle solid spheres popping in and out of existence above the field
        const pairCount = 28;
        const orbGeom = new THREE.SphereGeometry(0.13, 18, 18);
        const matA = createBioSolidMaterial(0x66e6ff, 0x2299dd, 0.85, 0.15);
        const matB = createBioSolidMaterial(0xff6b9d, 0xaa2255, 0.85, 0.15);
        const virtualOrbs: Array<{ m: THREE.Mesh; x: number; z: number; phase: number; sign: number }> = [];

        for (let i = 0; i < pairCount; i++) {
            const ang = (i / pairCount) * Math.PI * 2 * 2.4;
            const rad = 0.5 + ((i * 7) % 19) * 0.14;
            const sign = i % 2 === 0 ? 1 : -1;
            const m = new THREE.Mesh(orbGeom, sign > 0 ? matA : matB);
            group.add(m);
            virtualOrbs.push({
                m,
                x: Math.cos(ang) * rad,
                z: Math.sin(ang) * rad,
                phase: (i / pairCount) * Math.PI * 2,
                sign,
            });
        }

        return {
            group,
            update(t) {
                const posAttr = planeGeom.attributes.position as THREE.BufferAttribute;
                const arr = posAttr.array as Float32Array;
                for (let i = 0; i < posAttr.count; i++) {
                    const bx = basePos[i * 3];
                    const by = basePos[i * 3 + 1];
                    const bz = basePos[i * 3 + 2];
                    const r = Math.hypot(bx, bz);
                    const wave =
                        0.34 * Math.sin(bx * 1.45 + t * 2.1) * Math.cos(bz * 1.45 - t * 1.7) +
                        0.22 * Math.sin(r * 2.4 - t * 2.8);
                    arr[i * 3 + 1] = by + wave;
                }
                posAttr.needsUpdate = true;
                planeGeom.computeVertexNormals();

                for (const vo of virtualOrbs) {
                    // Lifecycle 0..1: pops out of vacuum, arcs slightly, pops back to 0!
                    const cycle = (t * 0.75 + vo.phase) % 1;
                    const pop = Math.sin(cycle * Math.PI);
                    const scale = Math.max(0.001, Math.pow(pop, 0.75));
                    vo.m.scale.setScalar(scale);
                    vo.m.position.set(
                        vo.x + vo.sign * Math.sin(cycle * Math.PI) * 0.35,
                        -0.15 + pop * 1.35 * (vo.sign > 0 ? 1 : 0.65),
                        vo.z,
                    );
                }
            },
        };
    }

    if (rungId === 2) {
        // 2: Quarks & Electrons — Three large, solid, glowing QCD Quark spheres + streaking solid Electrons
        //    + virtual vacuum particles firing in and out of existence around them!
        const quarkSpecs = [
            { pos: new THREE.Vector3(0, 1.25, 0.15), core: 0xff477e, rim: 0xffb3c6 },   // Up/Down Red
            { pos: new THREE.Vector3(-1.22, -0.78, -0.2), core: 0x20e39b, rim: 0xb8ffdf }, // Up/Down Green
            { pos: new THREE.Vector3(1.22, -0.78, 0.2), core: 0x2ea8ff, rim: 0xb8e6ff },  // Up/Down Blue
        ];
        const quarkGeom = new THREE.SphereGeometry(0.66, 48, 48);
        const quarkMeshes: Array<{ mesh: THREE.Mesh; halo: THREE.Mesh; base: THREE.Vector3; mat: THREE.ShaderMaterial }> = [];

        quarkSpecs.forEach((qs) => {
            const mat = createPlasmaOrbMaterial(qs.core, qs.rim);
            const mesh = new THREE.Mesh(quarkGeom, mat);
            mesh.position.copy(qs.pos);
            group.add(mesh);

            const haloMat = createFresnelShellMaterial(qs.core, 2.2, 0.04, 0.55);
            haloMat.userData.keepDepthWriteOff = true;
            const halo = new THREE.Mesh(new THREE.SphereGeometry(0.84, 32, 32), haloMat);
            halo.position.copy(qs.pos);
            group.add(halo);

            quarkMeshes.push({ mesh, halo, base: qs.pos.clone(), mat });
        });

        // Sleek 3D electron tracks + solid glowing Electron spheres
        const electronOrbits: Array<{ electron: THREE.Mesh; ring: THREE.Group; speed: number; radius: number }> = [];
        const eGeom = new THREE.SphereGeometry(0.18, 24, 24);
        const eMat = createBioSolidMaterial(0xe8f9ff, 0x58ccff, 1.1, 0.1);
        const ringMat = createBioSolidMaterial(0x3a88cc, 0x154477, 0.4, 0.3);
        ringMat.opacity = 0.35;
        ringMat.userData.keepDepthWriteOff = true;

        for (let i = 0; i < 3; i++) {
            const orbitGroup = new THREE.Group();
            orbitGroup.rotation.set(0.55 + i * 0.85, i * 1.05, i * 0.45);
            const radius = 2.65 + (i % 2) * 0.28;
            const torus = new THREE.Mesh(new THREE.TorusGeometry(radius, 0.018, 12, 96), ringMat);
            orbitGroup.add(torus);

            const electron = new THREE.Mesh(eGeom, eMat);
            orbitGroup.add(electron);
            group.add(orbitGroup);
            electronOrbits.push({ electron, ring: orbitGroup, speed: 2.2 + i * 0.45, radius });
        }

        // Virtual quantum particles popping in and out of existence in the surrounding vacuum!
        const sparkCount = 34;
        const sparkGeom = new THREE.SphereGeometry(0.085, 12, 12);
        const sparkMat = createBioSolidMaterial(0x9ee8ff, 0x44bbff, 0.95, 0.2);
        const sparks: Array<{ m: THREE.Mesh; pos: THREE.Vector3; speed: number; offset: number }> = [];
        for (let s = 0; s < sparkCount; s++) {
            const u = ((s * 37) % 100) / 100 * Math.PI * 2;
            const v = Math.acos(2 * (((s * 53) % 100) / 100) - 1);
            const r = 1.9 + (s % 7) * 0.28;
            const m = new THREE.Mesh(sparkGeom, sparkMat);
            const p = new THREE.Vector3(
                r * Math.sin(v) * Math.cos(u),
                r * Math.sin(v) * Math.sin(u),
                r * Math.cos(v),
            );
            m.position.copy(p);
            group.add(m);
            sparks.push({ m, pos: p, speed: 1.1 + (s % 5) * 0.25, offset: s * 0.41 });
        }

        return {
            group,
            update(t) {
                quarkMeshes.forEach((q, idx) => {
                    q.mat.uniforms.uTime.value = t + idx * 2.1;
                    const bob = Math.sin(t * 1.8 + idx * 2.09) * 0.1;
                    q.mesh.position.set(q.base.x, q.base.y + bob, q.base.z);
                    q.halo.position.copy(q.mesh.position);
                    q.halo.scale.setScalar(1 + 0.06 * Math.sin(t * 3.0 + idx));
                });
                electronOrbits.forEach((eo, idx) => {
                    const a = t * eo.speed + idx * 2.1;
                    eo.electron.position.set(Math.cos(a) * eo.radius, Math.sin(a) * eo.radius, 0);
                });
                sparks.forEach((sp) => {
                    const wave = Math.sin(t * sp.speed * 2.4 + sp.offset);
                    const pop = Math.max(0.001, wave > 0.15 ? (wave - 0.15) / 0.85 : 0.001);
                    sp.m.scale.setScalar(pop);
                });
            },
        };
    }

    if (rungId === 3) {
        // 3: Protons & Neutrons — Those 3 solid Quark spheres now confined inside a translucent Fresnel
        //    Proton sphere, physically connected by thick pulsing 3D Gluon Flux Tubes!
        const hadronShellMat = createFresnelShellMaterial(0x4cc3ff, 2.1, 0.07, 0.78);
        hadronShellMat.userData.keepDepthWriteOff = true;
        const hadronShell = new THREE.Mesh(new THREE.SphereGeometry(2.35, 64, 64), hadronShellMat);
        group.add(hadronShell);

        const quarkSpecs = [
            { pos: new THREE.Vector3(0, 1.18, 0.12), core: 0xff477e, rim: 0xffb3c6 },
            { pos: new THREE.Vector3(-1.12, -0.72, -0.18), core: 0x20e39b, rim: 0xb8ffdf },
            { pos: new THREE.Vector3(1.12, -0.72, 0.18), core: 0x2ea8ff, rim: 0xb8e6ff },
        ];
        const qGeom = new THREE.SphereGeometry(0.52, 42, 42);
        const gluonMat = createBioSolidMaterial(0xfff0a8, 0xffaa33, 0.9, 0.18);
        const junctionCore = new THREE.Mesh(new THREE.SphereGeometry(0.24, 24, 24), gluonMat);
        group.add(junctionCore);

        const qItems: Array<{ mesh: THREE.Mesh; tube: THREE.Mesh; base: THREE.Vector3; mat: THREE.ShaderMaterial }> = [];
        quarkSpecs.forEach((qs) => {
            const mat = createPlasmaOrbMaterial(qs.core, qs.rim);
            const mesh = new THREE.Mesh(qGeom, mat);
            mesh.position.copy(qs.pos);
            group.add(mesh);

            // Solid Y-shaped QCD gluon flux tube connecting center junction to each quark!
            const tube = createBondCylinder(new THREE.Vector3(0, 0, 0), qs.pos, 0.115, gluonMat, 16);
            group.add(tube);
            qItems.push({ mesh, tube, base: qs.pos.clone(), mat });
        });

        // Perimeter gluon exchange spring arcs between the 3 quarks
        const perimeterMat = createBioSolidMaterial(0x7be0ff, 0x2288dd, 0.65, 0.25);
        for (let i = 0; i < 3; i++) {
            const pA = quarkSpecs[i].pos;
            const pB = quarkSpecs[(i + 1) % 3].pos;
            const mid = pA.clone().add(pB).multiplyScalar(0.38);
            const curve = new THREE.QuadraticBezierCurve3(pA, mid, pB);
            const tubeGeom = new THREE.TubeGeometry(curve, 28, 0.055, 12, false);
            group.add(new THREE.Mesh(tubeGeom, perimeterMat));
        }

        return {
            group,
            update(t) {
                const bagBreath = 1 + 0.03 * Math.sin(t * 2.4);
                hadronShell.scale.setScalar(bagBreath);
                junctionCore.scale.setScalar(0.9 + 0.2 * Math.sin(t * 5.0));
                qItems.forEach((q, idx) => {
                    q.mat.uniforms.uTime.value = t + idx * 1.7;
                    const pull = 1 + 0.06 * Math.sin(t * 3.1 + idx * 2.1);
                    q.mesh.position.copy(q.base).multiplyScalar(pull);
                });
            },
        };
    }

    if (rungId === 4) {
        // 4: Atoms — Classical tightly-packed 3D Proton/Neutron Nucleus + Tilted 3D Bohr Rings with
        //    Solid Electrons + Pulsing Translucent Quantum Electron Probability Clouds!
        const nucleusGroup = new THREE.Group();
        const protonMat = createBioSolidMaterial(0xff5268, 0x881122, 0.45, 0.2);
        const neutronMat = createBioSolidMaterial(0x3b8eff, 0x103377, 0.4, 0.22);
        const nucleonGeom = new THREE.SphereGeometry(0.28, 28, 28);

        // Carbon-12 inspired 12-nucleon cluster (6 protons + 6 neutrons)
        const offsets: Array<[number, number, number]> = [
            [0.24, 0.2, 0.12], [-0.24, -0.2, 0.12], [0.22, -0.22, -0.14], [-0.22, 0.22, -0.14],
            [0, 0.34, -0.18], [0, -0.34, 0.18], [0.34, 0, 0.18], [-0.34, 0, -0.18],
            [0.14, 0.12, 0.34], [-0.14, -0.12, -0.34], [-0.15, 0.15, 0.3], [0.15, -0.15, -0.3],
        ];
        offsets.forEach(([x, y, z], idx) => {
            const m = new THREE.Mesh(nucleonGeom, idx % 2 === 0 ? protonMat : neutronMat);
            m.position.set(x, y, z);
            nucleusGroup.add(m);
        });
        group.add(nucleusGroup);

        // Pulsing Quantum Electron Probability Clouds (1s inner sphere + 3 orthogonal 2p dumbbell lobes!)
        const sCloudMat = createFresnelShellMaterial(0x3ad0ff, 2.0, 0.05, 0.45);
        sCloudMat.userData.keepDepthWriteOff = true;
        const sCloud = new THREE.Mesh(new THREE.SphereGeometry(1.35, 42, 42), sCloudMat);
        group.add(sCloud);

        const pClouds: Array<{ mesh: THREE.Mesh; mat: THREE.ShaderMaterial; phase: number }> = [];
        const lobeGeom = new THREE.SphereGeometry(0.75, 32, 32);
        lobeGeom.scale(0.68, 1.55, 0.68); // elongated quantum p-lobe

        const axes: Array<[number, number, number, number]> = [
            [0, 1.65, 0, 0x56c4ff], [0, -1.65, 0, 0x56c4ff],
            [1.65, 0, 0, 0x7b8cff], [-1.65, 0, 0, 0x7b8cff],
        ];
        axes.forEach(([ax, ay, az, col], idx) => {
            const mat = createFresnelShellMaterial(col, 2.2, 0.04, 0.42);
            mat.userData.keepDepthWriteOff = true;
            const lobe = new THREE.Mesh(lobeGeom, mat);
            lobe.position.set(ax, ay, az);
            if (Math.abs(ax) > 0) lobe.rotation.z = Math.PI / 2;
            group.add(lobe);
            pClouds.push({ mesh: lobe, mat, phase: idx * 1.1 });
        });

        // Classical inclined 3D orbital rings + solid glowing Electron spheres
        const ringMat = createBioSolidMaterial(0x7be0ff, 0x2277bb, 0.5, 0.2);
        ringMat.opacity = 0.42;
        ringMat.userData.keepDepthWriteOff = true;
        const eMat = createBioSolidMaterial(0xffffff, 0x66ddff, 1.2, 0.1);
        const eGeom = new THREE.SphereGeometry(0.14, 20, 20);

        const electrons: Array<{ mesh: THREE.Mesh; rx: number; ry: number; speed: number; phase: number }> = [];
        for (let r = 0; r < 3; r++) {
            const orbitWrap = new THREE.Group();
            orbitWrap.rotation.set(0.45 + r * 1.04, r * 0.95, 0.3 * r);
            const ringGeom = new THREE.TorusGeometry(2.75, 0.018, 12, 100);
            ringGeom.scale(1.0, 0.62, 1.0); // classical elliptical perspective!
            orbitWrap.add(new THREE.Mesh(ringGeom, ringMat));

            for (let k = 0; k < 2; k++) {
                const eMesh = new THREE.Mesh(eGeom, eMat);
                orbitWrap.add(eMesh);
                electrons.push({ mesh: eMesh, rx: 2.75, ry: 2.75 * 0.62, speed: 2.3 + r * 0.35, phase: k * Math.PI + r });
            }
            group.add(orbitWrap);
        }

        return {
            group,
            update(t) {
                nucleusGroup.rotation.y = t * 0.45;
                nucleusGroup.rotation.x = Math.sin(t * 0.7) * 0.15;

                // Electron clouds visibly pulse and breathe
                const sPulse = 1 + 0.08 * Math.sin(t * 2.8);
                sCloud.scale.setScalar(sPulse);
                sCloudMat.uniforms.uPulse.value = 0.85 + 0.3 * Math.sin(t * 2.8);

                pClouds.forEach((pc) => {
                    const p = 1 + 0.1 * Math.sin(t * 2.4 + pc.phase);
                    pc.mesh.scale.setScalar(p);
                    pc.mat.uniforms.uPulse.value = 0.8 + 0.35 * Math.sin(t * 2.4 + pc.phase);
                });

                electrons.forEach((el) => {
                    const a = t * el.speed + el.phase;
                    el.mesh.position.set(Math.cos(a) * el.rx, Math.sin(a) * el.ry, 0);
                });
            },
        };
    }

    if (rungId === 5) {
        // 5: Molecules — Tactile iJEP-style 3D Ball-and-Stick Organic Molecule (Carbon, Oxygen, Nitrogen, Hydrogen)
        const matCarbon = createBioSolidMaterial(0x2d3b4e, 0x0d1826, 0.25, 0.18);
        const matOxygen = createBioSolidMaterial(0xff4d5e, 0x66111a, 0.35, 0.16);
        const matNitrogen = createBioSolidMaterial(0x3a86ff, 0x102e66, 0.35, 0.16);
        const matHydrogen = createBioSolidMaterial(0xf0f6ff, 0x446688, 0.25, 0.15);
        const matBond = createBioSolidMaterial(0x9fb4cc, 0x223344, 0.2, 0.25);

        const atoms: Array<{ pos: THREE.Vector3; r: number; mat: THREE.Material }> = [];
        // Puckered 6-carbon ring
        for (let k = 0; k < 6; k++) {
            const a = (k / 6) * Math.PI * 2;
            const z = (k % 2 === 0 ? 1 : -1) * 0.24;
            atoms.push({
                pos: new THREE.Vector3(Math.cos(a) * 1.35, Math.sin(a) * 1.35, z),
                r: 0.44,
                mat: k === 1 ? matNitrogen : matCarbon,
            });
        }
        // Substituent functional groups (-OH, -NH2, -CH3, H)
        for (let k = 0; k < 6; k++) {
            const a = (k / 6) * Math.PI * 2;
            const z = (k % 2 === 0 ? -1 : 1) * 0.48;
            const isHeavy = k % 2 === 0;
            const outerPos = new THREE.Vector3(Math.cos(a) * 2.48, Math.sin(a) * 2.48, z);
            atoms.push({
                pos: outerPos,
                r: isHeavy ? 0.39 : 0.26,
                mat: k === 0 || k === 4 ? matOxygen : k === 2 ? matNitrogen : matHydrogen,
            });
            // Terminal hydrogens on heavy functional groups
            if (isHeavy) {
                const hPos = outerPos.clone().add(new THREE.Vector3(Math.cos(a + 0.45) * 0.78, Math.sin(a + 0.45) * 0.78, z * 0.5));
                atoms.push({ pos: hPos, r: 0.24, mat: matHydrogen });
                group.add(createBondCylinder(outerPos, hPos, 0.085, matBond));
            }
            group.add(createBondCylinder(atoms[k].pos, outerPos, 0.1, matBond));
        }
        // Ring covalent bonds (alternating double/single bonds!)
        for (let k = 0; k < 6; k++) {
            const pA = atoms[k].pos;
            const pB = atoms[(k + 1) % 6].pos;
            if (k % 2 === 0) {
                const off = new THREE.Vector3(0, 0, 0.09);
                group.add(createBondCylinder(pA.clone().add(off), pB.clone().add(off), 0.075, matBond));
                group.add(createBondCylinder(pA.clone().sub(off), pB.clone().sub(off), 0.075, matBond));
            } else {
                group.add(createBondCylinder(pA, pB, 0.11, matBond));
            }
        }
        // Add atom spheres + translucent shared electron sheath
        const sheathMat = createFresnelShellMaterial(0x56c4ff, 2.3, 0.02, 0.32);
        sheathMat.userData.keepDepthWriteOff = true;
        atoms.forEach((at) => {
            const m = new THREE.Mesh(new THREE.SphereGeometry(at.r, 32, 32), at.mat);
            m.position.copy(at.pos);
            group.add(m);

            const sh = new THREE.Mesh(new THREE.SphereGeometry(at.r * 1.38, 20, 20), sheathMat);
            sh.position.copy(at.pos);
            group.add(sh);
        });

        group.scale.setScalar(0.84);
        return {
            group,
            update(t) {
                group.position.y = 0.15 + Math.sin(t * 1.4) * 0.08;
            },
        };
    }

    if (rungId === 6) {
        // 6: Proteins & RNA/DNA — Solid 3D Tubular Double Helix + Color-Coded Base-Pair Cylinders + Folded Protein Ribbon
        const helixGroup = new THREE.Group();
        const turns = 2.1;
        const height = 5.6;
        const radius = 1.15;

        const pts1: THREE.Vector3[] = [];
        const pts2: THREE.Vector3[] = [];
        for (let i = 0; i <= 80; i++) {
            const u = i / 80;
            const y = (u - 0.5) * height;
            const a = u * Math.PI * 2 * turns;
            pts1.push(new THREE.Vector3(Math.cos(a) * radius, y, Math.sin(a) * radius));
            pts2.push(new THREE.Vector3(Math.cos(a + Math.PI) * radius, y, Math.sin(a + Math.PI) * radius));
        }

        const bbMat1 = createBioSolidMaterial(0x28e09e, 0x0a5538, 0.35, 0.2);
        const bbMat2 = createBioSolidMaterial(0x1cb5d8, 0x084455, 0.35, 0.2);
        helixGroup.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts1), 100, 0.12, 16, false), bbMat1));
        helixGroup.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts2), 100, 0.12, 16, false), bbMat2));

        // 4 nucleotide base colors (A, T, G, C) + phosphate beads
        const baseMats = [
            createBioSolidMaterial(0xffbe3b, 0x664400, 0.35, 0.22), // A (gold)
            createBioSolidMaterial(0xff5d73, 0x661122, 0.35, 0.22), // T (coral)
            createBioSolidMaterial(0x48cae4, 0x114455, 0.35, 0.22), // G (cyan)
            createBioSolidMaterial(0x9d75ff, 0x331a66, 0.35, 0.22), // C (violet)
        ];
        const beadGeom = new THREE.SphereGeometry(0.17, 18, 18);

        const rungSteps = 18;
        for (let r = 0; r < rungSteps; r++) {
            const u = (r + 0.5) / rungSteps;
            const y = (u - 0.5) * height;
            const a = u * Math.PI * 2 * turns;
            const p1 = new THREE.Vector3(Math.cos(a) * radius, y, Math.sin(a) * radius);
            const p2 = new THREE.Vector3(Math.cos(a + Math.PI) * radius, y, Math.sin(a + Math.PI) * radius);
            const mid = new THREE.Vector3(0, y, 0);

            const pairType = r % 2 === 0 ? [0, 1] : [2, 3];
            helixGroup.add(createBondCylinder(p1, mid.clone().lerp(p1, 0.06), 0.075, baseMats[pairType[0]], 12));
            helixGroup.add(createBondCylinder(p2, mid.clone().lerp(p2, 0.06), 0.075, baseMats[pairType[1]], 12));

            const b1 = new THREE.Mesh(beadGeom, bbMat1);
            b1.position.copy(p1);
            const b2 = new THREE.Mesh(beadGeom, bbMat2);
            b2.position.copy(p2);
            helixGroup.add(b1, b2);
        }

        // Co-folded 3D catalytic Protein Ribbon wrapping gracefully around the DNA
        const protPts: THREE.Vector3[] = [];
        for (let i = 0; i <= 64; i++) {
            const t = (i / 64) * Math.PI * 2;
            const pr = 2.05 + 0.3 * Math.sin(t * 3);
            protPts.push(new THREE.Vector3(Math.cos(t * 1.5) * pr, Math.sin(t * 2) * 1.85, Math.sin(t * 1.5) * pr));
        }
        const protMat = createBioSolidMaterial(0xff9f43, 0x552800, 0.3, 0.25);
        const protTube = new THREE.Mesh(
            new THREE.TubeGeometry(new THREE.CatmullRomCurve3(protPts, true), 120, 0.09, 14, true),
            protMat,
        );
        helixGroup.add(protTube);
        helixGroup.rotation.z = 0.28;
        group.add(helixGroup);

        return {
            group,
            update(t) {
                helixGroup.rotation.y = t * 0.32;
            },
        };
    }

    if (rungId === 7) {
        // 7: Organelles — Solid 3D Cutaway Mitochondrion Capsule + Folded Inner Cristae Sheets + Golden ATP Spheres
        const mitoGroup = new THREE.Group();
        mitoGroup.rotation.z = 0.22;

        // Outer smooth half-capsule shell (back half phiStart = PI .. 2*PI so front is sliced open cleanly!)
        const outerMat = createBioSolidMaterial(0x1f9d78, 0x073b2a, 0.3, 0.25);
        outerMat.side = THREE.DoubleSide;
        const outerShellGeom = new THREE.SphereGeometry(1.6, 48, 36, Math.PI * 0.88, Math.PI * 1.24);
        outerShellGeom.scale(1.85, 1.0, 1.0);
        mitoGroup.add(new THREE.Mesh(outerShellGeom, outerMat));

        // Translucent front ghost window so you still feel the whole 3D capsule silhouette!
        const frontGlassMat = createFresnelShellMaterial(0x3ce6a4, 2.4, 0.03, 0.48);
        frontGlassMat.userData.keepDepthWriteOff = true;
        const frontGlassGeom = new THREE.SphereGeometry(1.62, 42, 32);
        frontGlassGeom.scale(1.85, 1.0, 1.0);
        mitoGroup.add(new THREE.Mesh(frontGlassGeom, frontGlassMat));

        // Sculpted solid inner Cristae membrane folds (7 undulating 3D baffle plates inside!)
        const cristaMat = createBioSolidMaterial(0x46f0b0, 0x11553c, 0.35, 0.22);
        for (let f = -3; f <= 3; f++) {
            const x = f * 0.65;
            const rEnv = Math.sqrt(Math.max(0.1, 1 - (x / 2.75) ** 2)) * 1.32;
            const baffleGeom = new THREE.TorusGeometry(rEnv * 0.68, 0.13, 16, 36);
            baffleGeom.scale(0.55, 1.25, 0.9);
            const baffle = new THREE.Mesh(baffleGeom, cristaMat);
            baffle.position.set(x, (f % 2) * 0.12, -0.08);
            baffle.rotation.y = Math.PI * 0.42 + f * 0.08;
            mitoGroup.add(baffle);
        }

        // Solid glowing golden ATP energy spheres being minted and rising out
        const atpMat = createBioSolidMaterial(0xffcf48, 0xff8800, 0.95, 0.12);
        const atpGeom = new THREE.SphereGeometry(0.11, 18, 18);
        const atps: Array<{ m: THREE.Mesh; baseX: number; speed: number; offset: number }> = [];
        for (let a = 0; a < 22; a++) {
            const m = new THREE.Mesh(atpGeom, atpMat);
            mitoGroup.add(m);
            atps.push({
                m,
                baseX: ((a % 7) - 3) * 0.62,
                speed: 0.55 + (a % 4) * 0.15,
                offset: a * 0.47,
            });
        }

        group.add(mitoGroup);
        return {
            group,
            update(t) {
                atps.forEach((p) => {
                    const u = (t * p.speed + p.offset) % 1;
                    p.m.position.set(
                        p.baseX + Math.sin(u * 6 + p.offset) * 0.25,
                        -0.3 + u * 2.1,
                        0.25 + u * 1.25,
                    );
                    p.m.scale.setScalar(Math.sin(u * Math.PI) * 1.15 + 0.1);
                });
            },
        };
    }

    // 8: The Living Cell — iJEP-style Translucent Refractive Eukaryotic Cell with Solid Nucleus, ER & Mitochondria inside!
    const cellMembraneMat = createFresnelShellMaterial(0x38e8a8, 2.0, 0.08, 0.78);
    cellMembraneMat.userData.keepDepthWriteOff = true;
    const cellMembrane = new THREE.Mesh(new THREE.SphereGeometry(2.75, 64, 64), cellMembraneMat);
    group.add(cellMembrane);

    // Inner phospholipid glow rim
    const innerMembraneMat = createFresnelShellMaterial(0x18a8b8, 2.8, 0.02, 0.42);
    innerMembraneMat.userData.keepDepthWriteOff = true;
    group.add(new THREE.Mesh(new THREE.SphereGeometry(2.62, 48, 48), innerMembraneMat));

    // Surface receptor protein channels embedded in the lipid membrane
    const receptorMat = createBioSolidMaterial(0x52f2c2, 0x11664c, 0.35, 0.22);
    const receptorGeom = new THREE.CapsuleGeometry(0.065, 0.22, 8, 12);
    for (let r = 0; r < 26; r++) {
        const phi = Math.acos(1 - (2 * (r + 0.5)) / 26);
        const theta = Math.PI * (1 + Math.sqrt(5)) * r;
        const dir = new THREE.Vector3(
            Math.sin(phi) * Math.cos(theta),
            Math.sin(phi) * Math.sin(theta),
            Math.cos(phi),
        );
        const rec = new THREE.Mesh(receptorGeom, receptorMat);
        rec.position.copy(dir).multiplyScalar(2.74);
        rec.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
        group.add(rec);
    }

    // Solid Glowing Cell Nucleus + Nucleolus inside!
    const nucleusMat = createBioSolidMaterial(0x7c5cff, 0x2d1877, 0.55, 0.22);
    const nucleus = new THREE.Mesh(new THREE.SphereGeometry(0.95, 42, 42), nucleusMat);
    nucleus.position.set(-0.32, 0.18, 0.1);
    group.add(nucleus);

    // Folded Endoplasmic Reticulum / Golgi 3D cups cradling the back/side of the violet nucleus
    const erMat = createBioSolidMaterial(0x28c8d8, 0x0b4455, 0.35, 0.25);
    erMat.side = THREE.DoubleSide;
    for (let layer = 0; layer < 3; layer++) {
        const erGeom = new THREE.SphereGeometry(1.12 + layer * 0.16, 32, 24, Math.PI * 0.65, Math.PI * 0.72, 0.35, Math.PI * 0.55);
        const er = new THREE.Mesh(erGeom, erMat);
        er.position.copy(nucleus.position);
        er.rotation.set(0.25 + layer * 0.28, 0.4 + layer * 0.45, 0);
        group.add(er);
    }

    // 6 Solid Miniature Mitochondria Capsules + Golden Lysosome Vesicles drifting inside the cytoplasm!
    const miniMitoMat = createBioSolidMaterial(0xff9f43, 0x773300, 0.5, 0.2);
    const miniMitoGeom = new THREE.CapsuleGeometry(0.22, 0.42, 12, 18);
    const vesicleMat = createBioSolidMaterial(0xffdf5d, 0xaa6600, 0.75, 0.15);
    const vesicleGeom = new THREE.SphereGeometry(0.14, 16, 16);

    const organelles: Array<{ m: THREE.Mesh; base: THREE.Vector3; phase: number }> = [];
    const mitoCoords: Array<[number, number, number]> = [
        [1.45, 0.65, 0.4], [-1.45, -0.85, 0.55], [0.75, -1.35, -0.5],
        [-0.95, 1.35, -0.7], [1.25, -0.35, -1.1], [0.25, 1.45, 0.95],
    ];
    mitoCoords.forEach(([x, y, z], idx) => {
        const m = new THREE.Mesh(miniMitoGeom, miniMitoMat);
        m.position.set(x, y, z);
        m.rotation.set(idx * 0.8, idx * 1.1, idx * 0.5);
        group.add(m);
        organelles.push({ m, base: m.position.clone(), phase: idx * 1.05 });

        const v = new THREE.Mesh(vesicleGeom, vesicleMat);
        v.position.set(-x * 0.75, -y * 0.8, z * 0.9);
        group.add(v);
        organelles.push({ m: v, base: v.position.clone(), phase: idx * 1.7 + 1 });
    });

    return {
        group,
        update(t) {
            const breathe = 1 + 0.025 * Math.sin(t * 2.0);
            cellMembrane.scale.set(breathe, 1 / Math.sqrt(breathe), breathe);
            organelles.forEach((o) => {
                o.m.position.y = o.base.y + Math.sin(t * 1.5 + o.phase) * 0.09;
                o.m.rotation.z += 0.004;
            });
        },
    };
}
