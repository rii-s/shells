// Shells swell with the sound while they play. This happens on the graphics card: every point moves
// outward (aDir) by its ring's thickness (aSize) x uAmount, with a gentle ripple. Much faster than
// moving the points in JavaScript.
const { hypot } = Math;

export const REACT = 0.18;            // how strongly the surface moves (0.18 = up to 18% of the tube's thickness)
const WOBBLE = 0.15;           // how much the ripple varies the swelling (0 = even swell; it used to be 0.45)
const STEP_S = Math.PI / 36;   // 5°: points around each ring, as in shell.js

// give any material the swelling (also used for the shells in the menu)
export function makeSwell(m) {
    m.userData.swell = { uAmount: { value: 0 }, uTime: { value: 0 }, uWobble: { value: WOBBLE } };
    m.onBeforeCompile = swellShader;
    return m;
}
function swellShader(shader) {
    Object.assign(shader.uniforms, this.userData.swell);
    shader.vertexShader = `
        attribute vec3 aDir;
        attribute float aSize;
        attribute float aU;
        attribute float aS;
        uniform float uAmount;
        uniform float uTime;
        uniform float uWobble;
    ` + shader.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
        float ripple = 1.0 - uWobble + uWobble * sin(6.0 * aS - 3.0 * uTime + 25.0 * aU);
        transformed += aDir * aSize * uAmount * ripple;`);
}

// for each point of a shell: which way is outward, how thick its ring is,
// where it is along the spiral (u: 0 = tip, 1 = opening) and around the ring (s)
export function captureBase(geometry) {
    const a = geometry.attributes.position.array, count = a.length / 3;
    const ringSize = Math.round(2 * Math.PI / STEP_S) + 1, rings = count / ringSize;
    const base = { dir: new Float32Array(a.length), size: new Float32Array(count),
                   u: new Float32Array(count), s: new Float32Array(count) };
    for (let i = 0; i < rings; i++) {
        let cx = 0, cy = 0, cz = 0;
        for (let j = 0; j < ringSize; j++) { const k = 3 * (i * ringSize + j); cx += a[k]; cy += a[k + 1]; cz += a[k + 2]; }
        cx /= ringSize; cy /= ringSize; cz /= ringSize;
        for (let j = 0; j < ringSize; j++) {
            const v = i * ringSize + j, k = 3 * v;
            const dx = a[k] - cx, dy = a[k + 1] - cy, dz = a[k + 2] - cz, d = hypot(dx, dy, dz) || 1;
            base.dir[k] = dx / d; base.dir[k + 1] = dy / d; base.dir[k + 2] = dz / d;
            base.size[v] = d;
            base.u[v] = rings > 1 ? i / (rings - 1) : 1;
            base.s[v] = j * STEP_S;
        }
    }
    return base;
}
