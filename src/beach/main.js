// The beach (index.html). Each part lives in its own file in this folder:
//   palette.js     colours
//   terrain.js     the shape of the land (height of the ground anywhere)
//   world.js       renderer, camera, light, sky
//   ground.js      the sand mesh        scenery.js   rocks, grass, shrubs
//   sea.js         water and caustics   player.js    walking
//   chair.js       the floating chair   shells.js    shells on the sand
//   swell.js       shells swelling with their sound
//   listening.js   look at a shell to hear it
//   carry.js       picking shells up    ambience.js  music and water sounds
//   addShells.js   loading the recordings (descriptions.js: their names)
//   discovery.js   discovered shells    menu-flow.js / menu.js   the Discovered menu
//   state.js       the few things the parts share
// Shared with the tools pages: ../shared/shell.js (shell shape), audio.js (sound -> shell), painterly.js (paint look).
import * as THREE from 'three';
import { renderer, painter, scene, camera, updateSky } from './world.js';
import './ground.js';
import './scenery.js';
import { updateWater } from './sea.js';
import { walk } from './player.js';
import { updateChair } from './chair.js';
import { updateShellAudio } from './listening.js';
import { updateCarry } from './carry.js';
import { updateAmbience } from './ambience.js';
import { loadShells } from './addShells.js';
import { menu, openMenu, closeMenu, updatePan } from './menu-flow.js';
import { state } from './state.js';

let painterly = true;
addEventListener('keydown', e => {
    if (e.code === 'KeyE' && state.lookingAtChair) openMenu();
    if (e.code === 'Escape' && state.menuState === 'open') closeMenu();
    if (e.code === 'KeyP') painterly = !painterly;   // compare with and without the paint effect
});

loadShells();

// ---- LOOP ------------------------------------------------------------------
const clock = new THREE.Clock();
renderer.setAnimationLoop(() => {
    const dt = Math.min(clock.getDelta(), 0.1), t = clock.elapsedTime;
    walk(dt);
    updateWater(t);
    updateChair(t);
    updateShellAudio(dt, t);
    updateCarry();
    updateAmbience(dt, t);
    updatePan(dt);
    updateSky();
    if (painterly) painter.render(scene, camera);
    else renderer.render(scene, camera);
    menu.update(dt);
});
