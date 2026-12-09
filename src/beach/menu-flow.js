// Opening the Discovered menu at the chair: the view tilts up into the sky, the mouse is freed,
// and the menu (menu.js) shows the discovered shells in a carousel. X or Esc tilts the view back down.
import * as THREE from 'three';
import { ShellMenu } from './menu.js';
import { PEACH } from './palette.js';
import { camera } from './world.js';
import { controls } from './player.js';
import { makeSwell } from './swell.js';
import { playShell, stopShell, nowPlaying } from './listening.js';
import { discovered } from './discovery.js';
import { shellName } from './addShells.js';
import { state } from './state.js';

const PAN_UP = .7;        // how far to look up for the menu (radians; 1.57 = straight up)
const PAN_TIME = 1.7;       // seconds the tilt takes
let pan = null, pitchBefore = 0;
export const menu = new ShellMenu({ color: PEACH, onClose: closeMenu, onPick: menuPick, react: makeSwell, onMove: stopShell });   // turning the carousel fades the sound out

// clicked a shell in the menu: play it there (it swells in the menu too), or stop it if it's playing
function menuPick(holder, material) {
    if (nowPlaying() === holder) stopShell();
    else playShell(holder, material);
}

// tilt the view up or down to `to` (radians), keeping the way you face; then call done()
function panTo(to, done) {
    const from = new THREE.Euler().setFromQuaternion(camera.quaternion, 'YXZ').x;
    pan = { from, to, t: 0, done };
}
export function updatePan(dt) {
    if (!pan) return;
    pan.t = Math.min(1, pan.t + dt / PAN_TIME);
    const k = 1 - (1 - pan.t) ** 3;              // fast at the start, slowing down at the end
    const e = new THREE.Euler().setFromQuaternion(camera.quaternion, 'YXZ');
    e.x = pan.from + (pan.to - pan.from) * k;
    camera.quaternion.setFromEuler(e);
    if (pan.t === 1) { const done = pan.done; pan = null; done(); }
}

export function openMenu() {
    if (state.menuState) return;
    state.menuState = 'opening';
    stopShell();
    pitchBefore = new THREE.Euler().setFromQuaternion(camera.quaternion, 'YXZ').x;
    controls.unlock();                          // give the mouse back
    panTo(PAN_UP, () => {
        state.menuState = 'open';
        menu.open(discovered.map(h => ({ geometry: h.userData.mesh.geometry, name: shellName(h), holder: h })));
    });
}

export function closeMenu() {
    if (state.menuState !== 'open') return;
    menu.close();
    stopShell();
    state.menuState = 'closing';
    controls.lock();                            // back to walking (works from the X button; after Esc, click to carry on)
    panTo(pitchBefore, () => (state.menuState = null));
}
