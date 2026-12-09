// renderer, camera, light, sky
import * as THREE from 'three';
import { Painterly } from '../shared/painterly.js';
import { SKY_TOP, HORIZON, DRY_SAND, PEACH } from './palette.js';
import { height } from './terrain.js';

// ---- SCENE -----------------------------------------------------------------
export const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setSize(innerWidth, innerHeight);
renderer.setPixelRatio(devicePixelRatio);

// Painterly brush-stroke post-processing (painterly.js). Tweak painter.settings to change the look.
export const painter = new Painterly(renderer);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
document.body.appendChild(renderer.domElement);

export const scene = new THREE.Scene();
scene.fog = new THREE.Fog(HORIZON, 40, 80);

export const camera = new THREE.PerspectiveCamera(70, innerWidth / innerHeight, 0.05, 1000);
camera.position.set(0, height(0, -8) + 1.6, -8);
camera.lookAt(0, 0, 30);

// the middle of the screen (for looking at things)
export const screenCentre = new THREE.Vector2(0, 0);

// ---- LIGHT -----------------------------------------------------------------
scene.add(new THREE.HemisphereLight(SKY_TOP, DRY_SAND, 1.7));

const sun = new THREE.DirectionalLight('#fff8ee', 1.8);
sun.position.set(-20, 50, 30);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -70, right: 70, top: 70, bottom: -70, far: 200 });
scene.add(sun);

// ---- SKY: a big sphere, sky.png wrapped to sphere -------
const skyGeo = new THREE.SphereGeometry(500, 32, 16);
const skyTex = new THREE.TextureLoader().load('./resources/sky.png');
skyTex.colorSpace = THREE.SRGBColorSpace;
skyTex.wrapS = THREE.RepeatWrapping;
skyTex.repeat.x = -1;
const sky = new THREE.Mesh(skyGeo, new THREE.MeshBasicMaterial({ map: skyTex, side: THREE.BackSide, fog: false }));
scene.add(sky);

// PARALLAX
// 0 = no parallax
const SKY_PARALLAX = 4;
export function updateSky() {
    sky.position.set(camera.position.x * (1 - SKY_PARALLAX), camera.position.y, camera.position.z * (1 - SKY_PARALLAX));
}

// resizing browser
addEventListener('resize', () => {
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(innerWidth, innerHeight);
    painter.setSize(innerWidth, innerHeight);
});
