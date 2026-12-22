import * as THREE from 'three';

export interface StageDiorama {
    group: THREE.Group;
    /**
     * Steady equilibrium Object3D inside THIS stage that the PREVIOUS stage physically becomes
     * when zooming out from (N - 1) -> N (used for stages 7..18).
     */
    anchorObject?: THREE.Object3D;
    /** Scale of the previous stage relative to this stage when seated at `anchorObject` */
    anchorScale?: number;
    /**
     * When true, THIS diorama renders the entire continuous multi-body physical transition
     * from Stage (N - 1) at `assemblyMix = 0` to Stage N at `assemblyMix = 1`
     * (e.g. 12 separated quark-filled Protons binding into an opaque Atomic Nucleus,
     * 14 full Atoms morphing their electron clouds into shared covalent Molecular bonds,
     * or 28 full Molecules docking into the DNA Double Helix).
     */
    handlesIncomingTransition?: boolean;
    /** Called every rendered frame while visible (`assemblyMix` is 0..1 incoming assembly progress, 1 at rest) */
    update: (time: number, weight: number, assemblyMix?: number) => void;
}

let brownianEnabled = true;

export function setBrownianEnabled(enabled: boolean) {
    brownianEnabled = enabled;
}

export function isBrownianEnabled(): boolean {
    return brownianEnabled;
}

/**
 * Multi-harmonic non-repeating 3D Brownian thermal/quantum jitter vector.
 * Uses incommensurate irrational frequencies so motion feels genuinely stochastic and lively
 * rather than smooth "ping-pong" sinusoidal bobbing. Returns (0,0,0) when Brownian toggle is off.
 */
export function brownianOffset(
    time: number,
    seed: number,
    speed = 1.0,
    amplitude = 0.05,
    out = new THREE.Vector3(),
): THREE.Vector3 {
    if (!brownianEnabled) {
        return out.set(0, 0, 0);
    }
    const t = time * speed;
    const s1 = seed * 13.71;
    const s2 = seed * 29.37;
    const s3 = seed * 47.83;

    const dx =
        0.52 * Math.sin(t * 17.3 + s1) +
        0.31 * Math.cos(t * 31.7 - s2) +
        0.17 * Math.sin(t * 53.1 + s3);
    const dy =
        0.52 * Math.cos(t * 19.9 + s2) +
        0.31 * Math.sin(t * 37.3 + s3) +
        0.17 * Math.cos(t * 59.7 - s1);
    const dz =
        0.52 * Math.sin(t * 23.1 - s3) +
        0.31 * Math.cos(t * 41.9 + s1) +
        0.17 * Math.sin(t * 67.3 + s2);

    return out.set(dx * amplitude, dy * amplitude, dz * amplitude);
}

/**
 * Soft matte Fresnel translucent shell shader (no hard white Phong specular hot-spot).
 * Crystal-clear center with velvety glowing edges for membranes, hadron shells, and quantum fields.
 */
export function createFresnelShellMaterial(
    hexOrColor: THREE.ColorRepresentation,
    rimPower = 2.3,
    baseOpacity = 0.07,
    rimOpacity = 0.68,
): THREE.ShaderMaterial {
    return new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        side: THREE.FrontSide,
        blending: THREE.NormalBlending,
        uniforms: {
            uColor: { value: new THREE.Color(hexOrColor) },
            uRimPower: { value: rimPower },
            uBaseOpacity: { value: baseOpacity },
            uRimOpacity: { value: rimOpacity },
            uPulse: { value: 1.0 },
            uFade: { value: 1.0 },
        },
        vertexShader: /* glsl */ `
            varying vec3 vNormalW;
            varying vec3 vViewDir;
            void main() {
                vec4 worldPos = modelMatrix * vec4(position, 1.0);
                vNormalW = normalize(mat3(modelMatrix) * normal);
                vViewDir = normalize(cameraPosition - worldPos.xyz);
                gl_Position = projectionMatrix * viewMatrix * worldPos;
            }
        `,
        fragmentShader: /* glsl */ `
            uniform vec3 uColor;
            uniform float uRimPower;
            uniform float uBaseOpacity;
            uniform float uRimOpacity;
            uniform float uPulse;
            uniform float uFade;
            varying vec3 vNormalW;
            varying vec3 vViewDir;
            void main() {
                float ndv = clamp(dot(normalize(vNormalW), normalize(vViewDir)), 0.0, 1.0);
                float fresnel = pow(1.0 - ndv, uRimPower);

                vec3 col = uColor * (0.82 + 0.42 * fresnel) * uPulse;
                float alpha = (uBaseOpacity + fresnel * uRimOpacity) * uFade;
                gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.92));
            }
        `,
    });
}

/**
 * Velvety subsurface-lit energy orb shader for Quarks, Stars, and Hearth Flame
 * (zero plastic Phong white specular glare—pure inner plasma turbulence + soft rim wrap).
 */
export function createPlasmaOrbMaterial(
    coreColor: THREE.ColorRepresentation,
    rimColor: THREE.ColorRepresentation,
): THREE.ShaderMaterial {
    return new THREE.ShaderMaterial({
        transparent: true,
        uniforms: {
            uCoreColor: { value: new THREE.Color(coreColor) },
            uRimColor: { value: new THREE.Color(rimColor) },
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
            uniform float uTime;
            uniform vec3 uRimColor;
            uniform float uFade;
            varying vec3 vNormalW;
            varying vec3 vViewDir;
            varying vec3 vLocalPos;

            void main() {
                vec3 n = normalize(vNormalW);
                vec3 v = normalize(vViewDir);
                float ndv = clamp(dot(n, v), 0.0, 1.0);
                float fresnel = pow(1.0 - ndv, 2.1);

                // Fast 3D internal plasma turbulence
                vec3 p = vLocalPos * 3.8;
                float band = 0.5 + 0.5 * sin(p.x * 2.6 + uTime * 4.2 + cos(p.y * 2.9 - uTime * 3.5) + sin(p.z * 2.7 + uTime * 3.1));

                // Soft subsurface wrap diffuse (no glossy white specular dot!)
                vec3 keyDir = normalize(vec3(0.45, 0.75, 0.55));
                float wrapDiff = 0.52 + 0.48 * clamp((dot(n, keyDir) + 0.45) / 1.45, 0.0, 1.0);

                vec3 base = mix(uCoreColor, uRimColor, clamp(fresnel * 0.65 + band * 0.26, 0.0, 1.0));
                vec3 finalCol = base * wrapDiff + uRimColor * (fresnel * 0.35);
                gl_FragColor = vec4(finalCol, uFade);
            }
        `,
    });
}

/**
 * Velvety matte / soft-clay biological & molecular PBR material (deep sculptural shadow contrast, zero plastic Phong glare).
 */
export function createBioSolidMaterial(
    color: THREE.ColorRepresentation,
    emissive: THREE.ColorRepresentation = 0x000000,
    emissiveIntensity = 0.05,
    roughness = 0.82,
): THREE.MeshStandardMaterial {
    return new THREE.MeshStandardMaterial({
        color,
        emissive,
        emissiveIntensity: Math.min(0.28, emissiveIntensity),
        roughness: Math.max(0.74, roughness),
        metalness: 0.02,
        envMapIntensity: 0.14,
        transparent: true,
        opacity: 1.0,
    });
}

/** Dark-satin anodized hardware material (crisp geometric facets without bright Phong specular wash) */
export function createHardwareMaterial(
    color: THREE.ColorRepresentation,
    metalness = 0.45,
    roughness = 0.62,
    emissive: THREE.ColorRepresentation = 0x000000,
    emissiveIntensity = 0.05,
): THREE.MeshStandardMaterial {
    return new THREE.MeshStandardMaterial({
        color,
        metalness: Math.min(0.52, metalness),
        roughness: Math.max(0.54, roughness),
        envMapIntensity: 0.2,
        emissive,
        emissiveIntensity: Math.min(0.22, emissiveIntensity),
        transparent: true,
        opacity: 1.0,
    });
}

/** Clone materials on a specific target anchor subtree once so its socket handoff opacity never affects sibling meshes */
export function isolateSubtreeMaterials(root: THREE.Object3D) {
    if (root.userData.materialsIsolated) return;
    root.userData.materialsIsolated = true;
    root.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (!mesh.material) return;
        if (Array.isArray(mesh.material)) {
            mesh.material = mesh.material.map((m) => {
                const c = m.clone();
                c.userData = { ...m.userData };
                return c;
            });
        } else {
            const orig = mesh.material;
            const c = orig.clone();
            c.userData = { ...orig.userData };
            mesh.material = c;
        }
    });
}

/** Recursively fade all materials inside an Object3D/Group during cross-scale transitions */
export function setDioramaOpacity(group: THREE.Object3D, fade: number) {
    const clamped = Math.max(0, Math.min(1, fade));
    group.visible = clamped > 0.005;
    if (!group.visible) return;

    group.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (!mesh.material) return;
        const pts = obj as THREE.Points;
        if (pts.isPoints) {
            const pm = pts.material as THREE.ShaderMaterial | THREE.PointsMaterial;
            if ((pm as THREE.ShaderMaterial).isShaderMaterial && (pm as THREE.ShaderMaterial).uniforms?.uFade) {
                (pm as THREE.ShaderMaterial).uniforms.uFade.value = clamped;
            } else {
                if (pm.userData.baseOpacity === undefined) pm.userData.baseOpacity = pm.opacity;
                pm.transparent = true;
                pm.opacity = (pm.userData.baseOpacity as number) * clamped;
            }
            return;
        }
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const m of mats) {
            const sm = m as THREE.ShaderMaterial;
            if (sm.isShaderMaterial && sm.uniforms?.uFade) {
                sm.uniforms.uFade.value = clamped;
            } else {
                if (m.userData.baseOpacity === undefined) {
                    m.userData.baseOpacity = m.opacity;
                }
                m.transparent = true;
                m.opacity = (m.userData.baseOpacity as number) * clamped;
                if (!m.userData.keepDepthWriteOff) {
                    m.depthWrite = clamped > 0.45 && (m.userData.baseOpacity as number) > 0.85;
                }
            }
        }
    });
}

/** Update an existing cylinder mesh to connect two moving 3D endpoints (for live Brownian bonds & gluon tubes!) */
export function updateBondCylinder(mesh: THREE.Mesh, pA: THREE.Vector3, pB: THREE.Vector3) {
    const dir = new THREE.Vector3().subVectors(pB, pA);
    const len = Math.max(0.001, dir.length());
    mesh.position.copy(pA).add(pB).multiplyScalar(0.5);
    const baseLen = (mesh.userData.baseLen as number) || 1;
    mesh.scale.set(1, len / baseLen, 1);
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.divideScalar(len));
}

/** Build a smooth 3D cylinder rod between two 3D points */
export function createBondCylinder(
    pA: THREE.Vector3,
    pB: THREE.Vector3,
    radius: number,
    material: THREE.Material,
    radialSegments = 14,
): THREE.Mesh {
    const dir = new THREE.Vector3().subVectors(pB, pA);
    const len = Math.max(0.001, dir.length());
    const geom = new THREE.CylinderGeometry(radius, radius, len, radialSegments, 1);
    const mesh = new THREE.Mesh(geom, material);
    mesh.userData.baseLen = len;
    mesh.position.copy(pA).add(pB).multiplyScalar(0.5);
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.divideScalar(len));
    return mesh;
}
