// Builds a shell's geometry from the same parameters as tools/gen_shell.html's sliders
// (radius, Alpha, Beta, phi, mu, Omega, ea, eb, N, W1, W2, L, P; angles in degrees).
// This is gen_shell.html's maths without the page around it, so other pages can make shells.
import * as THREE from 'three';

const { sin, cos, tan, exp, sqrt, round, PI } = Math;
const deg = THREE.MathUtils.degToRad;

export function makeShellGeometry(p) {
    const radius = p.radius, ea = p.ea, eb = p.eb, N = p.N, L = p.L;
    const Alpha = deg(p.Alpha), Beta = deg(p.Beta);
    const phi = deg(p.phi), mu = deg(p.mu), Omega = deg(p.Omega);
    const W1 = deg(p.W1), W2 = deg(p.W2), P = deg(p.P);
    const D = 1;   // coiling direction

    const growth = t => exp(t / tan(Alpha));
    const re = s => (ea * eb) / sqrt((eb * cos(s)) ** 2 + (ea * sin(s)) ** 2);
    const l = t => {
        const tmp = (N * t) / (2 * PI) + 0.5;
        return ((2 * PI) / N) * (tmp - round(tmp));
    };
    const rn = (s, t) => {
        if (L === 0 || N === 0) return 0;
        const ds = Math.atan2(sin(s - P), cos(s - P));
        return L * exp(-((2 * ds / W1) ** 2 + (2 * l(t) / W2) ** 2));
    };

    function ellipsePoint(t, s) {
        const g = growth(t);
        const r = re(s) + rn(s, t);
        const x = D * (radius * sin(Beta) * cos(t)
            + cos(s + phi) * cos(t + Omega) * r
            - sin(mu) * sin(s + phi) * sin(t + Omega) * r) * g;
        const y = (radius * sin(Beta) * sin(t)
            + cos(s + phi) * sin(t + Omega) * r
            + sin(mu) * sin(s + phi) * cos(t + Omega) * r) * g;
        const z = (-radius * cos(Beta)
            + cos(mu) * sin(s + phi) * r) * g;
        return [x, y, z];
    }

    // same turn count and ring spacing as gen_shell.html's buildShell()
    const span = Math.min(tan(Alpha) * Math.log(100), 50 * 2 * PI);
    if (!(span > 0)) return null;
    const theta = Math.min(2 * PI, span);
    let stepT = deg(5);
    if (L !== 0 && N > 0) {
        const spacing = 2 * PI / N;
        stepT = spacing / (2 * Math.ceil(spacing / deg(9)));
    }
    stepT = Math.min(stepT, span / 200);
    stepT = Math.max(stepT, span / 3000);
    const stepS = deg(5);

    // rings of points, joined into one surface
    const positions = [], indices = [];
    const ringCount = Math.round(span / stepT);
    const sCount = Math.round((2 * PI) / stepS);
    const ringSize = sCount + 1;
    for (let i = 0; i <= ringCount; i++) {
        const t = theta - (ringCount - i) * stepT;
        for (let j = 0; j <= sCount; j++) positions.push(...ellipsePoint(t, j * stepS));
    }
    for (let i = 0; i < ringCount; i++) {
        for (let j = 0; j < sCount; j++) {
            const a = i * ringSize + j, b = a + ringSize;
            indices.push(a, b, a + 1, a + 1, b, b + 1);
        }
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    return geometry;
}
