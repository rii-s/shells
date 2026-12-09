// Painterly post-processing, after Maxime Heckel's "On Crafting Painterly Shaders"
// (https://blog.maximeheckel.com/posts/on-crafting-painterly-shaders/), which builds on
// Kyprianidis et al.'s anisotropic Kuwahara filter.
//
// Three passes, each drawn on a full-screen rectangle:
//   1. scene   -> sceneTarget     the normal render
//   2. tensor  -> tensorTarget    which way the edges run at each pixel (Sobel -> structure tensor)
//   2b. stroke -> strokeTarget    base brushstroke pattern + rough edges, so flat areas still look painted
//   3. kuwahara-> paintTarget     smear colours into flat brush strokes that follow those edges
//   4. final   -> screen          colour touches + paper texture
//
// Usage:
//   const painter = new Painterly(renderer);
//   painter.render(scene, camera);           // instead of renderer.render(scene, camera)
//   painter.setSize(innerWidth, innerHeight); // on resize
//   painter.settings.radius = 8;             // see settings below
import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

const vertexShader = /* glsl */`
    varying vec2 vUv;
    void main() {
        vUv = uv;
        gl_Position = vec4(position.xy, 0.0, 1.0);
    }
`;

// 2. Structure tensor: Sobel gradients of the colour in x and y, stored as (Jxx, Jyy, Jxy)
const tensorShader = /* glsl */`
    uniform sampler2D tScene;
    uniform vec2 texel;
    varying vec2 vUv;
    vec3 at(float x, float y) { return texture2D(tScene, vUv + texel * vec2(x, y)).rgb; }
    void main() {
        vec3 sx = (at(1., 1.) + 2. * at(1., 0.) + at(1., -1.)) - (at(-1., 1.) + 2. * at(-1., 0.) + at(-1., -1.));
        vec3 sy = (at(-1., 1.) + 2. * at(0., 1.) + at(1., 1.)) - (at(-1., -1.) + 2. * at(0., -1.) + at(1., -1.));
        gl_FragColor = vec4(dot(sx, sx), dot(sy, sy), dot(sx, sy), 1.0);
    }
`;

// 2b. Base brushstrokes: before painting, lay a streaky stroke pattern over the image and roughen
//     edges a little, so even big flat areas (a surface right in front of you) turn into visible
//     strokes instead of one flat, smooth patch. Streaks follow the edge direction where there is one,
//     and a slowly turning direction elsewhere. (The pattern is in screen space.)
const strokeShader = /* glsl */`
    uniform sampler2D tScene;
    uniform sampler2D tTensor;
    uniform vec2 texel;
    uniform float strength;    // how visible the strokes are (brightness change)
    uniform float strokeLength;
    uniform float strokeWidth;
    uniform float wobble;      // how much edges get roughened, in pixels
    varying vec2 vUv;

    float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
    float noise(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
    }

    void main() {
        vec2 px = vUv / texel;   // position in pixels

        // edge direction and strength (same maths as the Kuwahara pass)
        vec3 J = texture2D(tTensor, vUv).xyz;
        float root = sqrt(max(0.0, (J.y - J.x) * (J.y - J.x) + 4.0 * J.z * J.z));
        float l1 = 0.5 * (J.x + J.y + root), l2 = 0.5 * (J.x + J.y - root);
        vec2 edgeDir = length(vec2(l1 - J.x, -J.z)) > 0.0 ? normalize(vec2(l1 - J.x, -J.z)) : vec2(0.0, 1.0);
        edgeDir = vec2(edgeDir.y, -edgeDir.x);   // along the edge, not across it
        float A = (l1 + l2 > 0.0) ? (l1 - l2) / (l1 + l2) : 0.0;

        // flat areas: a gently turning direction, like hand strokes
        float angle = 0.6 + 2.0 * noise(px / 260.0);
        vec2 freeDir = vec2(cos(angle), sin(angle));
        if (dot(edgeDir, freeDir) < 0.0) edgeDir = -edgeDir;
        vec2 dir = normalize(mix(freeDir, edgeDir, smoothstep(0.2, 0.6, A)));
        vec2 across = vec2(-dir.y, dir.x);

        // streaks: noise stretched long along dir and thin across it
        vec2 sp = vec2(dot(px, dir) / strokeLength, dot(px, across) / strokeWidth);
        float streak = 0.65 * noise(sp) + 0.35 * noise(sp * 2.3 + 17.0);

        // roughen edges by nudging where we read the scene, across the stroke direction
        vec2 nudge = across * (noise(sp * vec2(1.0, 0.5) + 41.0) - 0.5) * 2.0 * wobble;
        vec3 col = texture2D(tScene, vUv + nudge * texel).rgb;

        col *= 1.0 + strength * (streak - 0.5);
        gl_FragColor = vec4(col, 1.0);
    }
`;

// 3. Anisotropic Kuwahara: look at a disc around each pixel, stretched into an ellipse along the edge
//    direction and split into 8 overlapping sectors (smooth polynomial weights). Each sector's average
//    colour counts more the less its colours vary, so flat areas get flat strokes and edges stay crisp.
const kuwaharaShader = /* glsl */`
    uniform sampler2D tScene;
    uniform sampler2D tTensor;
    uniform vec2 texel;
    uniform float radius;      // brush size in pixels
    uniform float alpha;       // how much strokes stretch along edges (lower = more stretch)
    uniform float hardness;    // how strongly low-variance sectors win
    uniform float sharpness;
    varying vec2 vUv;

    void main() {
        // structure tensor, lightly blurred (the 4 diagonal taps each average 4 texels) to calm noise
        vec3 J = texture2D(tTensor, vUv).xyz * 4.0
               + texture2D(tTensor, vUv + texel * vec2( 1.5,  1.5)).xyz
               + texture2D(tTensor, vUv + texel * vec2(-1.5,  1.5)).xyz
               + texture2D(tTensor, vUv + texel * vec2( 1.5, -1.5)).xyz
               + texture2D(tTensor, vUv + texel * vec2(-1.5, -1.5)).xyz;
        J /= 8.0;
        float E = J.x, G = J.y, F = J.z;

        // eigenvalues -> how strongly directional; eigenvector -> which direction
        float root = sqrt(max(0.0, (G - E) * (G - E) + 4.0 * F * F));
        float l1 = 0.5 * (E + G + root);
        float l2 = 0.5 * (E + G - root);
        vec2 dir = vec2(l1 - E, -F);
        vec2 t = length(dir) > 0.0 ? normalize(dir) : vec2(0.0, 1.0);
        float phi = -atan(t.y, t.x);
        float A = (l1 + l2 > 0.0) ? (l1 - l2) / (l1 + l2) : 0.0;   // 0 = no direction, 1 = strong edge

        // the ellipse: long along the edge, short across it
        float a = radius * clamp((alpha + A) / alpha, 0.1, 2.0);
        float b = radius * clamp(alpha / (alpha + A), 0.1, 2.0);
        float c = cos(phi), s = sin(phi);
        int maxX = int(sqrt(a * a * c * c + b * b * s * s));
        int maxY = int(sqrt(a * a * s * s + b * b * c * c));

        // polynomial sector weights (Kyprianidis et al.)
        const float zeroCross = 0.58;
        float zeta = 1.0 / radius;
        float sz = sin(zeroCross);
        float eta = (zeta + cos(zeroCross)) / (sz * sz);

        vec4 m[8];   // per sector: sum of colour * weight, and the total weight
        vec3 q[8];   // per sector: sum of colour^2 * weight
        for (int k = 0; k < 8; k++) { m[k] = vec4(0.0); q[k] = vec3(0.0); }

        for (int y = -maxY; y <= maxY; y++) {
            for (int x = -maxX; x <= maxX; x++) {
                vec2 p = vec2(float(x), float(y));
                vec2 v = vec2((c * p.x - s * p.y) * 0.5 / a, (s * p.x + c * p.y) * 0.5 / b);
                if (dot(v, v) > 0.25) continue;   // outside the ellipse
                vec3 col = texture2D(tScene, vUv + p * texel).rgb;

                float w[8];
                float sum = 0.0;
                float vxx = zeta - eta * v.x * v.x;
                float vyy = zeta - eta * v.y * v.y;
                float z;
                z = max(0.0,  v.y + vxx); w[0] = z * z;
                z = max(0.0, -v.x + vyy); w[2] = z * z;
                z = max(0.0, -v.y + vxx); w[4] = z * z;
                z = max(0.0,  v.x + vyy); w[6] = z * z;
                vec2 r = 0.70710678 * vec2(v.x - v.y, v.x + v.y);   // same again, turned 45°
                vxx = zeta - eta * r.x * r.x;
                vyy = zeta - eta * r.y * r.y;
                z = max(0.0,  r.y + vxx); w[1] = z * z;
                z = max(0.0, -r.x + vyy); w[3] = z * z;
                z = max(0.0, -r.y + vxx); w[5] = z * z;
                z = max(0.0,  r.x + vyy); w[7] = z * z;
                for (int k = 0; k < 8; k++) sum += w[k];

                float g = exp(-3.125 * dot(v, v)) / max(sum, 1e-6);   // fade toward the rim
                for (int k = 0; k < 8; k++) {
                    float wk = w[k] * g;
                    m[k] += vec4(col * wk, wk);
                    q[k] += col * col * wk;
                }
            }
        }

        // blend the sectors: calm (low-variance) sectors count most
        vec4 outCol = vec4(0.0);
        for (int k = 0; k < 8; k++) {
            if (m[k].w <= 0.0) continue;
            vec3 mean = m[k].rgb / m[k].w;
            vec3 variance = abs(q[k] / m[k].w - mean * mean);
            float sigma2 = variance.r + variance.g + variance.b;
            float wk = 1.0 / (1.0 + pow(hardness * 1000.0 * sigma2, 0.5 * sharpness));
            outCol += vec4(mean * wk, wk);
        }
        gl_FragColor = vec4(outCol.w > 0.0 ? outCol.rgb / outCol.w : texture2D(tScene, vUv).rgb, 1.0);
    }
`;

// 4. Final touches: optional tone banding and saturation from the article
const finalShader = /* glsl */`
    uniform sampler2D tPaint;
    uniform vec2 resolution;
    uniform float grade;       // 0 = keep the scene's colours, 1 = the article's banded grading
    uniform float saturation;
    varying vec2 vUv;

    vec3 toSRGB(vec3 c) {
        return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
    }
    float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
    float noise(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
    }
    float fbm(vec2 p) {
        float v = 0.0, amp = 0.5;
        for (int i = 0; i < 4; i++) { v += amp * noise(p); p *= 2.0; amp *= 0.5; }
        return v;
    }

    void main() {
        vec3 col = toSRGB(clamp(texture2D(tPaint, vUv).rgb, 0.0, 1.0));

        // the article's grading: quantize brightness into bands, push darks down and lights up
        float gray = dot(col, vec3(0.299, 0.587, 0.114));
        float n = 16.0;
        float qn = clamp(floor(gray * (n - 1.0) + 0.5) / (n - 1.0), 0.2, 0.7);
        vec3 graded = qn < 0.5 ? mix(vec3(0.1), col, qn * 2.0) : mix(col, vec3(1.0), (qn - 0.5) * 2.0);
        col = mix(col, graded, grade);

        // saturation
        col = mix(vec3(dot(col, vec3(0.2125, 0.7154, 0.0721))), col, saturation);

        gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
    }
`;

export class Painterly {
    constructor(renderer) {
        this.renderer = renderer;
        this.settings = {
            radius: 8,          // brush size in pixels of the (scaled) image: bigger = broader strokes (and slower)
            alpha: 1,           // stroke stretch along edges: lower = longer strokes (the article used 25 = almost round)
            hardness: 8,
            sharpness: 8,
            grade: 0,           // 0..1: the article's banded colour grading (0 keeps your palette)
            saturation: 1.05,
            strokes: 0.25,      // base brushstroke pattern strength (0 = off)
            strokeLength: 22,   // stroke size in pixels of the (scaled) image
            strokeWidth: 3,
            wobble: 1.5,        // roughen edges, in pixels (0 = off)
            scale: 0.6,         // the effect runs on an image this fraction of the screen size, so strokes
                                // look 1/scale times bigger on screen (and it is faster); 1 = full size
        };

        const target = (samples = 0) => new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples });
        this.sceneTarget = target(4);   // 4x MSAA, like antialias on the normal canvas
        this.tensorTarget = target();
        this.strokeTarget = target();
        this.paintTarget = target();

        const pass = (fragmentShader, uniforms) => new FullScreenQuad(
            new THREE.ShaderMaterial({ vertexShader, fragmentShader, uniforms, depthTest: false, depthWrite: false })
        );
        this.tensor = pass(tensorShader, {
            tScene: { value: this.sceneTarget.texture }, texel: { value: new THREE.Vector2() },
        });
        this.stroke = pass(strokeShader, {
            tScene: { value: this.sceneTarget.texture }, tTensor: { value: this.tensorTarget.texture },
            texel: { value: new THREE.Vector2() },
            strength: { value: 0 }, strokeLength: { value: 1 }, strokeWidth: { value: 1 }, wobble: { value: 0 },
        });
        this.kuwahara = pass(kuwaharaShader, {
            tScene: { value: this.strokeTarget.texture }, tTensor: { value: this.tensorTarget.texture },
            texel: { value: new THREE.Vector2() },
            radius: { value: 0 }, alpha: { value: 0 }, hardness: { value: 0 }, sharpness: { value: 0 },
        });
        this.final = pass(finalShader, {
            tPaint: { value: this.paintTarget.texture }, resolution: { value: new THREE.Vector2() },
            grade: { value: 0 }, saturation: { value: 1 },
        });

        const size = renderer.getSize(new THREE.Vector2());
        this.setSize(size.x, size.y);
    }

    setSize(width, height) {
        const w = Math.max(1, Math.round(width * this.settings.scale));
        const h = Math.max(1, Math.round(height * this.settings.scale));
        for (const t of [this.sceneTarget, this.tensorTarget, this.strokeTarget, this.paintTarget]) t.setSize(w, h);
        this.tensor.material.uniforms.texel.value.set(1 / w, 1 / h);
        this.stroke.material.uniforms.texel.value.set(1 / w, 1 / h);
        this.kuwahara.material.uniforms.texel.value.set(1 / w, 1 / h);
        this.final.material.uniforms.resolution.value.set(w, h);
    }

    render(scene, camera) {
        const r = this.renderer, s = this.settings;
        const k = this.kuwahara.material.uniforms, f = this.final.material.uniforms;
        k.radius.value = s.radius; k.alpha.value = s.alpha; k.hardness.value = s.hardness; k.sharpness.value = s.sharpness;
        f.grade.value = s.grade; f.saturation.value = s.saturation;
        const b = this.stroke.material.uniforms;
        b.strength.value = s.strokes; b.strokeLength.value = s.strokeLength; b.strokeWidth.value = s.strokeWidth; b.wobble.value = s.wobble;

        r.setRenderTarget(this.sceneTarget);  r.render(scene, camera);
        r.setRenderTarget(this.tensorTarget); this.tensor.render(r);
        r.setRenderTarget(this.strokeTarget); this.stroke.render(r);
        r.setRenderTarget(this.paintTarget);  this.kuwahara.render(r);
        r.setRenderTarget(null);              this.final.render(r);
    }
}
