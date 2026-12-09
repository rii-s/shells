// The recordings in SOUND_DIR: each becomes a shell on the beach, named by descriptions.js.
import { extractFeatures } from '../shared/audio.js';
import { addShell } from './shells.js';
import { DESCRIPTIONS } from './descriptions.js';

// ---- SHELLS FROM THE RECORDINGS ---------------------------------------------
// Every .wav in SOUND_DIR becomes a shell on the beach when the page loads (they appear one by one
// as each recording is analysed). The folder's contents come from the server's file listing
// (Live Server shows one). Where there's no listing (GitHub Pages), the recordings named in
// descriptions.js are loaded instead, so list every recording there.
const SOUND_DIR = './sound files copy/';

async function soundFileNames() {
    try {
        const res = await fetch(SOUND_DIR);
        const page = new DOMParser().parseFromString(await res.text(), 'text/html');
        const names = [...page.querySelectorAll('a[href]')]
            .map(a => decodeURIComponent(a.getAttribute('href').split('/').filter(Boolean).pop() || ''))
            .filter(name => /\.wav$/i.test(name));
        if (names.length) return [...new Set(names)];
    } catch {}
    return Object.keys(DESCRIPTIONS);
}

export async function loadShells() {
    for (const name of await soundFileNames()) {
        try {
            const res = await fetch(SOUND_DIR + encodeURIComponent(name));
            if (!res.ok) throw new Error(res.status + ' ' + res.statusText);
            const file = new File([await res.blob()], name);
            addShell(await extractFeatures(file), file);
        } catch (err) {
            console.warn("couldn't make a shell from", name, err);
        }
    }
}

// what a shell is called: your description from descriptions.js, or else its file name
export function shellName(holder) {
    const file = holder.userData.file.name;
    return DESCRIPTIONS[file]?.trim() || file.replace(/\.wav$/i, '');
}
