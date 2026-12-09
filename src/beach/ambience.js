// Background music and the water lapping on the shore.
import * as THREE from 'three';
import { height, tideLevel } from './terrain.js';
import { camera } from './world.js';
import { controls } from './player.js';
import { nowPlaying } from './listening.js';

const { smoothstep } = THREE.MathUtils;

// ---- BACKGROUND MUSIC -------------------------------------------------------
// Loops music in background. Browsers only allow sound after you interact,
// so it starts the first mouse click in browser. Music dips while shell is playing
const MUSIC_FILE = './resources/ebb.mp3';       // minecraft music lol
const MUSIC_VOLUME = 0.3;           // 0–1
const MUSIC_UNDER_SHELL = 0.1;       // music volume while a shell plays (percentage of MUSIC_VOLUME)
const music = new Audio(MUSIC_FILE);
music.loop = true;
music.volume = 0;
music.addEventListener('error', () => console.warn('no background music foudn', MUSIC_FILE));

// water sounds
const WATER_FILE = './resources/Water Lapping Sound Effect - SFX BOX.mp3';
const WATER_VOLUME = 0.1;          // 0–1
const waterSound = new Audio(WATER_FILE);
waterSound.loop = true;
waterSound.volume = 0;
waterSound.addEventListener('error', () => console.warn('no water sound found at', WATER_FILE));

// while shell is playing
controls.addEventListener('lock', () => {
    if (music.paused) music.play().catch(() => {});
    if (waterSound.paused) waterSound.play().catch(() => {});
});

// DISTANCE FROM WATER
// volume 1 at the waterline, fade to WATER_FAR when distance to waterline >= WATER_FADE
// Steps toward the sea (+z) from where you stand until the sand dips under the current water level
const WATER_FADE = 25;               // quietest distance
const WATER_FAR = 0.2;               // quietest volume, percent of WATER_VOLUME
function nearWater(t) {
    const { x, z } = camera.position, level = tideLevel(t);
    let dist = 0;
    while (dist < WATER_FADE && height(x, z + dist) > level) dist += 0.5;
    return WATER_FAR + (1 - WATER_FAR) * (1 - smoothstep(dist, 1, WATER_FADE));
}

// for main
export function updateAmbience(dt, t) {
    const playing = nowPlaying();
    const target = MUSIC_VOLUME * (playing ? MUSIC_UNDER_SHELL : 1);
    music.volume += (target - music.volume) * Math.min(1, dt * 1.5);   // glide, so it fades in and dips smoothly
    const waterTarget = WATER_VOLUME * nearWater(t) * (playing ? 0.2 : 1);   // quieter away from the water
    waterSound.volume += (waterTarget - waterSound.volume) * Math.min(1, dt * 1.5);
}
