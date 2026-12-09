// The shells on the sand: made from a recording's features, laid down with a little sand and a stain around them.
import * as THREE from 'three';
import { makeShellGeometry } from '../shared/shell.js';
import { featuresToShell } from '../shared/audio.js';
import { PEACH, SHALLOW, DEEP } from './palette.js';
import { height, rand } from './terrain.js';
import { scene } from './world.js';
import { canStand } from './player.js';
import { raiseSand } from './ground.js';
import { makeSwell, captureBase } from './swell.js';

const { max, hypot } = Math;

// ---- SHELLS ON THE BEACH ---------------------------------------------------
const shellMaterial = new THREE.MeshStandardMaterial({ color: PEACH, roughness: 0.7, side: THREE.DoubleSide });

// Each shell gets its own copy of the material, so it can swell on its own when it plays (swell.js).
function swellMaterial() {
    return makeSwell(shellMaterial.clone());
}
const hitboxMaterial = new THREE.MeshBasicMaterial();
export const shells = [];

// A free spot anywhere on the sand, from the waterline up to the foot of the bank,
// not on a rock, bush or another shell
function shellSpot() {
    for (let tries = 0; tries < 300; tries++) {
        const x = rand(-26, 26), z = rand(-26, 2);
        if (canStand(x, z) && height(x, z) < 1.4 && shells.every(s => hypot(x - s.position.x, z - s.position.z) > 1.5)) return [x, z];
    }
    return [rand(-4, 4), rand(-5, 0)];
}

// A stain in the water's colours on the sand around each shell: a soft radial gradient
// on a small sheet of mesh that follows the sand.
function stainTexture() {
    const W = 128, canvas = document.createElement('canvas');
    canvas.width = canvas.height = W;
    const g = canvas.getContext('2d');
    const rgba = (c, a) => `rgba(${Math.round(c.r * 255)}, ${Math.round(c.g * 255)}, ${Math.round(c.b * 255)}, ${a})`;
    const shallow = SHALLOW.clone().convertLinearToSRGB(), deep = DEEP.clone().convertLinearToSRGB();
    const grad = g.createRadialGradient(W / 2, W / 2, 0, W / 2, W / 2, W / 2);
    grad.addColorStop(0, rgba(deep, 0.45));      // strongest right under the shell
    grad.addColorStop(0.45, rgba(shallow, 0.25));
    grad.addColorStop(1, rgba(shallow, 0));      // fades out to nothing at the edge
    g.fillStyle = grad;
    g.fillRect(0, 0, W, W);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
}

function addStain(x, z, size) {
    const w = 4 * size + 0.4;                 // about 1.3–1.9 m across, centred on the shell
    const geometry = new THREE.PlaneGeometry(w, w / 2, 12, 12)
        .rotateX(-Math.PI / 2)
        .rotateY(rand(0, 2 * Math.PI))
        .translate(x, 0, z);
    const pos = geometry.attributes.position;
    for (let i = 0; i < pos.count; i++) pos.setY(i, height(pos.getX(i), pos.getZ(i)) + 0.02);   // lie on the sand
    const stain = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({
        map: stainTexture(), transparent: true, depthWrite: false, roughness: 1,
        polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,   // drawn on top of the sand
    }));
    stain.receiveShadow = true;
    scene.add(stain);
    return stain;
}

export function addShell(features, file) {
    const { shell: params, type, scaled } = featuresToShell(features);
    const geometry = makeShellGeometry(params);
    if (!geometry) throw new Error('no valid shell for these parameters');
    geometry.center();
    geometry.computeBoundingBox();

    // as in gen_shell.html: apex up, and scale.y = -1 for the same coiling direction
    const mesh = new THREE.Mesh(geometry, shellMaterial);
    mesh.rotation.x = -Math.PI / 2;
    mesh.scale.y = -1;
    mesh.castShadow = mesh.receiveShadow = true;

    // the holder sets size and pose (size below)
    const holder = new THREE.Group();
    holder.add(mesh);
    const dims = geometry.boundingBox.getSize(new THREE.Vector3());

    // for swelling when it plays: which way each point moves, and how far (see swellMaterial)
    const b = captureBase(geometry);
    geometry.setAttribute('aDir', new THREE.BufferAttribute(b.dir, 3));
    geometry.setAttribute('aSize', new THREE.BufferAttribute(b.size, 1));
    geometry.setAttribute('aU', new THREE.BufferAttribute(b.u, 1));
    geometry.setAttribute('aS', new THREE.BufferAttribute(b.s, 1));
    mesh.material = swellMaterial();

    // an invisible box around it, for looking at and picking up: checking a box is instant,
    // checking every one of a big shell's 400k triangles each frame was what made things slow
    const hitbox = new THREE.Mesh(new THREE.BoxGeometry(dims.x, dims.y, dims.z), hitboxMaterial);
    geometry.boundingBox.getCenter(hitbox.position);
    hitbox.visible = false;
    hitbox.userData.holder = holder;
    mesh.add(hitbox);
    // Every shell gets about the same bulk: the average of its length, width and height is SHELL_SIZE.
    // (Going by the longest side made long thin spires look tiny next to round shells.)
    // size = its longest side after scaling, used for the sand mound, stain and sinking.
    const SHELL_SIZE = 0.6;   // metres
    const scale = SHELL_SIZE / ((dims.x + dims.y + dims.z) / 3);
    holder.scale.setScalar(scale);
    const size = scale * max(dims.x, dims.y, dims.z);
    holder.userData = { type, params, file, mesh, size, hitbox };   // file and mesh: for listening to it (see below)
    settleShell(holder, ...shellSpot());
    scene.add(holder);
    shells.push(holder);
}

// Lay a shell down on the sand at (x, z): pick a steady pose, pile a little sand around it,
// stain the sand, and sink it in a bit. Used for new shells and for shells you put down.
export function settleShell(holder, x, z) {
    const { mesh, size } = holder.userData, geometry = mesh.geometry;
    holder.position.set(x, 0, z);

    // world positions of every 10th vertex, for the current pose
    const pos = geometry.attributes.position, v = new THREE.Vector3();
    function points(each) {
        holder.updateMatrixWorld(true);
        for (let i = 0; i < pos.count; i += 10) each(v.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld));
    }

    // Settle like a real shell: try a few random poses and keep the one whose middle sits
    // lowest above its lowest point (the steadiest way to lie, not balanced on a tip)
    let best = null, bestRise = Infinity;
    for (let tries = 0; tries < 16; tries++) {
        holder.rotation.set(rand(0, 6.3), rand(0, 6.3), rand(0, 6.3));
        let lowest = Infinity;
        points(p => (lowest = Math.min(lowest, p.y)));
        if (-lowest < bestRise) { bestRise = -lowest; best = holder.rotation.clone(); }
    }
    holder.rotation.copy(best);

    // How tall it stands in this pose. Long thin spires lie low, so the sinking and the sand
    // piled around them go by this, not by their length (otherwise they end up buried).
    let lo = Infinity, hi = -Infinity;
    points(p => { lo = Math.min(lo, p.y); hi = Math.max(hi, p.y); });
    const thick = hi - lo;
    const mound = { x, z, r: 0.7 * size + 0.4, h: Math.min(0.12 * size, 0.25 * thick) };
    raiseSand(mound.x, mound.z, mound.r, mound.h);
    holder.userData.mound = mound;
    holder.userData.stain = addStain(x, z, size);

    // Drop it until its lowest point touches the sand right under that point, then sink it in a little
    let gap = Infinity;
    points(p => (gap = Math.min(gap, p.y - height(p.x, p.z))));
    holder.position.y -= gap + Math.min(0.2 * size, 0.2 * thick);
}
