// Listening to shells: look at one and it plays its recording, swelling with the sound (swell.js).
import * as THREE from 'three';
import { camera, screenCentre } from './world.js';
import { controls } from './player.js';
import { shells } from './shells.js';
import { REACT } from './swell.js';
import { discover, DISCOVER_AFTER } from './discovery.js';
import { state } from './state.js';

const { max } = Math;

// ---- LISTENING TO SHELLS ---------------------------------------------------
// Look at a shell for LISTEN_AFTER seconds and it plays the recording it was made from. While it plays,
// its surface swells with the recording's loudness, measured against the recording itself (its quiet parts
// = still, its loud parts = full). Each point only moves outward from the middle of its own ring, by at
// most REACT x that ring's thickness, so the shell keeps its shape. Same as clicking a shell in gen_shell.html.
const LISTEN_AFTER = 1;        // seconds of looking before it plays
const STOP_AFTER = 0.4;        // seconds of looking away before it stops (a short grace, so a wobble doesn't cut it off)
const FADE = 0.8;              // seconds to ease the sound and movement in at the start, and out when it stops or ends
const HOP = 1024;              // loudness is measured in steps of this many samples
// Volume: every recording is turned DOWN (never up) so its loud parts sit at about LOUDEST_DB and its
// single loudest moment is no louder than PEAK_DB (mostly-quiet recordings with sudden bursts, like many
// of the spiral shells, would otherwise blast). Then a limiter squashes any very short peaks above LIMIT_DB.
const LOUDEST_DB = -24;        // lower = quieter overall
const PEAK_DB = -20;           // lower = the sudden loud moments are quieter
const LIMIT_DB = -18;          // nothing gets much louder than this
const MENU_LOUDER = 2;         // shells played in the menu are this many times louder (2 = +6 dB, which just reaches LIMIT_DB)
let limiter = null;
function output() {
    if (!limiter) {
        limiter = audioCtx.createDynamicsCompressor();
        limiter.threshold.value = LIMIT_DB;
        limiter.knee.value = 0;
        limiter.ratio.value = 20;
        limiter.attack.value = 0.003;
        limiter.release.value = 0.25;
        limiter.connect(audioCtx.destination);
    }
    return limiter;
}
const shellRay = new THREE.Raycaster();
shellRay.far = 6;              // how far away a shell can be and still be "looked at"
let audioCtx = null, playing = null, gazed = null, gazeTime = 0, awayTime = 0, playToken = 0;
let players = [];              // the shell you're listening to, plus any still fading out


// the shell that's playing right now (null if none)
export const nowPlaying = () => playing?.holder ?? null;

// loudness over time (0–1) relative to the recording itself, in decibels:
// its quietest 10% count as 0 and its loudest 5% as 1, so a few spikes don't set the scale
function makeEnvelope(buf) {
    const n = max(1, Math.floor(buf.length / HOP));
    const env = new Float32Array(n);
    for (let c = 0; c < buf.numberOfChannels; c++) {
        const d = buf.getChannelData(c);
        for (let f = 0; f < n; f++) {
            let sum = 0;
            for (let i = f * HOP; i < Math.min(d.length, (f + 1) * HOP); i++) sum += d[i] * d[i];
            env[f] += sum / HOP / buf.numberOfChannels;
        }
    }
    for (let f = 0; f < n; f++) env[f] = 10 * Math.log10(env[f] + 1e-12);
    const sorted = Array.from(env).sort((x, y) => x - y);
    const lo = sorted[Math.floor(0.1 * (n - 1))], hi = sorted[Math.floor(0.95 * (n - 1))];
    for (let f = 0; f < n; f++) env[f] = Math.min(1, Math.max(0, (env[f] - lo) / ((hi - lo) || 1)));
    const peak = sorted[n - 1];                                    // the single loudest moment
    const volume = Math.min(1, 10 ** ((LOUDEST_DB - hi) / 20), 10 ** ((PEAK_DB - peak) / 20));
    return { envelope: env, envRate: buf.sampleRate / HOP, volume };
}

// how far faded in a player is right now (0–1): rises over FADE at the start, falls over FADE before
// the recording ends, and falls from wherever it was once stopShell() is called. The volume follows the same curve.
function fadeOf(p, now) {
    let f = Math.min(1, (now - p.startedAt) / FADE, (p.endsAt - now) / FADE);
    if (p.stopAt != null) f = Math.min(f, 1 - (now - p.stopAt) / FADE);
    return Math.max(0, f);
}

// also: another material that should swell along with it (the shell's copy in the menu)
export async function playShell(holder, also = null) {
    stopShell();
    const token = ++playToken, d = holder.userData;
    try {
        audioCtx ??= new AudioContext();
        await audioCtx.resume();
        if (!d.buffer) {
            d.buffer = await audioCtx.decodeAudioData(await d.file.arrayBuffer());
            Object.assign(d, makeEnvelope(d.buffer));
        }
    } catch (err) {
        console.warn("couldn't play", d.file?.name, err);
        d.failed = true;
        return;
    }
    if (token !== playToken) return;   // you looked at another shell meanwhile
    // this shell may still be fading out from a moment ago: let the new play take over its surface
    for (const old of players.filter(q => q.holder === holder)) finish(old, false);

    const src = audioCtx.createBufferSource(), gain = audioCtx.createGain();
    src.buffer = d.buffer;
    src.connect(gain).connect(output());
    const t0 = audioCtx.currentTime, p = { holder, src, gain, startedAt: t0, endsAt: t0 + d.buffer.duration, level: 0, stopAt: null,
                                           materials: [d.mesh.material, also].filter(Boolean),
                                           volume: d.volume * (also ? MENU_LOUDER : 1) };   // louder when played in the menu
    // volume: ease in from silence, and ease out before the end
    const g = gain.gain;
    g.setValueAtTime(0, t0);
    g.linearRampToValueAtTime(p.volume, t0 + Math.min(FADE, d.buffer.duration / 2));
    if (d.buffer.duration > 2 * FADE) {
        g.setValueAtTime(p.volume, p.endsAt - FADE);
        g.linearRampToValueAtTime(0, p.endsAt);
    }
    src.onended = () => { if (p.stopAt == null) discover(holder); finish(p, true); };   // a recording shorter than DISCOVER_AFTER counts once it ends
    players.push(p);
    playing = p;
    awayTime = 0;
    src.start(t0);
}

// ease the current shell out (sound and movement); it's removed once it's silent
export function stopShell() {
    playToken++;
    if (!playing) return;
    const p = playing, now = audioCtx.currentTime, from = fadeOf(p, now);
    playing = null;
    p.stopAt = now - FADE * (1 - from);          // so the fade carries on from where it is now
    const g = p.gain.gain;
    g.cancelScheduledValues(now);
    g.setValueAtTime(from * p.volume, now);
    g.linearRampToValueAtTime(0, now + FADE * from);
    p.src.stop(now + FADE * from + 0.05);
}

// done: forget the player and (if asked) put its shell back to its resting shape
function finish(p, restore) {
    p.src.onended = null;
    if (restore === false) {             // cut short: a very quick fade so it doesn't click
        const now = audioCtx.currentTime, g = p.gain.gain;
        g.cancelScheduledValues(now);
        g.setValueAtTime(g.value, now);
        g.linearRampToValueAtTime(0, now + 0.05);
        try { p.src.stop(now + 0.06); } catch {}
    }
    players = players.filter(q => q !== p);
    if (playing === p) playing = null;
    if (!restore) return;
    for (const m of p.materials) m.userData.swell.uAmount.value = 0;   // back to its resting shape
}

export function updateShellAudio(dt, time) {
    // which shell (if any) is in the middle of the screen?
    let target = null;
    state.lookHit = null;
    if (state.held) target = state.held;           // a shell you're carrying counts as looked at, so it plays while you hold it
    else if (controls.isLocked && shells.length) {
        shellRay.setFromCamera(screenCentre, camera);
        state.lookHit = shellRay.intersectObjects(shells.map(h => h.userData.hitbox))[0] ?? null;
        if (state.lookHit) target = state.lookHit.object.userData.holder;
    }
    if (target !== gazed) { gazed = target; gazeTime = 0; }
    if (!state.menuState) {                  // (in the menu, shells play when you click them there instead)
        if (gazed && gazed !== playing?.holder && !gazed.userData.failed) {
            gazeTime += dt;
            if (gazeTime >= LISTEN_AFTER) { gazeTime = -Infinity; playShell(gazed); }   // once per look
        }

        // looked away from the playing shell for long enough: ease it out
        if (playing) {
            awayTime = target === playing.holder ? 0 : awayTime + dt;
            if (awayTime >= STOP_AFTER) { awayTime = 0; stopShell(); }
        }
    }

    if (!audioCtx) return;
    const now = audioCtx.currentTime;
    for (const p of players) {
        // how loud the recording is right now (0–1); rise quickly, settle slowly
        const d = p.holder.userData;
        if (p === playing && now - p.startedAt >= DISCOVER_AFTER) discover(p.holder);   // listened long enough
        const f = Math.floor((now - p.startedAt) * d.envRate);
        const loud = d.envelope[Math.min(d.envelope.length - 1, max(0, f))];
        p.level += (loud - p.level) * (loud > p.level ? 0.5 : 0.12);
        // the swelling itself runs on the graphics card (swellMaterial); just tell it how much
        for (const m of p.materials) {
            const swell = m.userData.swell;
            swell.uAmount.value = REACT * p.level * fadeOf(p, now);   // eased in and out with the sound
            swell.uTime.value = time;                                  // moves the gentle ripple (WOBBLE = how much)
        }
    }
}
