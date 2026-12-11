import * as THREE from 'three';
import {
    createBioSolidMaterial,
    createBondCylinder,
    createFresnelShellMaterial,
    createHardwareMaterial,
    createPlasmaOrbMaterial,
    type StageDiorama,
} from './materials';

/** Procedural equirectangular canvas texture for Rung 14 solid 3D Planet Earth (zero external assets) */
function createProceduralEarthTextures(): { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture } {
    const W = 512;
    const H = 256;
    const colCanvas = document.createElement('canvas');
    colCanvas.width = W;
    colCanvas.height = H;
    const ctx = colCanvas.getContext('2d')!;

    const bumpCanvas = document.createElement('canvas');
    bumpCanvas.width = W;
    bumpCanvas.height = H;
    const bCtx = bumpCanvas.getContext('2d')!;

    // Deep midnight ocean
    ctx.fillStyle = '#07152b';
    ctx.fillRect(0, 0, W, H);
    bCtx.fillStyle = '#000000';
    bCtx.fillRect(0, 0, W, H);

    // Subtle lat/lon telemetry grid on ocean
    ctx.strokeStyle = 'rgba(56, 152, 255, 0.12)';
    ctx.lineWidth = 1;
    for (let x = 0; x < W; x += 32) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, H);
        ctx.stroke();
    }
    for (let y = 0; y < H; y += 32) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(W, y);
        ctx.stroke();
    }

    // Continental polygons in normalized [lon -180..180, lat -90..90]
    const continents: Array<Array<[number, number]>> = [
        // North America
        [[-165, 66], [-130, 70], [-85, 68], [-56, 50], [-75, 35], [-82, 25], [-98, 18], [-105, 20], [-122, 36], [-140, 58]],
        // South America
        [[-80, 11], [-62, 10], [-35, -6], [-38, -22], [-54, -36], [-68, -54], [-74, -46], [-72, -18], [-81, -4]],
        // Europe
        [[-10, 37], [-8, 48], [5, 61], [28, 70], [45, 64], [42, 45], [26, 37], [12, 38], [2, 42]],
        // Africa
        [[-17, 15], [-6, 35], [12, 37], [33, 31], [51, 11], [41, -14], [28, -34], [18, -34], [12, -16], [8, 4], [-12, 7]],
        // Asia
        [[42, 44], [45, 66], [85, 73], [140, 70], [170, 64], [142, 46], [122, 31], [105, 10], [96, 16], [78, 8], [68, 24], [54, 24], [36, 34]],
        // Australia
        [[114, -22], [130, -12], [146, -16], [153, -28], [146, -38], [130, -33], [115, -34]],
        // Greenland
        [[-52, 60], [-22, 65], [-18, 78], [-48, 82], [-58, 72]],
    ];

    const drawPoly = (target: CanvasRenderingContext2D, pts: Array<[number, number]>, fill: string, stroke?: string) => {
        target.beginPath();
        pts.forEach(([lon, lat], idx) => {
            const x = ((lon + 180) / 360) * W;
            const y = ((90 - lat) / 180) * H;
            if (idx === 0) target.moveTo(x, y);
            else target.lineTo(x, y);
        });
        target.closePath();
        target.fillStyle = fill;
        target.fill();
        if (stroke) {
            target.strokeStyle = stroke;
            target.lineWidth = 2;
            target.stroke();
        }
    };

    for (const poly of continents) {
        drawPoly(ctx, poly, '#17406d', '#47b2ff');
        drawPoly(bCtx, poly, '#ffffff');
    }

    const map = new THREE.CanvasTexture(colCanvas);
    map.colorSpace = THREE.SRGBColorSpace;
    const bumpMap = new THREE.CanvasTexture(bumpCanvas);
    return { map, bumpMap };
}

/** Build solid 3D diorama for later layers (9 .. 18) */
export function buildLateDiorama(rungId: number): StageDiorama {
    const group = new THREE.Group();

    if (rungId === 9) {
        // 9: Tissues & Organs — 19 Plump Solid Translucent-Walled Cells with Glowing Nuclei + Crimson 3D Blood Vessels
        const cellShellMat = createFresnelShellMaterial(0x36e6a2, 1.9, 0.14, 0.78);
        cellShellMat.userData.keepDepthWriteOff = true;
        const nucMat = createBioSolidMaterial(0x8862ff, 0x331888, 0.55, 0.2);
        const vesselMat = createBioSolidMaterial(0xff3e55, 0x770c1a, 0.45, 0.22);

        const cellGeom = new THREE.SphereGeometry(0.56, 28, 24);
        cellGeom.scale(1.0, 1.0, 0.72); // cushion cell shape
        const nucGeom = new THREE.SphereGeometry(0.21, 18, 18);

        const cellUnits: Array<{ wrap: THREE.Group; dist: number; baseZ: number }> = [];
        const centers: THREE.Vector3[] = [];

        let heroCellAnchor: THREE.Object3D = group;
        for (let q = -2; q <= 2; q++) {
            for (let r = -2; r <= 2; r++) {
                if (Math.abs(q + r) <= 2) {
                    const x = (q + r * 0.5) * 1.16;
                    const y = r * 1.01;
                    const z = -0.14 * (x * x + y * y);
                    const pos = new THREE.Vector3(x, y, z);
                    centers.push(pos);

                    const wrap = new THREE.Group();
                    wrap.position.copy(pos);
                    wrap.add(new THREE.Mesh(cellGeom, cellShellMat));
                    wrap.add(new THREE.Mesh(nucGeom, nucMat));
                    group.add(wrap);
                    if (q === 1 && r === 0) heroCellAnchor = wrap;
                    cellUnits.push({ wrap, dist: Math.hypot(x, y), baseZ: z });
                }
            }
        }

        // Solid 3D branching arterial blood vessel trunk & capillaries feeding the tissue dome
        const trunkPts = [
            new THREE.Vector3(0, -3.0, -0.85),
            new THREE.Vector3(0, -1.5, -0.55),
            new THREE.Vector3(0, 0.0, -0.38),
            new THREE.Vector3(0, 1.6, -0.65),
        ];
        group.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(trunkPts), 40, 0.16, 14, false), vesselMat));

        centers.forEach((c) => {
            if (Math.abs(c.x) > 0.3) {
                const start = new THREE.Vector3(0, c.y * 0.75, -0.45);
                const mid = new THREE.Vector3(c.x * 0.55, c.y * 0.9, c.z - 0.32);
                const end = new THREE.Vector3(c.x, c.y, c.z - 0.18);
                const curve = new THREE.CatmullRomCurve3([start, mid, end]);
                group.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 18, 0.055, 10, false), vesselMat));
            }
        });

        return {
            group,
            anchorObject: heroCellAnchor,
            anchorScale: 0.21,
            update(t) {
                // Synchronized cardiac/bio-electric contraction wave sweeping outward from center!
                for (const cu of cellUnits) {
                    const beat = Math.sin(t * 3.2 - cu.dist * 0.85);
                    const s = 1 + 0.065 * beat;
                    cu.wrap.scale.set(s, s, 1 + 0.08 * beat);
                    cu.wrap.position.z = cu.baseZ + beat * 0.09;
                }
            },
        };
    }

    if (rungId === 10) {
        // 10: Person — Sculpted 3D Gyri-Folded Bi-Hemisphere Cerebral Cortex + Spinal Cord inside Translucent Human Head
        const brainGroup = new THREE.Group();

        const cortexMat = createBioSolidMaterial(0x28c8a0, 0x0b4a3e, 0.42, 0.28);
        // Sculpt left & right cerebral hemispheres with real 3D gyri surface folds!
        for (const hemi of [-1, 1]) {
            const hGeom = new THREE.SphereGeometry(1.12, 48, 36);
            const posAttr = hGeom.attributes.position as THREE.BufferAttribute;
            for (let i = 0; i < posAttr.count; i++) {
                let x = posAttr.getX(i);
                let y = posAttr.getY(i);
                let z = posAttr.getZ(i);
                // Flatten medial wall where hemispheres meet
                if (x * hemi < 0) x *= 0.26;
                else x *= 0.86;
                // Elongate front-to-back
                z *= 1.38;
                y *= 0.96;
                if (y < -0.35) y = -0.35 + (y + 0.35) * 0.45;
                // 3D cortical gyri/sulci folds
                const fold = 0.065 * Math.sin(x * 9.0 + z * 6.5) * Math.cos(y * 8.5 + z * 4.0);
                posAttr.setXYZ(i, x + fold * hemi, y + fold, z + fold);
            }
            hGeom.computeVertexNormals();
            const hMesh = new THREE.Mesh(hGeom, cortexMat);
            hMesh.position.set(hemi * 0.2, 0.62, 0.05);
            brainGroup.add(hMesh);
        }

        // Cerebellum & descending brainstem / spinal cord
        const stemMat = createBioSolidMaterial(0x1fa0b5, 0x083344, 0.35, 0.3);
        const cerebellum = new THREE.Mesh(new THREE.SphereGeometry(0.58, 28, 20), stemMat);
        cerebellum.scale.set(1.35, 0.72, 0.85);
        cerebellum.position.set(0, -0.15, -0.82);
        brainGroup.add(cerebellum);

        const spineCurve = new THREE.CatmullRomCurve3([
            new THREE.Vector3(0, 0.15, -0.22),
            new THREE.Vector3(0, -0.85, -0.32),
            new THREE.Vector3(0, -1.85, -0.26),
            new THREE.Vector3(0, -2.75, -0.32),
        ]);
        brainGroup.add(new THREE.Mesh(new THREE.TubeGeometry(spineCurve, 32, 0.15, 14, false), stemMat));

        // Translucent Fresnel Human Head Silhouette enclosing the brain!
        const headMat = createFresnelShellMaterial(0x5ae6c8, 2.3, 0.03, 0.44);
        headMat.userData.keepDepthWriteOff = true;
        const headGeom = new THREE.SphereGeometry(1.75, 42, 36);
        headGeom.scale(0.86, 1.12, 1.05);
        const headShell = new THREE.Mesh(headGeom, headMat);
        headShell.position.set(0, 0.42, 0.08);
        brainGroup.add(headShell);

        // Firing golden cortical thought hubs on the brain surface
        const sparkMat = createBioSolidMaterial(0xffd166, 0xff9900, 1.1, 0.12);
        const sparkGeom = new THREE.SphereGeometry(0.11, 16, 16);
        const sparks: Array<{ m: THREE.Mesh; phase: number }> = [];
        const hubCoords: Array<[number, number, number]> = [
            [0.65, 0.95, 1.15], [-0.65, 0.95, 1.15], [0.92, 1.1, 0.1], [-0.92, 1.1, 0.1],
            [0.72, 0.65, -1.05], [-0.72, 0.65, -1.05], [0.98, 0.35, 0.35], [-0.98, 0.35, 0.35],
        ];
        hubCoords.forEach(([x, y, z], idx) => {
            const m = new THREE.Mesh(sparkGeom, sparkMat);
            m.position.set(x, y, z);
            brainGroup.add(m);
            sparks.push({ m, phase: idx * 0.85 });
        });

        group.add(brainGroup);
        return {
            group,
            anchorObject: sparks[0].m,
            anchorScale: 0.16,
            update(t) {
                sparks.forEach((sp) => {
                    const fire = 0.65 + 0.65 * Math.max(0, Math.sin(t * 3.6 + sp.phase));
                    sp.m.scale.setScalar(fire);
                });
            },
        };
    }

    if (rungId === 11) {
        // 11: Family & Tribe — 7 Solid Stylized Human Figures around a 3D Stone Hearth & Rising Flame + Golden Sound Rings
        const bodyMat = createBioSolidMaterial(0xd68a45, 0x3b1e08, 0.28, 0.32);
        const mindMat = createBioSolidMaterial(0xffe082, 0xff9800, 0.95, 0.15);
        const stoneMat = createBioSolidMaterial(0x3a3634, 0x120e0c, 0.15, 0.72);

        // Stone hearth circle + crossed wood logs + 3D plasma flame core!
        for (let s = 0; s < 10; s++) {
            const a = (s / 10) * Math.PI * 2;
            const stone = new THREE.Mesh(new THREE.DodecahedronGeometry(0.2, 0), stoneMat);
            stone.position.set(Math.cos(a) * 0.68, -0.95, Math.sin(a) * 0.68);
            group.add(stone);
        }
        const flameMat = createPlasmaOrbMaterial(0xfff1a8, 0xff5722);
        const flameGeom = new THREE.ConeGeometry(0.46, 1.55, 32);
        const flame = new THREE.Mesh(flameGeom, flameMat);
        flame.position.set(0, -0.22, 0);
        group.add(flame);

        let heroHeadAnchor: THREE.Object3D = group;
        // 7 Sculpted Human Figures (head + mind glow + tapered shoulders/torso)
        const count = 7;
        const memberHeads: THREE.Vector3[] = [];
        for (let i = 0; i < count; i++) {
            const a = (i / count) * Math.PI * 2;
            const R = 2.35;
            const fig = new THREE.Group();
            fig.position.set(Math.cos(a) * R, -0.95, Math.sin(a) * R);
            fig.lookAt(0, -0.95, 0);

            // Tapered torso
            const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.34, 1.08, 20), bodyMat);
            torso.position.y = 0.54;
            torso.scale.set(1.2, 1.0, 0.72);
            fig.add(torso);

            // Head + glowing inner oral-memory spark
            const headShellMat = createFresnelShellMaterial(0xffb347, 1.8, 0.35, 0.7);
            headShellMat.userData.keepDepthWriteOff = true;
            const head = new THREE.Mesh(new THREE.SphereGeometry(0.27, 24, 24), headShellMat);
            head.position.y = 1.34;
            fig.add(head);
            if (i === 1) heroHeadAnchor = head;

            const mind = new THREE.Mesh(new THREE.SphereGeometry(0.13, 16, 16), mindMat);
            mind.position.y = 1.34;
            fig.add(mind);

            group.add(fig);
            memberHeads.push(new THREE.Vector3(Math.cos(a) * R, 0.39, Math.sin(a) * R));
        }

        // Solid 3D golden acoustic soundwave rings traveling from speaker to listener!
        const ringMat = createBioSolidMaterial(0xffcf66, 0xff8800, 0.85, 0.18);
        const ringGeom = new THREE.TorusGeometry(0.22, 0.028, 12, 32);
        const waves: Array<{ m: THREE.Mesh; from: THREE.Vector3; to: THREE.Vector3; offset: number }> = [];
        for (let w = 0; w < count; w++) {
            const m = new THREE.Mesh(ringGeom, ringMat);
            group.add(m);
            waves.push({
                m,
                from: memberHeads[w],
                to: memberHeads[(w + 2) % count],
                offset: w / count,
            });
        }

        return {
            group,
            anchorObject: heroHeadAnchor,
            anchorScale: 0.16,
            update(t) {
                flameMat.uniforms.uTime.value = t * 1.8;
                flame.scale.set(1 + 0.06 * Math.sin(t * 7), 1 + 0.1 * Math.cos(t * 5.5), 1 + 0.06 * Math.cos(t * 6.5));
                waves.forEach((wv) => {
                    const u = (t * 0.45 + wv.offset) % 1;
                    wv.m.position.lerpVectors(wv.from, wv.to, u);
                    wv.m.position.y += Math.sin(u * Math.PI) * 0.95;
                    wv.m.lookAt(wv.to);
                    const s = 0.4 + Math.sin(u * Math.PI) * 1.15;
                    wv.m.scale.setScalar(s);
                });
            },
        };
    }

    if (rungId === 12) {
        // 12: Books & Libraries (Society) — 3D Rotunda of Sculpted Open Hardcover Books + Central Obelisk of Law
        const coverMat = createBioSolidMaterial(0x8c3b2b, 0x260c07, 0.2, 0.42);
        const pageMat = createBioSolidMaterial(0xf5ebd6, 0x443318, 0.22, 0.38);
        const goldInkMat = createBioSolidMaterial(0xffc857, 0xcc7a00, 0.85, 0.18);
        const pillarMat = createHardwareMaterial(0xd8c39e, 0.25, 0.32, 0x3b2a10, 0.25);

        // Central inscribed civic obelisk
        const obelisk = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.46, 4.2, 6), pillarMat);
        group.add(obelisk);
        const capstone = new THREE.Mesh(new THREE.ConeGeometry(0.34, 0.55, 6), goldInkMat);
        capstone.position.y = 2.38;
        group.add(capstone);

        // Build a reusable 3D open hardcover book group
        const makeBook = () => {
            const book = new THREE.Group();
            const coverL = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.66, 0.045), coverMat);
            coverL.position.set(-0.22, 0, -0.04);
            coverL.rotation.y = 0.26;
            const coverR = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.66, 0.045), coverMat);
            coverR.position.set(0.22, 0, -0.04);
            coverR.rotation.y = -0.26;

            const pageL = new THREE.Mesh(new THREE.BoxGeometry(0.43, 0.61, 0.07), pageMat);
            pageL.position.set(-0.2, 0, 0.01);
            pageL.rotation.y = 0.24;
            const pageR = new THREE.Mesh(new THREE.BoxGeometry(0.43, 0.61, 0.07), pageMat);
            pageR.position.set(0.2, 0, 0.01);
            pageR.rotation.y = -0.24;

            // Glowing golden embossed lines of script on the pages
            for (let ln = -1; ln <= 1; ln++) {
                const barL = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.035, 0.08), goldInkMat);
                barL.position.set(-0.2, ln * 0.15, 0.015);
                barL.rotation.y = 0.24;
                const barR = barL.clone();
                barR.position.set(0.2, ln * 0.15, 0.015);
                barR.rotation.y = -0.24;
                book.add(barL, barR);
            }
            book.add(coverL, coverR, pageL, pageR);
            return book;
        };

        const books: Array<{ b: THREE.Group; baseY: number; phase: number }> = [];
        for (let tier = 0; tier < 2; tier++) {
            const count = 8;
            const y = (tier - 0.5) * 1.55;
            for (let i = 0; i < count; i++) {
                const a = (i / count) * Math.PI * 2 + tier * (Math.PI / count);
                const R = 2.45;
                const b = makeBook();
                b.position.set(Math.cos(a) * R, y, Math.sin(a) * R);
                b.lookAt(0, y, 0);
                // Face open pages outward slightly so viewer sees the golden pages!
                b.rotateY(Math.PI);
                group.add(b);
                books.push({ b, baseY: y, phase: i * 0.8 + tier });
            }
        }

        return {
            group,
            anchorObject: books[1].b,
            anchorScale: 0.16,
            update(t) {
                books.forEach((bk) => {
                    bk.b.position.y = bk.baseY + Math.sin(t * 1.6 + bk.phase) * 0.07;
                });
            },
        };
    }

    if (rungId === 13) {
        // 13: Computers & Hard Drives — Mirror-Chrome 3D Hard-Drive Platters + Pivoting Read Arm + Silicon CPU Package
        const chromeMat = createHardwareMaterial(0xc8dcf8, 0.94, 0.11, 0x102855, 0.25);
        const spindleMat = createHardwareMaterial(0x4b6584, 0.85, 0.22);
        const trackGlowMat = createBioSolidMaterial(0x4da3ff, 0x1d6bff, 0.95, 0.15);
        const pcbMat = createHardwareMaterial(0x0d2b45, 0.45, 0.32, 0x061626, 0.25);
        const siliconDieMat = createHardwareMaterial(0x2a3950, 0.88, 0.14, 0x3b7cff, 0.35);
        const goldPinMat = createHardwareMaterial(0xffc857, 0.92, 0.18, 0x553300, 0.2);

        // Platter stack assembly (top)
        const platterStack = new THREE.Group();
        platterStack.position.y = 0.62;
        const spindle = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 1.35, 32), spindleMat);
        platterStack.add(spindle);

        for (let p = 0; p < 3; p++) {
            const py = (p - 1) * 0.44;
            const disk = new THREE.Mesh(new THREE.CylinderGeometry(1.95, 1.95, 0.055, 64), chromeMat);
            disk.position.y = py;
            platterStack.add(disk);

            // Glowing concentric magnetic sector tracks on each platter
            for (const tr of [0.85, 1.32, 1.72]) {
                const ring = new THREE.Mesh(new THREE.TorusGeometry(tr, 0.014, 8, 72), trackGlowMat);
                ring.rotation.x = Math.PI / 2;
                ring.position.y = py + 0.032;
                platterStack.add(ring);
            }
        }
        group.add(platterStack);

        // Pivoting Metallic Actuator Arm + Laser Read/Write Head!
        const armPivot = new THREE.Group();
        armPivot.position.set(2.15, 0.62, 0.85);
        const pivotPost = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.26, 1.35, 24), spindleMat);
        armPivot.add(pivotPost);
        let topLaserAnchor: THREE.Object3D = armPivot;
        for (let p = 0; p < 3; p++) {
            const py = (p - 1) * 0.44 + 0.06;
            const finger = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.035, 0.14), goldPinMat);
            finger.position.set(-0.78, py, 0);
            armPivot.add(finger);

            const laserHead = new THREE.Mesh(
                new THREE.SphereGeometry(0.065, 12, 12),
                createBioSolidMaterial(0x70f5ff, 0x00d4ff, 1.3, 0.1),
            );
            laserHead.position.set(-1.52, py - 0.02, 0);
            armPivot.add(laserHead);
            if (p === 2) topLaserAnchor = laserHead;
        }
        group.add(armPivot);

        // Bottom Silicon Microprocessor Substrate & Gold Pins
        const cpuGroup = new THREE.Group();
        cpuGroup.position.y = -1.25;
        const pcb = new THREE.Mesh(new THREE.BoxGeometry(3.5, 0.14, 3.5), pcbMat);
        cpuGroup.add(pcb);
        const die = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.18, 1.45), siliconDieMat);
        die.position.y = 0.12;
        cpuGroup.add(die);

        // Raised golden/cyan data bus traces radiating from the CPU die
        for (let lane = -3; lane <= 3; lane++) {
            const off = lane * 0.24;
            const traceX = new THREE.Mesh(new THREE.BoxGeometry(3.3, 0.03, 0.04), lane % 2 === 0 ? trackGlowMat : goldPinMat);
            traceX.position.set(0, 0.085, off);
            const traceZ = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.03, 3.3), lane % 2 === 0 ? goldPinMat : trackGlowMat);
            traceZ.position.set(off, 0.085, 0);
            cpuGroup.add(traceX, traceZ);
        }
        group.add(cpuGroup);

        return {
            group,
            anchorObject: topLaserAnchor,
            anchorScale: 0.14,
            update(t) {
                platterStack.rotation.y = t * 4.5;
                // Actuator arm seeks rapidly across disk tracks!
                armPivot.rotation.y = 0.35 + Math.sin(t * 2.7) * 0.22 + Math.sin(t * 7.1) * 0.05;
            },
        };
    }

    if (rungId === 14) {
        // 14: The Internet — Solid Shaded 3D Planet Earth Globe + Glowing City Hubs + Fiber Arcs + Satellites
        const { map, bumpMap } = createProceduralEarthTextures();
        const R = 2.22;
        const earthMat = new THREE.MeshStandardMaterial({
            map,
            bumpMap,
            bumpScale: 0.06,
            roughness: 0.76,
            metalness: 0.05,
            envMapIntensity: 0.25,
            emissive: new THREE.Color(0x0a1e3d),
            emissiveIntensity: 0.38,
            transparent: true,
            opacity: 1.0,
        });
        const earth = new THREE.Mesh(new THREE.SphereGeometry(R, 64, 48), earthMat);
        group.add(earth);

        // Subtle atmospheric Fresnel horizon rim!
        const atmoMat = createFresnelShellMaterial(0x4ea8ff, 2.8, 0.02, 0.62);
        atmoMat.userData.keepDepthWriteOff = true;
        group.add(new THREE.Mesh(new THREE.SphereGeometry(R * 1.045, 48, 36), atmoMat));

        // 12 Major Global Internet Hub Beacons on the solid continents
        const hubsDeg: Array<[number, number]> = [
            [-77, 39], [-122, 37], [-46, -23], [0, 51], [12, 48],
            [18, -34], [55, 25], [73, 19], [103, 1], [121, 31], [139, 35], [151, -33],
        ];
        const beaconMat = createBioSolidMaterial(0xffd166, 0xff9900, 1.15, 0.12);
        const beaconGeom = new THREE.SphereGeometry(0.065, 14, 14);
        const beaconMeshes: THREE.Mesh[] = [];
        const hubVecs = hubsDeg.map(([dLon, dLat]) => {
            const lon = (dLon * Math.PI) / 180;
            const lat = (dLat * Math.PI) / 180;
            // Match Three.js SphereGeometry UV mapping
            const phi = (90 - dLat) * (Math.PI / 180);
            const theta = (dLon + 180) * (Math.PI / 180);
            void lon;
            void lat;
            const p = new THREE.Vector3(
                -R * Math.sin(phi) * Math.cos(theta),
                R * Math.cos(phi),
                R * Math.sin(phi) * Math.sin(theta),
            );
            const b = new THREE.Mesh(beaconGeom, beaconMat);
            b.position.copy(p).multiplyScalar(1.01);
            group.add(b);
            beaconMeshes.push(b);
            return p;
        });

        // Solid glowing 3D tubular fiber-optic / laser arcs bridging continents
        const arcMat = createBioSolidMaterial(0xc86bfa, 0x8a2be2, 0.85, 0.2);
        for (let i = 0; i < hubVecs.length; i++) {
            const pA = hubVecs[i];
            const pB = hubVecs[(i + 3) % hubVecs.length];
            const mid = pA.clone().add(pB).normalize().multiplyScalar(R * 1.32);
            const curve = new THREE.QuadraticBezierCurve3(pA, mid, pB);
            group.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 28, 0.02, 8, false), arcMat));
        }

        // Solid 3D Orbiting LEO Satellites with Solar Wings
        const satBodyMat = createHardwareMaterial(0xe0ecff, 0.9, 0.18);
        const wingMat = createHardwareMaterial(0x2868d8, 0.7, 0.2, 0x0a2255, 0.35);
        const sats: Array<{ pivot: THREE.Group; speed: number }> = [];
        for (let s = 0; s < 5; s++) {
            const pivot = new THREE.Group();
            pivot.rotation.set(s * 0.65, s * 1.2, 0.4);
            const sat = new THREE.Group();
            sat.position.set(R * 1.26, 0, 0);
            sat.add(new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.11, 0.16), satBodyMat));
            const wings = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.44, 0.13), wingMat);
            sat.add(wings);
            pivot.add(sat);
            group.add(pivot);
            sats.push({ pivot, speed: 0.65 + s * 0.12 });
        }

        return {
            group,
            anchorObject: beaconMeshes[0],
            anchorScale: 0.13,
            update(t) {
                sats.forEach((st) => {
                    st.pivot.rotation.z = t * st.speed;
                });
            },
        };
    }

    if (rungId === 15) {
        // 15: Artificial Intelligence — 3 Translucent Glass Transformer Tensor Slabs + Attention Rods
        //     converging into a Levitating Refractive Solid 3D Icosahedral Crystal Core!
        const slabGlassMat = createFresnelShellMaterial(0x5a9cff, 1.8, 0.12, 0.68);
        slabGlassMat.userData.keepDepthWriteOff = true;
        const frameMat = createHardwareMaterial(0x4b7bec, 0.82, 0.2, 0x1a3377, 0.4);
        const nodeMat = createBioSolidMaterial(0x70f5ff, 0x2288ff, 0.95, 0.15);
        const beamMat = createBioSolidMaterial(0xc86bfa, 0x7a1fa2, 0.65, 0.25);
        beamMat.opacity = 0.55;
        beamMat.userData.keepDepthWriteOff = true;

        const aiInner = new THREE.Group();
        aiInner.position.set(0.15, 0.16, -0.25);
        aiInner.rotation.y = -0.56;
        group.add(aiInner);

        const zPositions = [-2.15, -0.75, 0.55];
        const layerNodes: THREE.Vector3[][] = [];
        let inputNodeAnchor: THREE.Object3D = aiInner;

        zPositions.forEach((zp, li) => {
            const span = 2.2 - li * 0.42;
            // Solid frosted glass tensor slab + metallic bevel frame
            const slab = new THREE.Mesh(new THREE.BoxGeometry(span, span, 0.08), slabGlassMat);
            slab.position.z = zp;
            aiInner.add(slab);

            const gridN = 4 - li; // 4x4 -> 3x3 -> 2x2 compression!
            const pts: THREE.Vector3[] = [];
            const nGeom = new THREE.SphereGeometry(0.095, 16, 16);
            for (let gx = 0; gx < gridN; gx++) {
                for (let gy = 0; gy < gridN; gy++) {
                    const x = ((gx / Math.max(1, gridN - 1)) - 0.5) * (span * 0.72);
                    const y = ((gy / Math.max(1, gridN - 1)) - 0.5) * (span * 0.72);
                    const p = new THREE.Vector3(x, y, zp);
                    pts.push(p);
                    const nm = new THREE.Mesh(nGeom, nodeMat);
                    nm.position.copy(p);
                    aiInner.add(nm);
                    if (li === 0 && gx === 1 && gy === 2) inputNodeAnchor = nm;
                }
            }
            // Corner frame posts
            const barTop = new THREE.Mesh(new THREE.BoxGeometry(span + 0.08, 0.05, 0.1), frameMat);
            barTop.position.set(0, span / 2, zp);
            const barBot = barTop.clone();
            barBot.position.set(0, -span / 2, zp);
            aiInner.add(barTop, barBot);
            layerNodes.push(pts);
        });

        // Cylindrical attention-weight beams linking tensor slabs
        for (let l = 0; l < layerNodes.length - 1; l++) {
            layerNodes[l].forEach((pA, ia) => {
                layerNodes[l + 1].forEach((pB, ib) => {
                    if ((ia + ib) % 2 === 0) {
                        const beam = createBondCylinder(pA, pB, 0.016, beamMat, 6);
                        aiInner.add(beam);
                    }
                });
            });
        }

        // Levitating Faceted Solid 3D Latent Knowledge Crystal + Inner Plasma Mind Core at z = +1.95
        const crystalGroup = new THREE.Group();
        crystalGroup.position.set(0, 0, 1.95);

        const innerMindMat = createPlasmaOrbMaterial(0xffffff, 0xd980ff);
        const innerMind = new THREE.Mesh(new THREE.SphereGeometry(0.48, 32, 32), innerMindMat);
        crystalGroup.add(innerMind);

        const crystalOuterMat = new THREE.MeshStandardMaterial({
            color: 0x7cb8ff,
            emissive: 0x2a1b6e,
            emissiveIntensity: 0.32,
            roughness: 0.42,
            metalness: 0.08,
            envMapIntensity: 0.3,
            flatShading: true,
            transparent: true,
            opacity: 0.32,
        });
        crystalOuterMat.userData.keepDepthWriteOff = true;
        const crystalMesh = new THREE.Mesh(new THREE.IcosahedronGeometry(0.98, 0), crystalOuterMat);
        crystalMesh.renderOrder = 2;
        crystalGroup.add(crystalMesh);

        const cageMat = createHardwareMaterial(0xffd166, 0.9, 0.15, 0xaa6600, 0.55);
        cageMat.wireframe = true;
        const cageMesh = new THREE.Mesh(new THREE.IcosahedronGeometry(1.0, 0), cageMat);
        cageMesh.renderOrder = 3;
        crystalGroup.add(cageMesh);

        // Final convergence beams from Slab 2 into the Crystal Core
        layerNodes[2].forEach((pA) => {
            aiInner.add(createBondCylinder(pA, crystalGroup.position, 0.025, beamMat, 8));
        });

        aiInner.add(crystalGroup);

        return {
            group,
            anchorObject: inputNodeAnchor,
            anchorScale: 0.15,
            update(t) {
                innerMindMat.uniforms.uTime.value = t * 1.6;
                crystalGroup.rotation.y = t * 0.55;
                crystalGroup.rotation.x = Math.sin(t * 0.8) * 0.25;
            },
        };
    }

    if (rungId === 16) {
        // 16: Autonomous Technosphere — Tiled Solid Hexagonal Reactor Domes on Planetary Horizon + Orbiting Drones
        const hexMat = createHardwareMaterial(0x2c3e55, 0.82, 0.24, 0x0d1b2a, 0.25);
        const coreGlowMat = createBioSolidMaterial(0xffcf56, 0xff9500, 0.95, 0.15);
        const hexGeom = new THREE.CylinderGeometry(0.48, 0.52, 0.24, 6);
        const domeGeom = new THREE.SphereGeometry(0.24, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.5);

        let centerDomeAnchor: THREE.Object3D = group;
        for (let q = -2; q <= 2; q++) {
            for (let r = -2; r <= 2; r++) {
                if (Math.abs(q + r) <= 2) {
                    const x = (q + r * 0.5) * 1.04;
                    const z = r * 0.9;
                    const y = -0.95 + Math.sqrt(Math.max(0.1, 10 - x * x - z * z)) * 0.28;
                    const tile = new THREE.Group();
                    tile.position.set(x, y, z);
                    tile.add(new THREE.Mesh(hexGeom, hexMat));
                    const dome = new THREE.Mesh(domeGeom, coreGlowMat);
                    dome.position.y = 0.12;
                    tile.add(dome);
                    if (q === 0 && r === 0) centerDomeAnchor = dome;
                    group.add(tile);
                }
            }
        }

        const droneMat = createHardwareMaterial(0xe6f0ff, 0.9, 0.15, 0x3377ff, 0.4);
        const drones: Array<{ m: THREE.Mesh; r: number; speed: number; phase: number }> = [];
        for (let d = 0; d < 8; d++) {
            const m = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.34, 4), droneMat);
            m.rotation.x = Math.PI / 2;
            group.add(m);
            drones.push({ m, r: 1.3 + (d % 3) * 0.55, speed: 0.9 + (d % 4) * 0.2, phase: d * 0.8 });
        }

        return {
            group,
            anchorObject: centerDomeAnchor,
            anchorScale: 0.16,
            update(t) {
                drones.forEach((dr) => {
                    const a = t * dr.speed + dr.phase;
                    dr.m.position.set(Math.cos(a) * dr.r, 0.45 + Math.sin(a * 2) * 0.25, Math.sin(a) * dr.r);
                    dr.m.rotation.z = -a;
                });
            },
        };
    }

    if (rungId === 17) {
        // 17: Stellar / Dyson Compute — Churning Solid 3D Fusion Star + 4 Counter-Rotating Rings of Metallic Dyson Collector Panels
        const starMat = createPlasmaOrbMaterial(0xfff6cc, 0xff8811);
        const star = new THREE.Mesh(new THREE.SphereGeometry(0.98, 48, 48), starMat);
        group.add(star);

        const coronaMat = createFresnelShellMaterial(0xffaa33, 2.0, 0.08, 0.72);
        coronaMat.userData.keepDepthWriteOff = true;
        group.add(new THREE.Mesh(new THREE.SphereGeometry(1.16, 36, 36), coronaMat));

        const panelMat = createHardwareMaterial(0xffd166, 0.92, 0.16, 0x442800, 0.3);
        const panelGeom = new THREE.BoxGeometry(0.28, 0.18, 0.035);
        const swarmRings: THREE.Group[] = [];

        let firstPanelAnchor: THREE.Object3D = group;
        for (let ring = 0; ring < 4; ring++) {
            const rg = new THREE.Group();
            const rad = 1.68 + ring * 0.38;
            rg.rotation.set((ring * 0.62) - 0.8, ring * 0.8, 0);
            const panelCount = 14 + ring * 4;
            for (let p = 0; p < panelCount; p++) {
                const a = (p / panelCount) * Math.PI * 2;
                const tile = new THREE.Mesh(panelGeom, panelMat);
                tile.position.set(Math.cos(a) * rad, 0, Math.sin(a) * rad);
                tile.lookAt(0, 0, 0);
                if (ring === 0 && p === 0) firstPanelAnchor = tile;
                rg.add(tile);
            }
            group.add(rg);
            swarmRings.push(rg);
        }

        return {
            group,
            anchorObject: firstPanelAnchor,
            anchorScale: 0.13,
            update(t) {
                starMat.uniforms.uTime.value = t * 1.4;
                swarmRings.forEach((rg, idx) => {
                    rg.rotation.y += 0.005 * (idx % 2 === 0 ? 1 : -1);
                });
            },
        };
    }

    // 18: Reversible / Omega Mind — Pitch-Black 3D Black-Hole Event Horizon + Glowing Accretion Disk
    //     enclosed inside a Solid Gold-and-Crystal 4D Tesseract Hypercube!
    const horizonMat = new THREE.MeshBasicMaterial({ color: 0x020205, transparent: true, opacity: 1.0 });
    group.add(new THREE.Mesh(new THREE.SphereGeometry(0.68, 36, 36), horizonMat));

    const photonRimMat = createFresnelShellMaterial(0xffe49e, 2.2, 0.04, 0.92);
    photonRimMat.userData.keepDepthWriteOff = true;
    group.add(new THREE.Mesh(new THREE.SphereGeometry(0.73, 36, 36), photonRimMat));

    const diskMat = createBioSolidMaterial(0xffc966, 0xff7b00, 0.9, 0.18);
    const disk = new THREE.Mesh(new THREE.TorusGeometry(1.05, 0.06, 12, 72), diskMat);
    disk.scale.set(1, 1, 0.25);
    disk.rotation.x = Math.PI * 0.42;
    group.add(disk);

    // 4D Projected Solid Tesseract Frame (16 solid gold vertex spheres + 32 solid crystalline struts)
    const tesseract = new THREE.Group();
    const strutMat = createHardwareMaterial(0xe8d5a7, 0.88, 0.15, 0x554422, 0.35);
    const cornerMat = createBioSolidMaterial(0xffffff, 0xffd166, 0.85, 0.12);
    const cornerGeom = new THREE.SphereGeometry(0.095, 16, 16);

    let innerVertexAnchor: THREE.Object3D = tesseract;
    const pts4D: THREE.Vector3[] = [];
    for (let mask = 0; mask < 16; mask++) {
        const x = mask & 1 ? 1 : -1;
        const y = mask & 2 ? 1 : -1;
        const z = mask & 4 ? 1 : -1;
        const w = mask & 8 ? 1 : -1;
        const s = w > 0 ? 2.05 : 1.02;
        const p = new THREE.Vector3(x * s, y * s, z * s);
        pts4D.push(p);
        const node = new THREE.Mesh(cornerGeom, cornerMat);
        node.position.copy(p);
        if (mask === 7) innerVertexAnchor = node;
        tesseract.add(node);
    }
    for (let a = 0; a < 16; a++) {
        for (let bit = 0; bit < 4; bit++) {
            const b = a ^ (1 << bit);
            if (a < b) {
                tesseract.add(createBondCylinder(pts4D[a], pts4D[b], 0.028, strutMat, 10));
            }
        }
    }
    group.add(tesseract);

    return {
        group,
        anchorObject: innerVertexAnchor,
        anchorScale: 0.14,
        update(t) {
            tesseract.rotation.y = t * 0.22;
            tesseract.rotation.x = Math.sin(t * 0.35) * 0.2;
            disk.rotation.z = t * 1.2;
        },
    };
}
