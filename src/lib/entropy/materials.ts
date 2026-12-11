import * as THREE from 'three';

export interface StageDiorama {
    group: THREE.Group;
    /** Called every rendered frame while visible (`weight` is 0..1 visibility blend) */
    update: (time: number, weight: number) => void;
}

/**
 * Custom Fresnel translucent shell shader (iJEP-style biological membrane / hadron bag / orbital cloud).
 * Renders a crystal-clear center so interior solid structures (quarks inside a proton, nucleus &
 * organelles inside a cell, core inside an AI crystal) remain sharply visible, while edges glow
 * with rich 3D curvature and rim highlights.
 */
export function createFresnelShellMaterial(
    hexOrColor: THREE.ColorRepresentation,
    rimPower = 2.4,
    baseOpacity = 0.08,
    rimOpacity = 0.72,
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
                // Subtle top-left studio specular glint
                vec3 keyDir = normalize(vec3(0.55, 0.75, 0.45));
                vec3 halfVec = normalize(keyDir + normalize(vViewDir));
                float spec = pow(max(dot(normalize(vNormalW), halfVec), 0.0), 28.0);

                vec3 col = uColor * (0.85 + 0.45 * fresnel) * uPulse + vec3(1.0) * (spec * 0.55);
                float alpha = (uBaseOpacity + fresnel * uRimOpacity + spec * 0.25) * uFade;
                gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.95));
            }
        `,
    });
}

/**
 * Animated plasma / subsurface-lit solid sphere shader for elementary particles (Quarks, Stars, Hearth Fire).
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
                float fresnel = pow(1.0 - ndv, 2.0);

                // Animated 3D surface turbulence bands
                vec3 p = vLocalPos * 3.2;
                float band = 0.5 + 0.5 * sin(p.x * 2.4 + uTime * 2.6 + cos(p.y * 2.7 - uTime * 2.1) + sin(p.z * 2.5 + uTime * 1.7));

                vec3 keyDir = normalize(vec3(0.5, 0.8, 0.6));
                float diff = 0.35 + 0.65 * max(dot(n, keyDir), 0.0);
                float spec = pow(max(dot(reflect(-keyDir, n), v), 0.0), 22.0);

                vec3 base = mix(uCoreColor, uRimColor, clamp(fresnel * 0.75 + band * 0.28, 0.0, 1.0));
                vec3 finalCol = base * (diff * 0.85 + 0.45) + uRimColor * (fresnel * 0.55) + vec3(1.0) * (spec * 0.48);
                gl_FragColor = vec4(finalCol, uFade);
            }
        `,
    });
}

/** Glossy tactile ceramic / molecular / subsurface PBR material (iJEP structural biology aesthetic) */
export function createBioSolidMaterial(
    color: THREE.ColorRepresentation,
    emissive: THREE.ColorRepresentation = 0x000000,
    emissiveIntensity = 0.18,
    roughness = 0.24,
): THREE.MeshPhysicalMaterial {
    return new THREE.MeshPhysicalMaterial({
        color,
        emissive,
        emissiveIntensity,
        roughness,
        metalness: 0.06,
        clearcoat: 0.65,
        clearcoatRoughness: 0.2,
        transparent: true,
        opacity: 1.0,
    });
}

/** Metallic silicon / chrome / precision hardware PBR material */
export function createHardwareMaterial(
    color: THREE.ColorRepresentation,
    metalness = 0.85,
    roughness = 0.18,
    emissive: THREE.ColorRepresentation = 0x000000,
    emissiveIntensity = 0.1,
): THREE.MeshStandardMaterial {
    return new THREE.MeshStandardMaterial({
        color,
        metalness,
        roughness,
        emissive,
        emissiveIntensity,
        transparent: true,
        opacity: 1.0,
    });
}

/** Helper to recursively fade all materials inside a StageDiorama group during cross-scale transitions */
export function setDioramaOpacity(group: THREE.Group, fade: number) {
    const clamped = Math.max(0, Math.min(1, fade));
    group.visible = clamped > 0.005;
    if (!group.visible) return;

    group.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (!mesh.material) return;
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
                // Keep depthWrite active when mostly opaque so solid 3D occlusion looks crisp!
                if (!m.userData.keepDepthWriteOff) {
                    m.depthWrite = clamped > 0.45 && (m.userData.baseOpacity as number) > 0.85;
                }
            }
        }
    });
}

/** Helper to build a smooth 3D cylinder rod between two 3D points (covalent bonds, gluon tubes, struts) */
export function createBondCylinder(
    pA: THREE.Vector3,
    pB: THREE.Vector3,
    radius: number,
    material: THREE.Material,
    radialSegments = 14,
): THREE.Mesh {
    const dir = new THREE.Vector3().subVectors(pB, pA);
    const len = dir.length();
    const geom = new THREE.CylinderGeometry(radius, radius, len, radialSegments, 1);
    const mesh = new THREE.Mesh(geom, material);
    mesh.position.copy(pA).add(pB).multiplyScalar(0.5);
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
    return mesh;
}
