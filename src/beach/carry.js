// Picking shells up and putting them down, and the hint in the middle of the screen.
import * as THREE from 'three';
import { height } from './terrain.js';
import { scene, camera } from './world.js';
import { controls } from './player.js';
import { raiseSand } from './ground.js';
import { settleShell } from './shells.js';
import { chairInView } from './chair.js';
import { state } from './state.js';

const { max } = Math;
const prompt = document.getElementById('prompt');
const crosshair = document.getElementById('crosshair');

// ---- CARRYING SHELLS -------------------------------------------------------
// Look at a shell within REACH, hold left mouse to pick up, walk around, let go to drop
const REACH = 3;                                     // range you can reach
const HOLD_AT = new THREE.Vector3(0.3, -0.45, -2.5); // where it's carried in front of camera
const heldTurn = new THREE.Quaternion();             // its rotation relative to your view, kept while carrying

function pickUp(holder) {
    state.held = holder;
    const { mound, stain } = holder.userData;
    raiseSand(mound.x, mound.z, mound.r, -mound.h);  // flatten the sand it had piled up
    scene.remove(stain);
    stain.geometry.dispose();
    stain.material.map.dispose();
    stain.material.dispose();
    heldTurn.copy(camera.quaternion).invert().multiply(holder.quaternion);
}

function putDown() {
    const holder = state.held;
    state.held = null;
    settleShell(holder, holder.position.x, holder.position.z);
}

addEventListener('mousedown', e => {
    const { held, lookHit } = state;
    if (e.button !== 0 || !controls.isLocked || held) return;
    if (lookHit && lookHit.distance <= REACH) pickUp(lookHit.object.userData.holder);
});
addEventListener('mouseup', e => { if (e.button === 0 && state.held) putDown(); });

export function updateCarry() {
    if (state.held && !controls.isLocked) putDown();   // paused: put down
    const { held, lookHit } = state;
    if (held) {
        held.position.copy(HOLD_AT).applyQuaternion(camera.quaternion).add(camera.position);
        held.position.y = max(held.position.y, height(held.position.x, held.position.z) + 0.3 * held.userData.size);  // keep shell above snad
        held.quaternion.copy(camera.quaternion).multiply(heldTurn);
    }
    // close to the chair and looking at it
    const lookingAtChair = state.lookingAtChair = controls.isLocked && !state.menuState && !held && chairInView();
    const canPick = !held && !lookingAtChair && !!lookHit && lookHit.distance <= REACH;
    prompt.textContent = lookingAtChair ? 'Press E' : 'Hold click to pick up';
    prompt.style.display = canPick || lookingAtChair ? 'block' : 'none';
    // bigger crosshair while it's on something you can use (or you're carrying a shell)
    crosshair.classList.toggle('active', !!held || canPick || lookingAtChair);
}
