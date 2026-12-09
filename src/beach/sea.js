// The sea, and the light patterns on the sand under it.
import * as THREE from 'three';
import { DEEP, SHALLOW, FOAM, HORIZON } from './palette.js';
import { SEA, height, tideLevel } from './terrain.js';
import { scene, camera } from './world.js';

const { sin } = Math;
const { smoothstep } = THREE.MathUtils;

// ---- SEA -------------------------------------------------------------------
// A flat-shaded plane whose vertices move every frame. The whole surface rises and falls,
// so the waterline washes up and down the slope; it turns white where the water is shallow.
const waterGeo = new THREE.PlaneGeometry(160, 100, 160, 100).rotateX(-Math.PI / 2).translate(0, 0, 40);
export const waterPos = waterGeo.attributes.position;
export const floor = [];   // ground height under each water vertex
for (let i = 0; i < waterPos.count; i++) floor.push(height(waterPos.getX(i), waterPos.getZ(i)));
// colour AND alpha per vertex (4 numbers), so the water can be clearer in some places than others
waterGeo.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(waterPos.count * 4), 4));
const water = new THREE.Mesh(waterGeo, new THREE.MeshPhongMaterial({
    vertexColors: true, flatShading: true, transparent: true,
    shininess: 90, specular: '#ffffff',   // sun glints on the facets
}));
scene.add(water);

// ---- LIGHT PATTERNS ON THE SAND UNDER THE WATER (caustics) -----------------
// A thin sheet lying on the sea floor near the shore, drawing moving bright lines (added on top of
// the sand's colour). They show only where the water covers the sand and fade out as it gets deep.
// The pattern is the well-known "water turbulence" shader by joltz0r on Shadertoy.
const causticGeo = new THREE.PlaneGeometry(160, 44, 320, 88).rotateX(-Math.PI / 2).translate(0, 0, 10);
const causticPos = causticGeo.attributes.position;
for (let i = 0; i < causticPos.count; i++) causticPos.setY(i, height(causticPos.getX(i), causticPos.getZ(i)) + 0.02);
const caustics = new THREE.Mesh(causticGeo, new THREE.ShaderMaterial({
    uniforms: { time: { value: 0 }, level: { value: SEA }, strength: { value: 0.35 } },
    vertexShader: `
        varying vec3 vWorld;
        void main() {
            vWorld = (modelMatrix * vec4(position, 1.0)).xyz;
            gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
        }`,
    fragmentShader: `
        uniform float time, level, strength;
        varying vec3 vWorld;
        const float TAU = 6.28318530718;
        float caustic(vec2 p, float t) {
            vec2 i = p;
            float c = 1.0, inten = 0.005;
            for (int n = 0; n < 4; n++) {
                float tt = t * (1.0 - (3.5 / float(n + 1)));
                i = p + vec2(cos(tt - i.x) + sin(tt + i.y), sin(tt - i.y) + cos(tt + i.x));
                c += 1.0 / length(vec2(p.x / (sin(i.x + tt) / inten), p.y / (cos(i.y + tt) / inten)));
            }
            c /= 4.0;
            c = 1.17 - pow(c, 1.4);
            return pow(abs(c), 8.0);
        }
        void main() {
            float depth = level - vWorld.y;
            float show = smoothstep(0.03, 0.2, depth) * (1.0 - smoothstep(0.8, 2.5, depth));   // shallow water only
            vec2 p = mod(vWorld.xz * 0.45, TAU) - 250.0;   // pattern repeats about every 14 m
            float light = clamp(caustic(p, time * 0.5 + 23.0), 0.0, 1.0);
            gl_FragColor = vec4(vec3(1.0, 0.98, 0.92) * light * show * strength, 1.0);
        }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
}));
caustics.renderOrder = -1;   // drawn before the water, so they show through it
scene.add(caustics);

const c = new THREE.Color();
export function updateWater(t) {
    const level = tideLevel(t);                       // the wash: up and down the shore
    const cam = camera.position;
    for (let i = 0; i < waterPos.count; i++) {
        const x = waterPos.getX(i), z = waterPos.getZ(i);

        const y = level
            + 0.06 * sin(0.5 * z - 1.5 * t + 0.1 * x)              // swells rolling toward the beach
            + 0.03 * sin(0.9 * x + 0.7 * t);                        // small chop
        waterPos.setY(i, y);

        // colour: shallow -> deep, white-ish foam right at the edge
        const depth = y - floor[i];
        const foam = 1 - smoothstep(depth, 0, 0.15);
        c.copy(SHALLOW).lerp(DEEP, smoothstep(depth, 0.3, 2.5));
        c.lerp(FOAM, foam);

        // see-through: clear in the shallows, more solid when deep, and (Fresnel) more solid and
        // a little sky-tinted when you look across the water instead of down into it
        const dx = cam.x - x, dy = cam.y - y, dz = cam.z - z;
        const facing = Math.abs(dy) / Math.sqrt(dx * dx + dy * dy + dz * dz);   // 1 = looking straight down
        const fresnel = 0.02 + 0.98 * Math.pow(1 - facing, 5);
        c.lerp(HORIZON, 0.25 * fresnel);
        let alpha = 0.2 + 0.65 * smoothstep(depth, 0.05, 2.5) + 0.6 * fresnel;
        alpha = Math.min(1, Math.max(alpha, 0.85 * foam));
        waterGeo.attributes.color.setXYZW(i, c.r, c.g, c.b, alpha);
    }
    waterPos.needsUpdate = true;
    waterGeo.attributes.color.needsUpdate = true;

    caustics.material.uniforms.time.value = t;
    caustics.material.uniforms.level.value = level;
}
