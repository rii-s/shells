// The "Discovered" menu: a carousel of the shells you've listened to.
// It draws on its own see-through canvas on top of the beach (which is looking up at the sky by then).
// The main shell is in the middle; the one before and after sit behind it on either side, in fog.
// Drag to turn the main shell, click it to hear it, the arrows (or ← →) to turn the carousel, X or Esc to close.
import * as THREE from 'three';

const SPACING = 2.4;   // how far apart the shells sit sideways
const BACK = 2.5;      // how far behind the side shells sit (further back = foggier)

const css = `
#menu { position: fixed; inset: 0; display: none; z-index: 10; color: white; font-family: inherit;
        text-shadow: 0 1px 8px rgba(0, 0, 0, 0.25); user-select: none;
        opacity: 0; transform: scale(0.6); transition: opacity 0.7s ease-out, transform 0.7s cubic-bezier(0.2, 0.8, 0.2, 1); }
#menu.shown { opacity: 1; transform: none; }   /* fades in and grows from the middle when it opens, */
#menu:not(.shown) { pointer-events: none; }    /* and shrinks and fades out when it closes */
#menu canvas { position: absolute; inset: 0; cursor: grab; }
#menu canvas:active { cursor: grabbing; }
#menu h1 { position: absolute; top: 9vh; width: 100%; margin: 0; text-align: center; font-weight: 400; font-size: 34px; pointer-events: none; }
#menu .name, #menu .empty { position: absolute; width: 100%; text-align: center; font-size: 16px; pointer-events: none; }
#menu .name { bottom: 14vh; }
#menu .empty { top: 48%; font-size: 18px; }
#menu button { position: absolute; background: none; border: 0; color: white; cursor: pointer; font: inherit;
               text-shadow: inherit; line-height: 1; padding: 10px 16px; }
#menu .prev, #menu .next { top: 50%; transform: translateY(-50%); font-size: 64px; }
#menu .prev { left: 4vw; }
#menu .next { right: 4vw; }
#menu .close { top: 20px; right: 24px; font-size: 36px; }
#menu button:hover { opacity: 0.7; }
`;

export class ShellMenu {
    // onPick(holder, material): the main shell was clicked. react(material): makes a material able to
    // swell with the sound (from beach.html), so the shell here reacts while it plays.
    // onMove(): the carousel was turned
    constructor({ color, onClose, onPick, react, onMove }) {
        this.onMove = onMove;
        this.react = react;
        const style = document.createElement('style');
        style.textContent = css;
        document.head.append(style);

        this.root = document.createElement('div');
        this.root.id = 'menu';
        this.root.innerHTML = `
            <h1>Discovered:</h1>
            <div class="empty">Empty...</div>
            <div class="name"></div>
            <button class="prev" title="Previous">‹</button>
            <button class="next" title="Next">›</button>
            <button class="close" title="Close (Esc)">×</button>`;
        document.body.append(this.root);
        this.nameEl = this.root.querySelector('.name');
        this.emptyEl = this.root.querySelector('.empty');
        this.prevEl = this.root.querySelector('.prev');
        this.nextEl = this.root.querySelector('.next');
        this.prevEl.onclick = () => this.step(-1);
        this.nextEl.onclick = () => this.step(1);
        this.root.querySelector('.close').onclick = () => onClose();

        // its own renderer, with a see-through background so the sky shows behind
        this.renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
        this.renderer.setPixelRatio(devicePixelRatio);
        this.root.prepend(this.renderer.domElement);
        this.scene = new THREE.Scene();
        this.scene.fog = new THREE.Fog('#ffffff', 6.5, 10.5);   // the side shells, further back, fade into white
        this.camera = new THREE.PerspectiveCamera(35, 1, 0.1, 50);
        this.camera.position.set(0, 0, 6);
        this.scene.add(new THREE.HemisphereLight('#ffffff', '#e5dac6', 2));
        const sun = new THREE.DirectionalLight('#fff8ee', 1.6);
        sun.position.set(2, 4, 5);
        this.scene.add(sun);
        this.material = new THREE.MeshStandardMaterial({ color, roughness: .5, side: THREE.DoubleSide });

        // drag to turn the main shell
        let last = null;
        const canvas = this.renderer.domElement;
        let down = null;
        canvas.addEventListener('pointerdown', e => { last = down = [e.clientX, e.clientY]; canvas.setPointerCapture(e.pointerId); });
        canvas.addEventListener('pointerup', e => {
            last = null;
            // a click (not a drag) on the main shell plays it
            if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 5) return;
            const main = this.current(), r = canvas.getBoundingClientRect();
            if (!main || !onPick) return;
            const ndc = new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
            const ray = new THREE.Raycaster();
            ray.setFromCamera(ndc, this.camera);
            if (ray.intersectObject(main.group).length) onPick(main.holder, main.material);
        });
        canvas.addEventListener('pointermove', e => {
            const main = this.current();
            if (!last || !main) return;
            main.group.rotation.y += (e.clientX - last[0]) * 0.01;
            main.group.rotation.x = Math.max(-1.4, Math.min(1.4, main.group.rotation.x + (e.clientY - last[1]) * 0.01));
            last = [e.clientX, e.clientY];
        });
        this.dragging = () => last !== null;

        addEventListener('keydown', e => {
            if (!this.isOpen) return;
            if (e.code === 'ArrowLeft') this.step(-1);
            if (e.code === 'ArrowRight') this.step(1);
        });
        this.items = [];
        this.isOpen = false;
    }

    // items: [{ geometry, name }], in the order they were discovered
    open(items) {
        this.clear();                          // in case it's reopened while still fading out
        this.items = items.map(({ geometry, name, holder }) => {
            geometry.computeBoundingSphere();
            const material = this.material.clone();   // each its own, so only the one playing swells
            if (this.react) this.react(material);
            const mesh = new THREE.Mesh(geometry, material);
            mesh.rotation.x = -Math.PI / 2;   // apex up, as on the beach and in gen_shell.html
            mesh.scale.set(1, -1, 1).multiplyScalar(1.1 / geometry.boundingSphere.radius);
            const group = new THREE.Group();
            group.add(mesh);
            this.scene.add(group);
            return { group, material, holder, name: name.replace(/\.wav$/i, '') };
        });
        this.index = this.pos = Math.max(0, this.items.length - 1);   // start on the newest
        this.emptyEl.style.display = this.items.length ? 'none' : 'block';
        this.prevEl.style.display = this.nextEl.style.display = this.items.length > 1 ? 'block' : 'none';
        this.root.style.display = 'block';
        this.root.classList.remove('shown');
        void this.root.offsetWidth;            // start from the small, see-through state...
        this.root.classList.add('shown');      // ...then fade in and grow (the CSS transition)
        this.isOpen = true;
    }

    // shrink and fade out (the CSS transition), then hide once it's gone
    close() {
        this.isOpen = false;
        this.root.classList.remove('shown');
        this.hideTimer = setTimeout(() => this.clear(), 700);
    }

    clear() {
        clearTimeout(this.hideTimer);
        for (const it of this.items) { this.scene.remove(it.group); it.material.dispose(); }   // the shapes still belong to the beach shells
        this.items = [];
        this.root.style.display = 'none';
    }

    step(dir) {
        const n = this.items.length;
        if (n < 2) return;
        this.index += dir;   // keeps counting up or down, so the carousel always slides the way you clicked
        if (this.onMove) this.onMove();
    }

    current() {
        const n = this.items.length;
        return n ? this.items[((Math.round(this.pos) % n) + n) % n] : null;
    }

    update(dt) {
        if (this.root.style.display !== 'block') return;   // keeps drawing while it fades out
        const w = innerWidth, h = innerHeight, size = this.renderer.getSize(new THREE.Vector2());
        if (size.x !== w || size.y !== h) {
            this.renderer.setSize(w, h);
            this.camera.aspect = w / h;
            this.camera.updateProjectionMatrix();
        }

        // slide the carousel toward the chosen shell
        const n = this.items.length;
        this.pos += (this.index - this.pos) * Math.min(1, dt * 6);
        const main = this.current();
        for (let k = 0; k < n; k++) {
            const it = this.items[k];
            let slot = k - this.pos;                                  // 0 = middle, ±1 = the sides
            slot = ((slot % n) + n + n / 2) % n - n / 2;              // go round in a loop
            const a = Math.abs(slot);
            it.group.visible = n >= 3 ? a < 1.4 : a < 0.95;            // fewer than 3: the sides stay empty
            it.group.position.set(slot * SPACING, 0, -Math.min(a, 1.4) * BACK);
            it.group.scale.setScalar(1 - 0.25 * Math.min(a, 1));
            if (!(it === main && this.dragging())) it.group.rotation.y += dt * 0.4;   // slowly turning
        }
        this.nameEl.textContent = main ? main.name : '';
        this.renderer.render(this.scene, this.camera);
    }
}
