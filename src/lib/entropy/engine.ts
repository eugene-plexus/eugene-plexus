import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { isolateSubtreeMaterials, setDioramaOpacity, type StageDiorama } from './materials';
import { buildEarlyDiorama } from './models-early';
import { buildLateDiorama } from './models-late';
import type { RungSpec } from './rungs';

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

    private dioramaCache = new Map<number, StageDiorama>();
    private visibleDioramaIds = new Set<number>();

    private shockwaveMesh: THREE.Mesh | null = null;
    private shockwaveMat: THREE.ShaderMaterial | null = null;
    private starMat: THREE.PointsMaterial | null = null;

    private activeList: RungSpec[] = [];

    private currentZ = 0;
    private targetZ = 0;

    // 360-degree interactive camera orbit + zoom distance + vertical framing offset
    private yaw = 0.08;
    private pitch = 0.16;
    private targetYaw = 0.08;
    private targetPitch = 0.16;
    private zoomFactor = 1.0;
    private targetZoomFactor = 1.0;
    private stageOffsetY = 0.62;
    private targetStageOffsetY = 0.62;
    // 1.0 at Stage 1 (Quantum Fields) so camera sits dead-center between top Boson & bottom Fermion fields
    private fieldCorridorWeight = 1.0;
    private userHasOrbited = false;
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
        this.camera.position.set(0, 0, 10.2);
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
        this.renderer.toneMappingExposure = 0.92;

        this.initStudioLighting();
        this.initStarfield();
        this.initShockwaveRing();
        if (!this.isSoftwareRenderer) {
            this.initPostProcessing();
        }
        this.attachInteractions();
        this.resize();
        this.syncMorphAttributes(0, 0);
    }

    private initStudioLighting() {
        // Grounded matte sculptural lighting (rich shadow falloff, zero frontal Phong wash)
        const hemi = new THREE.HemisphereLight(0xc2d8f2, 0x0b0a14, 0.46);
        this.scene.add(hemi);

        const keyLight = new THREE.DirectionalLight(0xf2f6ff, 1.02);
        keyLight.position.set(5.5, 7.5, 5.5);
        this.scene.add(keyLight);

        this.rimLight = new THREE.DirectionalLight(0x56c4ff, 0.68);
        this.rimLight.position.set(-6.0, 3.5, -5.5);
        this.scene.add(this.rimLight);

        this.fillPointLight = new THREE.PointLight(0xffcf70, 0.24, 14);
        this.fillPointLight.position.set(-3.2, -2.0, 2.8);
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

    private getDiorama(rung: RungSpec): StageDiorama {
        let dio = this.dioramaCache.get(rung.id);
        if (!dio) {
            dio = rung.id <= 8 ? buildEarlyDiorama(rung.id, this.isSoftwareRenderer) : buildLateDiorama(rung.id);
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
            opacity: 0.36,
            depthWrite: false,
            blending: THREE.AdditiveBlending,
        });
        this.scene.add(new THREE.Points(starGeom, this.starMat));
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

        this.bloomPass = new UnrealBloomPass(new THREE.Vector2(w, h), 0.16, 0.28, 0.9);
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
            if (Math.abs(dx) > 1 || Math.abs(dy) > 1) {
                this.userHasOrbited = true;
            }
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

    public getTargetZ(): number {
        return this.targetZ;
    }

    public markDirty() {
        this.dirty = true;
    }

    public triggerCatalystPulse(hexColor: string) {
        this.shockwaveProgress = 0;
        this.dirty = true;
        if (this.shockwaveMat) {
            (this.shockwaveMat.uniforms.uColor.value as THREE.Color).set(hexColor);
        }
    }

    public resetView() {
        this.targetYaw = 0.08;
        this.targetPitch = 0.16;
        this.targetZoomFactor = 1.0;
        this.userHasOrbited = false;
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

    private syncMorphAttributes(z: number, elapsed: number) {
        if (!this.webglSupported) return;
        const maxIdx = Math.max(0, this.activeList.length - 1);
        const clamped = Math.max(0, Math.min(maxIdx, z));
        const idxA = Math.min(maxIdx, Math.floor(clamped));
        const idxB = Math.min(maxIdx, idxA + 1);
        const mix = clamped - idxA;

        const rA = this.activeList[idxA];
        const rB = this.activeList[idxB];
        if (!rA || !rB) return;

        // Dead-center camera framing weight at Stage 1 (Quantum Fields, id === 1) so the top Boson field
        // sits overhead above the camera and the bottom Fermion field sits below the camera!
        const interpRungId = rA.id + (rB.id - rA.id) * mix;
        this.fieldCorridorWeight = smoothstep(0.0, 1.0, Math.max(0, 1.0 - Math.abs(interpRungId - 1.0)));

        const nextVisible = new Set<number>();
        const dioA = this.getDiorama(rA);

        if (idxA === idxB || mix < 0.002) {
            nextVisible.add(rA.id);
            dioA.group.position.set(0, 0, 0);
            dioA.group.scale.setScalar(1.0);
            setDioramaOpacity(dioA.group, 1.0);
            dioA.update(elapsed, 1.0, 1.0);
        } else {
            const dioB = this.getDiorama(rB);

            if (dioB.handlesIncomingTransition) {
                // Multi-body physical assembly transition (Stages 1 -> 2 -> 3 -> 4 -> 5 -> 6):
                // Stage B renders the full multi-constituent binding / covalent cloud hybridization / DNA docking!
                nextVisible.add(rB.id);
                dioB.group.position.set(0, 0, 0);
                dioB.group.scale.setScalar(1.0);
                setDioramaOpacity(dioB.group, 1.0);
                dioB.update(elapsed, 1.0, mix);

                // Smooth handoff from Stage A:
                // - 3 -> 4 shares identical 12-hadron coordinates at mix = 0 so Stage 4 takes over at 0.002.
                // - 6 -> 7 shrinks Stage 6's DNA double helix & protein ribbon directly into the Organelle's
                //   internal mtDNA nucleoid seat while 2,400 folded proteins assemble around it!
                if (rA.id === 6 && rB.id === 7) {
                    const fadeA = 1.0 - smoothstep(0.7, 0.94, mix);
                    if (fadeA > 0.006) {
                        nextVisible.add(rA.id);
                        this.solidModelsGroup.updateMatrixWorld(true);
                        this.slotWorldVec.set(0, 0, 0);
                        if (dioB.anchorObject && dioB.anchorObject !== dioB.group) {
                            dioB.anchorObject.getWorldPosition(this.slotWorldVec);
                            this.solidModelsGroup.worldToLocal(this.slotWorldVec);
                        }
                        const glide = smoothstep(0.0, 0.86, mix);
                        const slotScale = dioB.anchorScale ?? 0.18;
                        dioA.group.position.copy(this.slotWorldVec).multiplyScalar(glide);
                        dioA.group.scale.setScalar(Math.pow(slotScale, glide));
                        setDioramaOpacity(dioA.group, fadeA);
                        dioA.update(elapsed, fadeA, 1.0);
                    }
                } else if (!(rA.id === 3 && rB.id === 4)) {
                    const fadeWindow = rA.id === 1 ? 0.36 : rA.id === 2 ? 0.32 : 0.28;
                    const fadeA = 1.0 - smoothstep(0.0, fadeWindow, mix);
                    if (fadeA > 0.006) {
                        nextVisible.add(rA.id);
                        const shrinkFactor = rA.id === 4 ? 0.42 : rA.id === 5 ? 0.62 : 0.0;
                        const outScaleA = 1.0 - smoothstep(0.0, 0.34, mix) * shrinkFactor;
                        dioA.group.position.set(0, 0, 0);
                        dioA.group.scale.setScalar(outScaleA);
                        setDioramaOpacity(dioA.group, fadeA);
                        dioA.update(elapsed, fadeA, 1.0);
                    }
                }
            } else {
                // Constituent-socket logarithmic optical zoom (Stages 6 -> 7 .. 17 -> 18, and -1 -> 0 -> 1):
                nextVisible.add(rA.id);
                nextVisible.add(rB.id);

                dioB.group.visible = true;
                dioB.group.position.set(0, 0, 0);
                dioB.group.scale.setScalar(1.0);
                const fadeB = smoothstep(0.06, 0.72, mix);
                setDioramaOpacity(dioB.group, fadeB);
                dioB.update(elapsed, fadeB, 1.0);

                this.solidModelsGroup.updateMatrixWorld(true);
                this.slotWorldVec.set(0, 0, 0);
                if (dioB.anchorObject && dioB.anchorObject !== dioB.group) {
                    dioB.anchorObject.getWorldPosition(this.slotWorldVec);
                    this.solidModelsGroup.worldToLocal(this.slotWorldVec);
                }
                const slotScale = Math.max(0.1, Math.min(0.95, dioB.anchorScale ?? 0.17));

                const e = smoothstep(0.0, 1.0, mix);
                const scaleA = Math.pow(slotScale, e);
                const scaleB = scaleA / slotScale;

                dioB.group.scale.setScalar(scaleB);
                dioB.group.position.copy(this.slotWorldVec).multiplyScalar(-(1.0 - e) * scaleB);
                if (dioB.anchorObject && dioB.anchorObject !== dioB.group) {
                    setDioramaOpacity(dioB.anchorObject, smoothstep(0.64, 0.97, mix));
                }

                const fadeA = 1.0 - smoothstep(0.56, 0.96, mix);
                dioA.group.scale.setScalar(scaleA);
                dioA.group.position.copy(this.slotWorldVec).multiplyScalar(e * scaleB);
                setDioramaOpacity(dioA.group, fadeA);
                if (fadeA > 0.01) {
                    dioA.update(elapsed, fadeA, 1.0);
                }
            }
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

            const instant = this.reducedMotion || this.isSoftwareRenderer;
            const dz = this.targetZ - this.currentZ;
            const zMoving = Math.abs(dz) > 0.0004;
            if (zMoving) {
                this.currentZ = instant ? this.targetZ : this.currentZ + dz * Math.min(1, dt * 8.5);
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

            if (this.autoRotate && !this.isDragging) {
                // Keep camera spin subtle inside the Quantum Fields corridor, normal 3D turntable on solid stages
                const rotRate = 0.14 * (1.0 - 0.72 * this.fieldCorridorWeight);
                this.targetYaw += dt * rotRate;
            }

            const effectiveBasePitch = this.userHasOrbited
                ? this.targetPitch
                : this.targetPitch * (1.0 - this.fieldCorridorWeight);
            const pointerScale = 1.0 - 0.65 * this.fieldCorridorWeight;
            const targetY = this.targetYaw + (this.reducedMotion ? 0 : this.pointerNormX * 0.12 * pointerScale);
            const targetP = effectiveBasePitch + (this.reducedMotion ? 0 : this.pointerNormY * 0.08 * pointerScale);

            const camEase = instant ? 1 : Math.min(1, dt * 6.5);
            this.yaw += (targetY - this.yaw) * camEase;
            this.pitch += (targetP - this.pitch) * camEase;
            if (Math.abs(targetY - this.yaw) > 0.002 || Math.abs(targetP - this.pitch) > 0.002) {
                this.dirty = true;
            }

            this.rootGroup.rotation.y = this.yaw;
            this.rootGroup.rotation.x = this.pitch;

            const zoomEase = instant ? 1 : Math.min(1, dt * 8.0);
            this.zoomFactor += (this.targetZoomFactor - this.zoomFactor) * zoomEase;
            this.stageOffsetY += (this.targetStageOffsetY - this.stageOffsetY) * zoomEase;
            if (
                Math.abs(this.targetZoomFactor - this.zoomFactor) > 0.002 ||
                Math.abs(this.targetStageOffsetY - this.stageOffsetY) > 0.002
            ) {
                this.dirty = true;
            }

            // Dead-center vertical alignment on Stage 1 (top Boson field above camera, bottom Fermion field below)
            this.rootGroup.position.y = this.stageOffsetY * (1.0 - this.fieldCorridorWeight);

            const mix = this.currentZ - Math.floor(this.currentZ);
            const baseDist = ((this.camera.userData.baseDist as number) || 10.2) * this.zoomFactor;
            this.camera.position.z = baseDist + Math.sin(mix * Math.PI) * 0.45;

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
