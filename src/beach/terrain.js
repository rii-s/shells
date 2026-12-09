// The shape of the land: one height function for the whole cove, so anything can sit on it.
import * as THREE from 'three';

const { sin, abs, hypot } = Math;
const { smoothstep } = THREE.MathUtils;

// ---- SHAPE OF THE COVE ---------------------------------------------------------
// The sea is toward +z. The ground is one height function, so the camera (and later the
// shells) can sit on it with y = height(x, z).
export const SEA = 0;       // average water level
export const TIDE = 0.15;   // how far the water rises and falls on each wash

// A horseshoe around an oval of sand, with a gap facing the sea: a low rocky bank right
// next to the sand, a grassy shelf, then tall hills further back.
export const coveR = (x, z) => hypot(x / 25, (z + 4) / 20);                         // 1 at the edge of the sand
export function hills(x, z) {
    const r = coveR(x, z);
    const mouth = smoothstep(z, 0, 6) * (1 - smoothstep(abs(x), 17, 31));   // opening toward the sea
    const arms = 1 - smoothstep(z, 20, 45);                                  // headlands end out in the sea
    const bank = smoothstep(r, 1, 1.25) * (2.5 + 0.8 * sin(x * 0.3 + z * 0.2));
    const far  = smoothstep(r, 1.8, 3) * (14 + 5 * sin(x * 0.09 + 1) * sin(z * 0.07 + 0.5) + 2 * sin(x * 0.23 + z * 0.19));
    return (bank + far) * (1 - mouth) * arms;
}

// Little heaps of sand pushed up around each shell: { x, z, r (radius), h (height) }
export const mounds = [];
const moundHeight = (x, z) => mounds.reduce((sum, m) => sum + m.h * (1 - smoothstep(hypot(x - m.x, z - m.z), 0, m.r)), 0);

export function height(x, z) {
    const slope  = -0.06 * z;                                                  // beach slopes into the sea
    const ripple = 0.1 * sin(x * 0.23 + z * 0.11) + 0.06 * sin(x * 0.07 - z * 0.29);
    const wind   = 0.04 * sin(x * 1.1 + 2 * sin(z * 0.35)) + 0.03 * sin(z * 1.3 + x * 0.5);   // small wind ridges
    return slope + ripple + wind + hills(x, z) + moundHeight(x, z);
}

// How steep the ground is (0 = flat, 1 = 45°)
export function steep(x, z) {
    const e = 0.3;
    return hypot(height(x + e, z) - height(x - e, z), height(x, z + e) - height(x, z - e)) / (2 * e);
}

// where the water is at time t (it washes up and down the shore)
export const tideLevel = t => SEA + TIDE * sin(t * 0.8);

// a random number between a and b
export const rand = (a, b) => a + (b - a) * Math.random();
