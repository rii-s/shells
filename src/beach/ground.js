// sand, rocks, grass
// one mesh that follows terrain.js.
import * as THREE from 'three';
import { WET_SAND, DRY_SAND, GRASS } from './palette.js';
import { SEA, TIDE, height, hills, steep, mounds } from './terrain.js';
import { scene } from './world.js';
import { waterPos, floor } from './sea.js';

const { hypot } = Math;
const { smoothstep } = THREE.MathUtils;

// ---- GROUND: sand, rock, grass -------------------------------
// 0.5 m between verts: faceted like low poly, but fine enough for small shells
const groundGeo = new THREE.PlaneGeometry(170, 160, 340, 320).rotateX(-Math.PI / 2).translate(0, 0, 10);
const groundPos = groundGeo.attributes.position;
const groundColors = [];
const wetLine = SEA + TIDE;   // highest point the water reaches
for (let i = 0; i < groundPos.count; i++) {
    const x = groundPos.getX(i), z = groundPos.getZ(i);
    const h = height(x, z), hl = hills(x, z), st = steep(x, z);
    groundPos.setY(i, h);
    const dry   = smoothstep(h, wetLine - 0.2, wetLine + 0.6);           // fade from wet to dry sand
    const grass = (1 - smoothstep(st, 0.6, 1)) * smoothstep(hl, 1.2, 2.2);  // grass on hills, sand on slopes
    const c = WET_SAND.clone().lerp(DRY_SAND, dry).lerp(GRASS, grass);
    c.multiplyScalar(0.98 + 0.04 * Math.random());                       // speckle
    groundColors.push(c.r, c.g, c.b);
}
groundGeo.setAttribute('color', new THREE.Float32BufferAttribute(groundColors, 3));
const ground = new THREE.Mesh(groundGeo, new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 1 }));
ground.receiveShadow = ground.castShadow = true;
scene.add(ground);

// RAISE SAND FOR SHELL
// Push up a heap of sand at (x, z): add a mound, then re-shape the sand (and the sea floor under the water) near it
export function raiseSand(x, z, r, h) {
    mounds.push({ x, z, r, h });
    const near = (px, pz) => hypot(px - x, pz - z) < r;
    for (let i = 0; i < groundPos.count; i++) {
        if (near(groundPos.getX(i), groundPos.getZ(i))) groundPos.setY(i, height(groundPos.getX(i), groundPos.getZ(i)));
    }
    groundPos.needsUpdate = true;
    for (let i = 0; i < waterPos.count; i++) {
        if (near(waterPos.getX(i), waterPos.getZ(i))) floor[i] = height(waterPos.getX(i), waterPos.getZ(i));
    }
}
