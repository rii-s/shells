// The chair floating in the water. Press E at it for the Discovered menu (menu-flow.js).
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { PEACH } from './palette.js';
import { SEA, TIDE } from './terrain.js';
import { scene, camera, screenCentre } from './world.js';

const { sin } = Math;

// ---- CHAIR ----------------------------------
// "Metal Folding Chair" by 3leggedmagpie on Sketchfab (resources/chair.gltf + scene.bin)
// texture / color same as shells
const CHAIR_HEIGHT = 2;
const chair = new THREE.Group();
chair.position.set(2, -20, 13);
chair.rotation.y = Math.PI;     // face beach
scene.add(chair);

// import 3d chair model
new GLTFLoader().load('./resources/chair.gltf', gltf => {
    const model = gltf.scene;
    const material = new THREE.MeshStandardMaterial({ color: PEACH, flatShading: true });
    model.traverse(o => { if (o.isMesh) { o.material = material; o.castShadow = true; } });
    // size it, stand it on its feet, and centre it
    const box = new THREE.Box3().setFromObject(model);
    model.scale.multiplyScalar(CHAIR_HEIGHT / (box.max.y - box.min.y));
    box.setFromObject(model);
    model.position.sub(new THREE.Vector3((box.min.x + box.max.x) / 2, box.min.y, (box.min.z + box.max.z) / 2));
    chair.add(model);
    // hitbox
    const size = box.getSize(new THREE.Vector3());
    const hitbox = new THREE.Mesh(new THREE.BoxGeometry(size.x, size.y, size.z), new THREE.MeshBasicMaterial());
    hitbox.position.y = size.y / 2;
    hitbox.visible = false;
    chair.add(hitbox);
}, undefined, err => console.warn("couldn't load the chair", err));

export function updateChair(t) {      // bob with the waves
    chair.position.y = SEA + 0.8 * TIDE * sin(t * 0.8) - 0.6 + 0.03 * sin(t * 2.1);
    chair.rotation.set(0.08 * sin(t * 1.3), Math.PI, 0.08 * sin(t * 1.7));
}

// check dist to chari
const chairRay = new THREE.Raycaster();
chairRay.far = 4;           // how close you need to be to the chair
export function chairInView() {
    chairRay.setFromCamera(screenCentre, camera);
    return chairRay.intersectObject(chair).length > 0;
}
