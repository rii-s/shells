// You: walking around with WASD and the mouse, staying on the sand.
import { PointerLockControls } from 'three/addons/controls/PointerLockControls.js';
import { height } from './terrain.js';
import { renderer, camera } from './world.js';
import { solid } from './scenery.js';
import { state } from './state.js';

const { hypot } = Math;

// ---- WALKING ---------------------------------------------------------------
export const controls = new PointerLockControls(camera, document.body);
controls.pointerSpeed = 4;
// click anywhere on the scene to walk (and after Esc, to carry on)
renderer.domElement.addEventListener('click', () => { if (!state.menuState) controls.lock(); });
const crosshair = document.getElementById('crosshair');
let showCrosshair = true;   // C turns it on/off
controls.addEventListener('lock', () => {
    crosshair.style.display = showCrosshair ? 'block' : 'none';
});
controls.addEventListener('unlock', () => {
    crosshair.style.display = 'none';
});

const keys = {};
addEventListener('keydown', e => {
    keys[e.code] = true;
    if (e.code === 'KeyC' && controls.isLocked) {
        showCrosshair = !showCrosshair;
        crosshair.style.display = showCrosshair ? 'block' : 'none';
    }
});
addEventListener('keyup', e => (keys[e.code] = false));

const EYE = 1.6;
// Stay on the sand: not up the cliffs, out to sea, or inside a rock
export const canStand = (x, z) => height(x, z) < 1.6 && z < 20 && solid.every(r => hypot(x - r.x, z - r.z) > r.r);
export function walk(dt) {
    const p = camera.position, oldX = p.x, oldZ = p.z;
    if (controls.isLocked) {
        const speed = (keys.ShiftLeft || keys.ShiftRight ? 15 : 10) * dt;
        controls.moveForward(((keys.KeyW ? 1 : 0) - (keys.KeyS ? 1 : 0)) * speed);
        controls.moveRight(((keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0)) * speed);
    }
    if (!canStand(p.x, p.z)) {                  // blocked: slide along the edge if possible
        if (canStand(p.x, oldZ)) p.z = oldZ;
        else if (canStand(oldX, p.z)) p.x = oldX;
        else { p.x = oldX; p.z = oldZ; }
    }
    p.y = height(p.x, p.z) + EYE;               // follow the sand
}
