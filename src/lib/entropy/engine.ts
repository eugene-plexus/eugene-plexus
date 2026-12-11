import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import {
    buildRungBuffers,
    FILAMENT_SEGMENTS,
    PARTICLE_COUNT,
    type RungGeometryBuffers,
} from './formations';
import { isolateSubtreeMaterials, setDioramaOpacity, type StageDiorama } from './materials';
import { buildEarlyDiorama } from './models-early';
import { buildLateDiorama } from './models-late';
import type { RungSpec } from './rungs';
import {
    FILAMENT_FRAGMENT_SHADER,
    FILAMENT_VERTEX_SHADER,
    PARTICLE_FRAGMENT_SHADER,
    PARTICLE_VERTEX_SHADER,
} from './shaders';

function smoothstep(edge0: number, edge1: number, x: number): number {
    const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
    return t * t * (3 - 2 * t);
}

export class ObservatoryEngine {
    public readonly webglSupported: boolean = false;

    private canvas: HTMLCanvasElement;
    private renderer: THREE.WebGLRenderer | null = null;
    private composer: EffectComposer | null = null;
    private bloomPass: UnrealBloomPass | null = null;
    private pmremTarget: THREE.WebGLRenderTarget | null = null;

    private scene: THREE.Scene;
    private camera: THREE.PerspectiveCamera;
    private rootGroup: THREE.Group;
    private solidModelsGroup: THREE.Group;

    private rimLight: THREE.DirectionalLight | null = null;
    private fillPointLight: THREE.PointLight | null = null;

    private bufferCache = new Map<number, RungGeometryBuffers>();
    private dioramaCache = new Map<number, StageDiorama>();
    private visibleDioramaIds = new Set<number>();

    private particleGeom: THREE.BufferGeometry | null = null;
    private particleMat: THREE.ShaderMaterial | null = null;
    private filamentGeom: THREE.BufferGeometry | null = null;
    private filamentMat: THREE.ShaderMaterial | null = null;
    private shockwaveMesh: THREE.Mesh | null = null;
    private shockwaveMat: THREE.ShaderMaterial | null = null;
    private starMat: THREE.PointsMaterial | null = null;

    private activeList: RungSpec[] = [];
    private boundIdA: number | null = null;
    private boundIdB: number | null = null;

    private currentZ = 0;
    private targetZ = 0;

    // 360-degree interactive camera orbit + zoom distance + vertical framing offset
    private yaw = 0.22;
    private pitch = 0.16;
    private targetYaw = 0.22;
    private targetPitch = 0.16;
    private zoomFactor = 1.0;
    private targetZoomFactor = 1.0;
    private stageOffsetY = 0.62;
    private targetStageOffsetY = 0.62;
    private autoRotate = true;
    private isDragging = false;
    private dragStartX = 0;
    private dragStartY = 0;
    private pointerNormX = 0;
    private pointerNormY = 0;

    private shockwaveProgress = 1.0;
    private rafId = 0;
    private lastTime = 0;
    private bgColor = new THREE.Color(0.015, 0.026, 0.048);
    private slotWorldVec = new THREE.Vector3();
    private isSoftwareRenderer = false;
    private reducedMotion = false;
    private dirty = true;

    private onFrameCallback?: (interpolatedZ: number) => void;

    constructor(canvas: HTMLCanvasElement, initialList: RungSpec[], onFrame?: (z: number) => void) {
        this.canvas = canvas;
        this.activeList = initialList;
        this.onFrameCallback = onFrame;

        this.scene = new THREE.Scene();
        this.camera = new THREE.PerspectiveCamera(44, 1, 0.1, 120);
        this.camera.position.set(0, -0.18, 9.0);
        this.rootGroup = new THREE.Group();
        this.solidModelsGroup = new THREE.Group();
        this.rootGroup.add(this.solidModelsGroup);
        this.scene.add(this.rootGroup);

        try {
            this.renderer = new THREE.WebGLRenderer({
                canvas: this.canvas,
                antialias: true,
                powerPreference: 'high-performance',
                alpha: false,
            });
            this.webglSupported = true;
        } catch {
            this.webglSupported = false;
            return;
        }

        // Detect CPU software rasterizers (e.g. headless CI SwiftShader / llvmpipe) and reduced-motion preference
        try {
            const gl = this.renderer.getContext();
            const dbg = gl.getExtension('WEBGL_debug_renderer_info');
            const rendererName = dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL)) : '';
            this.isSoftwareRenderer = /SwiftShader|llvmpipe|Software/i.test(rendererName);
        } catch {
            this.isSoftwareRenderer = false;
        }
        this.reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
        if (this.reducedMotion) {
            this.autoRotate = false;
        }

        const dpr = this.isSoftwareRenderer ? 1 : Math.min(window.devicePixelRatio || 1, 2);
        this.renderer.setPixelRatio(dpr);
        this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
        this.renderer.toneMappingExposure = 1.12;

        this.initStudioLighting();
        this.initStarfield();
        this.initAmbientAura(dpr);
        this.initShockwaveRing();
        if (!this.isSoftwareRenderer) {
            this.initPostProcessing();
        }
        this.attachInteractions();
        this.resize();
        this.syncMorphAttributes(0, 0);
    }

    private initStudioLighting() {
        // 3-point cinema lighting + IBL environment reflections so solid spheres, glass membranes,
        // chrome platters, and molecular bonds gleam with rich 3D depth (iJEP Studio aesthetic)
        const hemi = new THREE.HemisphereLight(0xd4e8ff, 0x161224, 1.15);
        this.scene.add(hemi);

        const keyLight = new THREE.DirectionalLight(0xf4f8ff, 1.35);
        keyLight.position.set(5.5, 7.5, 6.5);
        this.scene.add(keyLight);

        this.rimLight = new THREE.DirectionalLight(0x56c4ff, 1.25);
        this.rimLight.position.set(-6.0, 3.5, -5.5);
        this.scene.add(this.rimLight);

        this.fillPointLight = new THREE.PointLight(0xffcf70, 0.95, 16);
        this.fillPointLight.position.set(0, 0.4, 2.6);
        this.scene.add(this.fillPointLight);

        if (this.renderer && !this.isSoftwareRenderer) {
            const pmrem = new THREE.PMREMGenerator(this.renderer);
            const roomEnv = new RoomEnvironment();
            this.pmremTarget = pmrem.fromScene(roomEnv, 0.04);
            this.scene.environment = this.pmremTarget.texture;
            roomEnv.dispose();
            pmrem.dispose();
        }
    }

    private getBuffers(rung: RungSpec): RungGeometryBuffers {
        let buf = this.bufferCache.get(rung.id);
        if (!buf) {
            buf = buildRungBuffers(rung);
            this.bufferCache.set(rung.id, buf);
        }
        return buf;
    }

    private getDiorama(rung: RungSpec): StageDiorama {
        let dio = this.dioramaCache.get(rung.id);
        if (!dio) {
            dio = rung.id <= 8 ? buildEarlyDiorama(rung.id) : buildLateDiorama(rung.id);
            if (dio.anchorObject && dio.anchorObject !== dio.group) {
                isolateSubtreeMaterials(dio.anchorObject);
            }
            dio.group.visible = false;
            this.solidModelsGroup.add(dio.group);
            this.dioramaCache.set(rung.id, dio);
        }
        return dio;
    }

    private initStarfield() {
        const starCount = 3200;
        const starPos = new Float32Array(starCount * 3);
        let seed = 424242;
        const nextRand = () => {
            seed = (seed * 1664525 + 1013904223) >>> 0;
            return seed / 4294967296;
        };
        for (let i = 0; i < starCount; i++) {
            const u = nextRand() * Math.PI * 2;
            const v = Math.acos(2 * nextRand() - 1);
            const r = 14 + nextRand() * 28;
            starPos[i * 3] = r * Math.sin(v) * Math.cos(u);
            starPos[i * 3 + 1] = r * Math.sin(v) * Math.sin(u);
            starPos[i * 3 + 2] = r * Math.cos(v);
        }
        const starGeom = new THREE.BufferGeometry();
        starGeom.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
        this.starMat = new THREE.PointsMaterial({
            color: 0x8fb8ff,
            size: 0.08,
            transparent: true,
            opacity: 0.38,
            depthWrite: false,
            blending: THREE.AdditiveBlending,
        });
        this.scene.add(new THREE.Points(starGeom, this.starMat));
    }

    private initAmbientAura(dpr: number) {
        const first = this.getBuffers(this.activeList[0]);

        // Delicate supporting particle field (9,000 ambient quantum/energy sparks around the solid 3D hero models)
        this.particleGeom = new THREE.BufferGeometry();
        this.particleGeom.setAttribute('position', first.posAttr);
        this.particleGeom.setAttribute('aPosB', first.posAttr);
        this.particleGeom.setAttribute('aColA', first.colAttr);
        this.particleGeom.setAttribute('aColB', first.colAttr);
        this.particleGeom.setAttribute('aMetaA', first.metaAttr);
        this.particleGeom.setAttribute('aMetaB', first.metaAttr);
        this.particleGeom.setAttribute('aAnchorB', first.anchorAttr);
        this.particleGeom.setDrawRange(0, this.isSoftwareRenderer ? 3000 : Math.floor(PARTICLE_COUNT / 4));
        this.particleGeom.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 25);

        this.particleMat = new THREE.ShaderMaterial({
            vertexShader: PARTICLE_VERTEX_SHADER,
            fragmentShader: PARTICLE_FRAGMENT_SHADER,
            transparent: true,
            depthWrite: false,
            blending: THREE.AdditiveBlending,
            uniforms: {
                uMix: { value: 0 },
                uTime: { value: 0 },
                uPixelRatio: { value: dpr },
                uBaseScale: { value: 14.0 },
            },
        });

        const points = new THREE.Points(this.particleGeom, this.particleMat);
        points.frustumCulled = false;
        this.rootGroup.add(points);

        // Transition energy filaments (subtle shimmer primarily during morph transitions)
        this.filamentGeom = new THREE.BufferGeometry();
        const progArr = new Float32Array(FILAMENT_SEGMENTS * 2);
        for (let i = 0; i < FILAMENT_SEGMENTS; i++) {
            progArr[i * 2] = (i % 16) / 16;
            progArr[i * 2 + 1] = ((i % 16) + 1) / 16;
        }
        this.filamentGeom.setAttribute('position', first.linePosAttr);
        this.filamentGeom.setAttribute('aLinePosB', first.linePosAttr);
        this.filamentGeom.setAttribute('aLineColA', first.lineColAttr);
        this.filamentGeom.setAttribute('aLineColB', first.lineColAttr);
        this.filamentGeom.setAttribute('aLineProgress', new THREE.BufferAttribute(progArr, 1));
        this.filamentGeom.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 25);

        this.filamentMat = new THREE.ShaderMaterial({
            vertexShader: FILAMENT_VERTEX_SHADER,
            fragmentShader: FILAMENT_FRAGMENT_SHADER,
            transparent: true,
            depthWrite: false,
            blending: THREE.AdditiveBlending,
            uniforms: {
                uMix: { value: 0 },
                uTime: { value: 0 },
            },
        });

        const lines = new THREE.LineSegments(this.filamentGeom, this.filamentMat);
        lines.frustumCulled = false;
        this.rootGroup.add(lines);
    }

    private initShockwaveRing() {
        const ringGeom = new THREE.PlaneGeometry(2.4, 2.4);
        this.shockwaveMat = new THREE.ShaderMaterial({
            side: THREE.DoubleSide,
            transparent: true,
            depthWrite: false,
            blending: THREE.AdditiveBlending,
            uniforms: {
                uColor: { value: new THREE.Color(0xffcf70) },
                uOpacity: { value: 0 },
            },
            vertexShader: /* glsl */ `
                varying vec2 vUv;
                void main() {
                    vUv = uv * 2.0 - 1.0;
                    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
                }
            `,
            fragmentShader: /* glsl */ `
                uniform vec3 uColor;
                uniform float uOpacity;
                varying vec2 vUv;
                void main() {
                    float r = length(vUv);
                    float wave = exp(-pow((r - 0.82) * 16.0, 2.0));
                    gl_FragColor = vec4(uColor, wave * uOpacity);
                }
            `,
        });
        this.shockwaveMesh = new THREE.Mesh(ringGeom, this.shockwaveMat);
        this.shockwaveMesh.rotation.x = -0.38;
        this.scene.add(this.shockwaveMesh);
    }

    private initPostProcessing() {
        if (!this.renderer) return;
        const w = Math.max(1, this.canvas.clientWidth || window.innerWidth);
        const h = Math.max(1, this.canvas.clientHeight || window.innerHeight);

        this.composer = new EffectComposer(this.renderer);
        const renderPass = new RenderPass(this.scene, this.camera);
        this.composer.addPass(renderPass);

        // Refined high-threshold HDR bloom: highlights emissive cores while keeping solid 3D shading crisp
        this.bloomPass = new UnrealBloomPass(new THREE.Vector2(w, h), 0.34, 0.36, 0.72);
        this.composer.addPass(this.bloomPass);

        const outputPass = new OutputPass();
        this.composer.addPass(outputPass);
    }

    private attachInteractions() {
        this.canvas.addEventListener('pointerdown', (e: PointerEvent) => {
            this.isDragging = true;
            this.autoRotate = false;
            this.dragStartX = e.clientX;
            this.dragStartY = e.clientY;
            this.canvas.setPointerCapture(e.pointerId);
        });

        window.addEventListener('pointermove', (e: PointerEvent) => {
            const w = Math.max(1, window.innerWidth);
            const h = Math.max(1, window.innerHeight);
            this.pointerNormX = (e.clientX / w - 0.5) * 2;
            this.pointerNormY = (e.clientY / h - 0.5) * 2;

            if (!this.isDragging) return;
            const dx = e.clientX - this.dragStartX;
            const dy = e.clientY - this.dragStartY;
            this.dragStartX = e.clientX;
            this.dragStartY = e.clientY;
            this.targetYaw += dx * 0.0065;
            this.targetPitch = Math.max(-1.15, Math.min(1.15, this.targetPitch + dy * 0.0065));
            this.dirty = true;
        });

        const endDrag = () => {
            this.isDragging = false;
        };
        window.addEventListener('pointerup', endDrag);
        window.addEventListener('pointercancel', endDrag);
    }

    public setRungList(newList: RungSpec[], newZ: number) {
        this.activeList = newList;
        const clamped = Math.max(0, Math.min(newList.length - 1, newZ));
        this.currentZ = clamped;
        this.targetZ = clamped;
        this.boundIdA = null;
        this.boundIdB = null;
        this.dirty = true;
        this.syncMorphAttributes(clamped, performance.now() * 0.001);
    }

    public setTargetZ(z: number, immediate = false) {
        const clamped = Math.max(0, Math.min(this.activeList.length - 1, z));
        this.targetZ = clamped;
        this.dirty = true;
        if (immediate) {
            this.currentZ = clamped;
            this.syncMorphAttributes(clamped, performance.now() * 0.001);
        }
    }

    public getCurrentZ(): number {
        return this.currentZ;
    }

    public triggerCatalystPulse(hexColor: string) {
        this.shockwaveProgress = 0;
        this.dirty = true;
        if (this.shockwaveMat) {
            (this.shockwaveMat.uniforms.uColor.value as THREE.Color).set(hexColor);
        }
    }

    public resetView() {
        this.targetYaw = 0.22;
        this.targetPitch = 0.16;
        this.targetZoomFactor = 1.0;
        this.autoRotate = !this.reducedMotion;
        this.dirty = true;
    }

    /** Adjust camera distance multiplier (< 1 zooms closer, > 1 zooms back from the model) */
    public adjustZoom(deltaFactor: number): number {
        this.targetZoomFactor = Math.max(0.48, Math.min(2.35, this.targetZoomFactor * deltaFactor));
        this.dirty = true;
        return this.targetZoomFactor;
    }

    /** Shift 3D model upward when bottom info card is open so the card never blocks it */
    public setCardHidden(hidden: boolean) {
        this.targetStageOffsetY = hidden ? 0.05 : 0.62;
        this.dirty = true;
    }

    private bindRungPair(idxA: number, idxB: number) {
        if (!this.particleGeom || !this.filamentGeom) return;
        const rA = this.activeList[idxA];
        const rB = this.activeList[idxB];
        if (!rA || !rB) return;
        if (this.boundIdA === rA.id && this.boundIdB === rB.id) return;

        const bufA = this.getBuffers(rA);
        const bufB = this.getBuffers(rB);

        this.particleGeom.setAttribute('position', bufA.posAttr);
        this.particleGeom.setAttribute('aPosB', bufB.posAttr);
        this.particleGeom.setAttribute('aColA', bufA.colAttr);
        this.particleGeom.setAttribute('aColB', bufB.colAttr);
        this.particleGeom.setAttribute('aMetaA', bufA.metaAttr);
        this.particleGeom.setAttribute('aMetaB', bufB.metaAttr);
        this.particleGeom.setAttribute('aAnchorB', bufB.anchorAttr);

        this.filamentGeom.setAttribute('position', bufA.linePosAttr);
        this.filamentGeom.setAttribute('aLinePosB', bufB.linePosAttr);
        this.filamentGeom.setAttribute('aLineColA', bufA.lineColAttr);
        this.filamentGeom.setAttribute('aLineColB', bufB.lineColAttr);

        this.boundIdA = rA.id;
        this.boundIdB = rB.id;
    }

    private syncMorphAttributes(z: number, elapsed: number) {
        if (!this.webglSupported) return;
        const maxIdx = Math.max(0, this.activeList.length - 1);
        const clamped = Math.max(0, Math.min(maxIdx, z));
        const idxA = Math.min(maxIdx, Math.floor(clamped));
        const idxB = Math.min(maxIdx, idxA + 1);
        const mix = clamped - idxA;

        this.bindRungPair(idxA, idxB);

        if (this.particleMat) this.particleMat.uniforms.uMix.value = mix;
        if (this.filamentMat) this.filamentMat.uniforms.uMix.value = mix;

        const rA = this.activeList[idxA];
        const rB = this.activeList[idxB];
        if (!rA || !rB) return;

        // Update solid 3D dioramas with locked piece-into-whole logarithmic optical zoom!
        const nextVisible = new Set<number>();
        const dioA = this.getDiorama(rA);

        if (idxA === idxB || mix < 0.002) {
            nextVisible.add(rA.id);
            dioA.group.position.set(0, 0, 0);
            dioA.group.scale.setScalar(1.0);
            setDioramaOpacity(dioA.group, 1.0);
            dioA.update(elapsed, 1.0);
        } else {
            const dioB = this.getDiorama(rB);
            nextVisible.add(rA.id);
            nextVisible.add(rB.id);

            // 1. Place Stage B temporarily at identity and advance its animation so moving
            //    targets (proton in spinning nucleus, nucleotide on DNA, laser track, etc.)
            //    report their exact live 3D coordinates!
            dioB.group.visible = true;
            dioB.group.position.set(0, 0, 0);
            dioB.group.scale.setScalar(1.0);
            const fadeB = smoothstep(0.06, 0.72, mix);
            dioB.update(elapsed, fadeB);

            // 2. Measure the target constituent piece's live offset inside solidModelsGroup
            this.solidModelsGroup.updateMatrixWorld(true);
            this.slotWorldVec.set(0, 0, 0);
            if (dioB.anchorObject && dioB.anchorObject !== dioB.group) {
                dioB.anchorObject.getWorldPosition(this.slotWorldVec);
                this.solidModelsGroup.worldToLocal(this.slotWorldVec);
            }
            const slotScale = Math.max(0.1, Math.min(0.95, dioB.anchorScale ?? 0.17));

            // 3. Exact logarithmic zoom locking Stage A onto its constituent seat inside Stage B:
            //    At all e in [0,1]: posA == posB + slotPos * scaleB  AND  scaleA == slotScale * scaleB
            const e = smoothstep(0.0, 1.0, mix);
            const scaleA = Math.pow(slotScale, e);
            const scaleB = scaleA / slotScale;

            dioB.group.scale.setScalar(scaleB);
            dioB.group.position.copy(this.slotWorldVec).multiplyScalar(-(1.0 - e) * scaleB);
            setDioramaOpacity(dioB.group, fadeB);
            // Keep the single target socket inside Stage B transparent until Stage A arrives in place,
            // so you see Stage A's internal detail (quarks in the proton, nucleus in the atom, clusters in
            // the organelle) sitting unobstructed inside Stage B right up until handoff!
            if (dioB.anchorObject && dioB.anchorObject !== dioB.group) {
                setDioramaOpacity(dioB.anchorObject, smoothstep(0.64, 0.97, mix));
            }

            // Stage A stays crisp & opaque while shrinking into its exact seat inside Stage B,
            // then hands off seamlessly to Stage B's native sub-piece over the final stretch
            const fadeA = 1.0 - smoothstep(0.56, 0.96, mix);
            dioA.group.scale.setScalar(scaleA);
            dioA.group.position.copy(this.slotWorldVec).multiplyScalar(e * scaleB);
            setDioramaOpacity(dioA.group, fadeA);
            if (fadeA > 0.01) dioA.update(elapsed, fadeA);
        }

        // Hide any previously visible dioramas no longer active
        for (const oldId of this.visibleDioramaIds) {
            if (!nextVisible.has(oldId)) {
                const oldDio = this.dioramaCache.get(oldId);
                if (oldDio) oldDio.group.visible = false;
            }
        }
        this.visibleDioramaIds = nextVisible;

        // Smoothly grade background void & studio rim lighting to match Era palette
        const bgA = rA.palette.bg;
        const bgB = rB.palette.bg;
        this.bgColor.setRGB(
            bgA[0] + (bgB[0] - bgA[0]) * mix,
            bgA[1] + (bgB[1] - bgA[1]) * mix,
            bgA[2] + (bgB[2] - bgA[2]) * mix,
        );
        this.scene.background = this.bgColor;

        const pA = rA.palette.primary;
        const pB = rB.palette.primary;
        const rimR = pA[0] + (pB[0] - pA[0]) * mix;
        const rimG = pA[1] + (pB[1] - pA[1]) * mix;
        const rimB = pA[2] + (pB[2] - pA[2]) * mix;
        this.rimLight?.color.setRGB(rimR, rimG, rimB);

        const acA = rA.palette.accent;
        const acB = rB.palette.accent;
        this.fillPointLight?.color.setRGB(
            acA[0] + (acB[0] - acA[0]) * mix,
            acA[1] + (acB[1] - acA[1]) * mix,
            acA[2] + (acB[2] - acA[2]) * mix,
        );

        if (this.starMat) {
            this.starMat.color.setRGB(0.45 + rimR * 0.55, 0.45 + rimG * 0.55, 0.55 + rimB * 0.45);
        }
    }

    public resize() {
        const w = Math.max(1, window.innerWidth);
        const h = Math.max(1, window.innerHeight);
        const dpr = this.isSoftwareRenderer ? 1 : Math.min(window.devicePixelRatio || 1, 2);

        this.camera.aspect = w / h;
        const portraitBoost = w < 640 ? 1.38 : 1.0;
        this.camera.userData.baseDist = 10.2 * portraitBoost;
        this.camera.position.y = 0;
        this.camera.updateProjectionMatrix();

        if (!this.renderer) return;
        this.renderer.setPixelRatio(dpr);
        this.renderer.setSize(w, h, false);
        this.composer?.setSize(w, h);
        this.bloomPass?.setSize(w, h);
        if (this.particleMat) {
            this.particleMat.uniforms.uPixelRatio.value = dpr;
            this.particleMat.uniforms.uBaseScale.value = w < 640 ? 11.0 : 14.0;
        }
        this.dirty = true;
    }

    public start() {
        if (this.rafId) return;
        this.lastTime = performance.now();
        const tick = (now: number) => {
            this.rafId = requestAnimationFrame(tick);
            const dt = Math.min(0.05, (now - this.lastTime) * 0.001);
            this.lastTime = now;
            const elapsed = now * 0.001;

            const dz = this.targetZ - this.currentZ;
            const zMoving = Math.abs(dz) > 0.0004;
            if (zMoving) {
                this.currentZ += dz * Math.min(1, dt * 8.5);
                this.dirty = true;
            } else if (this.currentZ !== this.targetZ) {
                this.currentZ = this.targetZ;
                this.dirty = true;
            }

            this.onFrameCallback?.(this.currentZ);

            if (!this.webglSupported || !this.renderer) return;

            // Under software rasterization / reduced motion, render on-demand when state changes
            if ((this.isSoftwareRenderer || this.reducedMotion) && !this.dirty && !this.isDragging) {
                return;
            }
            this.dirty = false;

            this.syncMorphAttributes(this.currentZ, elapsed);

            if (this.particleMat) this.particleMat.uniforms.uTime.value = elapsed;
            if (this.filamentMat) this.filamentMat.uniforms.uTime.value = elapsed;

            if (this.autoRotate && !this.isDragging) {
                this.targetYaw += dt * 0.14;
            }

            const targetY = this.targetYaw + (this.reducedMotion ? 0 : this.pointerNormX * 0.12);
            const targetP = this.targetPitch + (this.reducedMotion ? 0 : this.pointerNormY * 0.08);
            this.yaw += (targetY - this.yaw) * Math.min(1, dt * 6.0);
            this.pitch += (targetP - this.pitch) * Math.min(1, dt * 6.0);
            if (Math.abs(targetY - this.yaw) > 0.002 || Math.abs(targetP - this.pitch) > 0.002) {
                this.dirty = true;
            }

            this.rootGroup.rotation.y = this.yaw;
            this.rootGroup.rotation.x = this.pitch;

            this.zoomFactor += (this.targetZoomFactor - this.zoomFactor) * Math.min(1, dt * 8.0);
            this.stageOffsetY += (this.targetStageOffsetY - this.stageOffsetY) * Math.min(1, dt * 8.0);
            if (
                Math.abs(this.targetZoomFactor - this.zoomFactor) > 0.002 ||
                Math.abs(this.targetStageOffsetY - this.stageOffsetY) > 0.002
            ) {
                this.dirty = true;
            }
            this.rootGroup.position.y = this.stageOffsetY;

            const mix = this.currentZ - Math.floor(this.currentZ);
            const baseDist = ((this.camera.userData.baseDist as number) || 10.2) * this.zoomFactor;
            this.camera.position.z = baseDist + Math.sin(mix * Math.PI) * 0.55;

            if (!this.reducedMotion && this.shockwaveProgress < 1 && this.shockwaveMesh && this.shockwaveMat) {
                this.shockwaveProgress = Math.min(1, this.shockwaveProgress + dt * 0.95);
                const s = 0.8 + this.shockwaveProgress * 5.2;
                this.shockwaveMesh.scale.set(s, s, 1);
                this.shockwaveMat.uniforms.uOpacity.value = (1 - this.shockwaveProgress) * 0.25;
                this.dirty = true;
            } else if (this.shockwaveMat) {
                this.shockwaveMat.uniforms.uOpacity.value = 0;
            }

            if (this.composer) {
                this.composer.render();
            } else {
                this.renderer.render(this.scene, this.camera);
            }
        };
        this.rafId = requestAnimationFrame(tick);
    }

    public destroy() {
        if (this.rafId) cancelAnimationFrame(this.rafId);
        this.rafId = 0;
        this.pmremTarget?.dispose();
        this.renderer?.dispose();
    }
}
