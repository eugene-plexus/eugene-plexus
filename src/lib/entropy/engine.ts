import * as THREE from 'three';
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
import { ALL_RUNGS, type RungSpec } from './rungs';
import {
    FILAMENT_FRAGMENT_SHADER,
    FILAMENT_VERTEX_SHADER,
    PARTICLE_FRAGMENT_SHADER,
    PARTICLE_VERTEX_SHADER,
} from './shaders';

export class ObservatoryEngine {
    public readonly webglSupported: boolean = false;

    private canvas: HTMLCanvasElement;
    private renderer: THREE.WebGLRenderer | null = null;
    private composer: EffectComposer | null = null;
    private bloomPass: UnrealBloomPass | null = null;
    private scene: THREE.Scene;
    private camera: THREE.PerspectiveCamera;
    private rootGroup: THREE.Group;

    private bufferCache = new Map<number, RungGeometryBuffers>();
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

    // 360-degree interactive camera orbit + subtle pointer parallax
    private yaw = 0.18;
    private pitch = 0.14;
    private targetYaw = 0.18;
    private targetPitch = 0.14;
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
    private isSoftwareRenderer = false;
    private reducedMotion = false;
    private dirty = true;

    private onFrameCallback?: (interpolatedZ: number) => void;

    constructor(canvas: HTMLCanvasElement, initialList: RungSpec[], onFrame?: (z: number) => void) {
        this.canvas = canvas;
        this.activeList = initialList;
        this.onFrameCallback = onFrame;

        this.scene = new THREE.Scene();
        this.camera = new THREE.PerspectiveCamera(46, 1, 0.1, 120);
        this.camera.position.set(0, 0, 8.6);
        this.rootGroup = new THREE.Group();
        this.scene.add(this.rootGroup);

        try {
            this.renderer = new THREE.WebGLRenderer({
                canvas: this.canvas,
                antialias: false,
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
        this.renderer.toneMappingExposure = 1.08;

        // Pre-build all 20 deterministic 3D rung VBO attributes (~20ms total)
        for (const rung of ALL_RUNGS) {
            this.bufferCache.set(rung.id, buildRungBuffers(rung));
        }

        this.initStarfield();
        this.initMorphingSculpture(dpr);
        this.initShockwaveRing();
        if (!this.isSoftwareRenderer) {
            this.initPostProcessing();
        }
        this.attachInteractions();
        this.resize();
        this.bindRungPair(0, Math.min(1, this.activeList.length - 1));
    }

    private getBuffers(rung: RungSpec): RungGeometryBuffers {
        let buf = this.bufferCache.get(rung.id);
        if (!buf) {
            buf = buildRungBuffers(rung);
            this.bufferCache.set(rung.id, buf);
        }
        return buf;
    }

    private initStarfield() {
        const starCount = 3400;
        const starPos = new Float32Array(starCount * 3);
        let seed = 424242;
        const nextRand = () => {
            seed = (seed * 1664525 + 1013904223) >>> 0;
            return seed / 4294967296;
        };
        for (let i = 0; i < starCount; i++) {
            const u = nextRand() * Math.PI * 2;
            const v = Math.acos(2 * nextRand() - 1);
            const r = 13 + nextRand() * 28;
            starPos[i * 3] = r * Math.sin(v) * Math.cos(u);
            starPos[i * 3 + 1] = r * Math.sin(v) * Math.sin(u);
            starPos[i * 3 + 2] = r * Math.cos(v);
        }
        const starGeom = new THREE.BufferGeometry();
        starGeom.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
        this.starMat = new THREE.PointsMaterial({
            color: 0x8fb8ff,
            size: 0.085,
            transparent: true,
            opacity: 0.42,
            depthWrite: false,
            blending: THREE.AdditiveBlending,
        });
        const stars = new THREE.Points(starGeom, this.starMat);
        this.scene.add(stars);
    }

    private initMorphingSculpture(dpr: number) {
        const first = this.getBuffers(this.activeList[0]);

        // 1. Primary 36,000-particle GPU morphing cloud
        this.particleGeom = new THREE.BufferGeometry();
        this.particleGeom.setAttribute('position', first.posAttr);
        this.particleGeom.setAttribute('aPosB', first.posAttr);
        this.particleGeom.setAttribute('aColA', first.colAttr);
        this.particleGeom.setAttribute('aColB', first.colAttr);
        this.particleGeom.setAttribute('aMetaA', first.metaAttr);
        this.particleGeom.setAttribute('aMetaB', first.metaAttr);
        this.particleGeom.setAttribute('aAnchorB', first.anchorAttr);
        // Large bounding sphere so custom vertex-morphed points are never frustum-culled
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
                uBaseScale: { value: 46.0 },
            },
        });

        const points = new THREE.Points(this.particleGeom, this.particleMat);
        points.frustumCulled = false;
        if (this.isSoftwareRenderer) {
            this.particleGeom.setDrawRange(0, Math.floor(PARTICLE_COUNT / 3));
        }
        this.rootGroup.add(points);

        // 2. Structural binding filaments ("The Glue")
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

        // Ensure unused PARTICLE_COUNT import stays referenced cleanly for strict checks
        void PARTICLE_COUNT;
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

        this.bloomPass = new UnrealBloomPass(new THREE.Vector2(w, h), 0.44, 0.38, 0.56);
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
        this.syncMorphAttributes(clamped);
    }

    /** Set target continuous depth z (set immediate=true while dragging slider for crisp 1:1 response) */
    public setTargetZ(z: number, immediate = false) {
        const clamped = Math.max(0, Math.min(this.activeList.length - 1, z));
        this.targetZ = clamped;
        this.dirty = true;
        if (immediate) {
            this.currentZ = clamped;
            this.syncMorphAttributes(clamped);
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
        this.targetYaw = 0.18;
        this.targetPitch = 0.14;
        this.autoRotate = !this.reducedMotion;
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

    private syncMorphAttributes(z: number) {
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
        if (rA && rB) {
            const bgA = rA.palette.bg;
            const bgB = rB.palette.bg;
            this.bgColor.setRGB(
                bgA[0] + (bgB[0] - bgA[0]) * mix,
                bgA[1] + (bgB[1] - bgA[1]) * mix,
                bgA[2] + (bgB[2] - bgA[2]) * mix,
            );
            this.scene.background = this.bgColor;
            if (this.starMat) {
                const pA = rA.palette.primary;
                const pB = rB.palette.primary;
                this.starMat.color.setRGB(
                    0.45 + (pA[0] + (pB[0] - pA[0]) * mix) * 0.55,
                    0.45 + (pA[1] + (pB[1] - pA[1]) * mix) * 0.55,
                    0.55 + (pA[2] + (pB[2] - pA[2]) * mix) * 0.45,
                );
            }
        }
    }

    public resize() {
        const w = Math.max(1, window.innerWidth);
        const h = Math.max(1, window.innerHeight);
        const dpr = this.isSoftwareRenderer ? 1 : Math.min(window.devicePixelRatio || 1, 2);

        this.camera.aspect = w / h;
        // Frame sculpture cleanly in the open observatory window between top HUD and bottom dock
        const portraitBoost = w < 640 ? 1.32 : 1.0;
        this.camera.userData.baseDist = 9.2 * portraitBoost;
        this.camera.position.y = w < 640 ? -0.15 : -0.22;
        this.camera.updateProjectionMatrix();

        if (!this.renderer) return;
        this.renderer.setPixelRatio(dpr);
        this.renderer.setSize(w, h, false);
        this.composer?.setSize(w, h);
        this.bloomPass?.setSize(w, h);
        if (this.particleMat) {
            this.particleMat.uniforms.uPixelRatio.value = dpr;
            this.particleMat.uniforms.uBaseScale.value = w < 640 ? 13.5 : 17.5;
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

            // Smooth spring-damped z interpolation
            const dz = this.targetZ - this.currentZ;
            const zMoving = Math.abs(dz) > 0.0004;
            if (zMoving) {
                this.currentZ += dz * Math.min(1, dt * 8.5);
                this.dirty = true;
            } else if (this.currentZ !== this.targetZ) {
                this.currentZ = this.targetZ;
                this.dirty = true;
            }
            this.syncMorphAttributes(this.currentZ);
            this.onFrameCallback?.(this.currentZ);

            if (!this.webglSupported || !this.renderer) return;

            // Under software rasterization / reduced motion, render on-demand when state changes
            if ((this.isSoftwareRenderer || this.reducedMotion) && !this.dirty && !this.isDragging) {
                return;
            }
            this.dirty = false;

            const elapsed = now * 0.001;
            if (this.particleMat) this.particleMat.uniforms.uTime.value = elapsed;
            if (this.filamentMat) this.filamentMat.uniforms.uTime.value = elapsed;

            if (this.autoRotate && !this.isDragging) {
                this.targetYaw += dt * 0.11;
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

            // Subtle camera pullback arc during layer transitions
            const mix = this.currentZ - Math.floor(this.currentZ);
            const baseDist = (this.camera.userData.baseDist as number) || 9.2;
            this.camera.position.z = baseDist + Math.sin(mix * Math.PI) * 0.65;

            // Catalyst radial shockwave animation
            if (!this.reducedMotion && this.shockwaveProgress < 1 && this.shockwaveMesh && this.shockwaveMat) {
                this.shockwaveProgress = Math.min(1, this.shockwaveProgress + dt * 0.95);
                const s = 0.8 + this.shockwaveProgress * 5.2;
                this.shockwaveMesh.scale.set(s, s, 1);
                this.shockwaveMat.uniforms.uOpacity.value = (1 - this.shockwaveProgress) * 0.28;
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
        this.renderer?.dispose();
    }
}
