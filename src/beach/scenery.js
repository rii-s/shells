// Rocks, grass and shrubs around the cove.
import * as THREE from 'three';
import { GRASS, SHRUB, ROCK } from './palette.js';
import { height, hills, coveR, steep, rand } from './terrain.js';
import { scene } from './world.js';

const { max } = Math;

// ---- ROCKS, GRASS AND SHRUBS -----------------------------------------------
// Instanced meshes: one geometry drawn many times, each with its own position, tilt, size and colour.
const dummy = new THREE.Object3D();

function scatter(geometry, color, count, place) {
    const mesh = new THREE.InstancedMesh(geometry, new THREE.MeshStandardMaterial({ flatShading: true, roughness: 1 }), count);
    for (let i = 0; i < count; i++) {
        place(dummy, i);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
        mesh.setColorAt(i, color.clone().multiplyScalar(rand(0.8, 1.15)));
    }
    mesh.castShadow = mesh.receiveShadow = true;
    scene.add(mesh);
    mesh.updateMatrixWorld();
    return mesh;
}

// A random spot where test(x, z) is true
function findSpot(test) {
    for (let tries = 0; tries < 1000; tries++) {
        const x = rand(-80, 80), z = rand(-68, 45);
        if (test(x, z)) return [x, z];
    }
    return [0, -40];
}
const grassy    = (x, z) => hills(x, z) > 1.8 && steep(x, z) < 0.6;
const bankFace  = (x, z) => coveR(x, z) < 1.35 && hills(x, z) > 0.3 && steep(x, z) > 0.4;   // the low bank by the sand
const farSlope  = (x, z) => coveR(x, z) > 1.9 && steep(x, z) > 0.4;                          // the tall hills behind
const cliffFoot = (x, z) => hills(x, z) > 0.2 && hills(x, z) < 2.5;

// Every rock: the same faceted shape. solid[] remembers where they are so you can't walk through them.
const rockGeo = new THREE.DodecahedronGeometry(1, 0);
export const solid = [];
function placeRock(d, x, z, sx, sy, sz, sink) {
    d.position.set(x, height(x, z) - sink * sy, z);
    d.scale.set(sx, sy, sz);
    d.rotation.set(rand(-0.2, 0.2), rand(0, 6.3), rand(-0.2, 0.2));
    solid.push({ x, z, r: 0.85 * max(sx, sz) });
}

// Rocks making up the cove walls: wide, low ones on the bank by the sand, bigger ones on the far hills
const cliffRocks = scatter(rockGeo, ROCK, 140, (d, i) => {
    if (i < 70) {
        const [x, z] = findSpot(bankFace), s = rand(1.5, 3);
        placeRock(d, x, z, s * rand(1, 1.4), s * rand(0.6, 1), s * rand(1, 1.4), 0.3);
    } else {
        const [x, z] = findSpot(farSlope), s = rand(3, 6);
        placeRock(d, x, z, s * rand(1, 1.4), s * rand(0.8, 1.3), s * rand(1, 1.4), 0.3);
    }
});
const bigRocks = solid.slice();

// Boulders along the foot of the cliffs, plus a few tall rocks standing in the water
const STACKS = [[-13, 17, 1.8], [16, 21, 2.4], [-22, 30, 3], [8, 33, 1.5]];   // x, z, size
scatter(rockGeo, ROCK, 85 + STACKS.length, (d, i) => {
    if (i < STACKS.length) {
        const [x, z, s] = STACKS[i];
        placeRock(d, x, z, s, s * 1.3, s * 0.9, 0.3);
    } else {
        const [x, z] = findSpot(cliffFoot), s = rand(0.4, 2);
        placeRock(d, x, z, s * rand(0.8, 1.3), s * rand(0.6, 1.1), s * rand(0.8, 1.3), 0.3);
    }
});

// A spot on top of a big rock: drop a ray from above onto a random rock's upper part
const ray = new THREE.Raycaster(), down = new THREE.Vector3(0, -1, 0), from = new THREE.Vector3();
function spotOnRock() {
    for (let tries = 0; tries < 50; tries++) {
        const r = bigRocks[Math.floor(Math.random() * bigRocks.length)];
        const x = r.x + rand(-0.4, 0.4) * r.r, z = r.z + rand(-0.4, 0.4) * r.r;
        ray.set(from.set(x, 100, z), down);
        const hit = ray.intersectObject(cliffRocks)[0];
        if (hit && hit.point.y > height(x, z) + 0.3) return hit.point;   // on the rock, not buried in the hill
    }
    const [x, z] = findSpot(grassy);
    return new THREE.Vector3(x, height(x, z), z);
}
// Half the plants on the grassy hill tops, half on the rocks
const plantSpot = i => {
    if (i % 2) return spotOnRock();
    const [x, z] = findSpot(grassy);
    return new THREE.Vector3(x, height(x, z), z);
};

// Grass: thin 3-sided blades in clumps of 8
const blade = new THREE.ConeGeometry(0.035, 0.55, 3).translate(0, 0.27, 0);
let clump;
scatter(blade, GRASS.clone().multiplyScalar(0.85), 1000 * 8, (d, i) => {
    if (i % 8 === 0) clump = plantSpot(i / 8);
    d.position.set(clump.x + rand(-0.3, 0.3), clump.y - 0.05, clump.z + rand(-0.3, 0.3));
    d.rotation.set(rand(-0.35, 0.35), rand(0, 6.3), rand(-0.35, 0.35));
    d.scale.setScalar(rand(0.6, 1.4));
});

// Shrubs: squashed low-poly balls
const bush = new THREE.IcosahedronGeometry(0.7, 0);
scatter(bush, SHRUB, 360, (d, i) => {
    const p = plantSpot(i);
    const s = rand(0.6, 1.6);
    d.position.set(p.x, p.y + 0.1, p.z);
    d.rotation.set(0, rand(0, 6.3), 0);
    d.scale.set(s * rand(1, 1.4), s * rand(0.6, 0.9), s * rand(1, 1.4));
});

// Big shrubs on the bank between the rocks, in clumps of 3, so the edge of the cove is part rock, part bush
let bushClump;
scatter(bush, SHRUB, 56 * 3, (d, i) => {
    if (i % 3 === 0) bushClump = findSpot(bankFace);
    const x = bushClump[0] + rand(-1.2, 1.2), z = bushClump[1] + rand(-1.2, 1.2), s = rand(1.4, 2.6);
    d.position.set(x, height(x, z) - 0.2 * s, z);
    d.rotation.set(rand(-0.2, 0.2), rand(0, 6.3), rand(-0.2, 0.2));
    d.scale.set(s * rand(1, 1.3), s * rand(0.7, 1), s * rand(1, 1.3));
    solid.push({ x, z, r: 0.6 * s });
});
