// Sound file -> shell parameters. A copy of the analysis and mapping in audio_shell.html,
// as a module so other pages (beach.html) can use it. Needs Meyda loaded on the page first:
// <script src="https://cdn.jsdelivr.net/npm/meyda@5.6.3/dist/web/meyda.min.js"></script>

// ---- AUDIO FEATURES (same analysis as index.html, plus 4 extras) -----------
const FRAME = 1024;   // samples per analysis window. Must be a power of 2 for Meyda.
const HOP   = 512;    // step between windows (50% overlap)

const mean = a => a.reduce((s, x) => s + x, 0) / (a.length || 1);
const std  = a => { const m = mean(a); return Math.sqrt(mean(a.map(x => (x - m) ** 2))); };
const finite = a => a.filter(Number.isFinite);
const percentile = (a, q) => { const s = [...a].sort((x, y) => x - y); return s[Math.floor(q * (s.length - 1))]; };

// Mix all channels down to one mono Float32Array
function toMono(buf) {
  const out = new Float32Array(buf.length);
  for (let c = 0; c < buf.numberOfChannels; c++) {
    const d = buf.getChannelData(c);
    for (let i = 0; i < d.length; i++) out[i] += d[i] / buf.numberOfChannels;
  }
  return out;
}

export async function extractFeatures(file) {
  const ctx = new AudioContext();
  const audio = await ctx.decodeAudioData(await file.arrayBuffer());
  ctx.close();
  const signal = toMono(audio);

  Meyda.bufferSize = FRAME;
  Meyda.sampleRate = audio.sampleRate;
  const binHz = audio.sampleRate / FRAME;   // Meyda gives centroid/spread in FFT bins; this converts to Hz

  const f = { rms: [], zcr: [], centroid: [], flatness: [], rolloff: [], spread: [], low: [], high: [] };
  for (let i = 0; i + FRAME <= signal.length; i += HOP) {
    const r = Meyda.extract(['rms', 'zcr', 'spectralCentroid', 'spectralFlatness', 'spectralRolloff',
                             'spectralSpread', 'amplitudeSpectrum'], signal.subarray(i, i + FRAME));
    f.rms.push(r.rms);
    f.zcr.push(r.zcr / (FRAME - 1));   // normalise to 0–1
    if (r.rms > 1e-4) {                // skip digital silence for spectral features
      f.centroid.push(r.spectralCentroid * binHz);
      f.flatness.push(r.spectralFlatness);
      f.rolloff.push(r.spectralRolloff);
      f.spread.push(r.spectralSpread * binHz);
      // share of energy below 250 Hz and above 4 kHz
      const a = r.amplitudeSpectrum;
      let total = 0, low = 0, high = 0;
      for (let k = 0; k < a.length; k++) {
        const e = a[k] * a[k], hz = k * binHz;
        total += e;
        if (hz < 250) low += e;
        if (hz > 4000) high += e;
      }
      f.low.push(low / (total || 1));
      f.high.push(high / (total || 1));
    }
  }
  if (!f.rms.length) throw new Error('File is shorter than one analysis frame.');

  // "Events": frames that jump well above the recording's own typical loudness
  const rmsMean = mean(f.rms), rmsStd = std(f.rms);
  let events = 0;
  for (let i = 1; i < f.rms.length; i++)
    if (f.rms[i] - f.rms[i - 1] > rmsStd && f.rms[i] > rmsMean) events++;

  return {
    loudness:     rmsMean,                        // average RMS (0–1)
    dynamics:     rmsStd,                         // how much loudness varies
    eventfulness: events / f.rms.length,          // fraction of frames with a sudden jump
    noisiness:    mean(f.zcr),                    // zero-crossing rate (0–1)
    brightness:   mean(finite(f.centroid)),       // spectral centroid (Hz)
    tonality:     1 - mean(finite(f.flatness)),   // 0 = pure noise, 1 = pitched
    rolloff:      mean(finite(f.rolloff)),        // Hz below which most energy sits
    bandwidth:    mean(finite(f.spread)),         // spectral spread (Hz)
    peakToMean:   percentile(f.rms, 0.99) / (rmsMean || 1),                   // loudest moments vs. average
    brightVar:    std(finite(f.centroid)) / (mean(finite(f.centroid)) || 1), // how much the timbre changes
    lowShare:     mean(f.low),                    // energy below 250 Hz (0–1)
    highShare:    mean(f.high),                   // energy above 4 kHz (0–1)
  };
}

// ---- FEATURES → SHELL ------------------------------------------------------
// Step 1: scale each feature to 0–1. The ranges are the lowest/highest values found
//         in the "sound files copy" recordings, so those recordings use the whole range.
// Step 2: combine features that move together into 4 qualities: heavy, spiky, hiss, flicker.
// Step 3: the shell TYPE is the one whose prototype sound is nearest to these 4 qualities.
// Step 4: place each parameter inside that type's range (taken from the gen_shell presets).
// Step 5: pick a bump style.
// Edit the numbers here to change the mapping.
const clamp01  = x => Math.min(1, Math.max(0, x));
const norm     = (x, lo, hi) => clamp01((x - lo) / (hi - lo));
const lognorm  = (x, lo, hi) => norm(Math.log(x), Math.log(lo), Math.log(hi));   // for Hz, loudness, tiny shares
const lerp     = (a, b, t) => a + (b - a) * t;
const push     = t => clamp01(0.5 + (t - 0.5) * 1.4);   // exaggerate differences so shells spread out more

// Each type: its prototype sound (4 qualities), the presets it is based on, and parameter ranges
// read off those presets (radius = 100). size = opening width / radius, aspect = opening height / width.
const TYPES = {
  //              heavy, spiky, hiss, flicker
  spire: { proto: [0.10, 0.55, 0.60, 0.05], like: 'Turritella, Auger, Wentletrap',
           Alpha: [86, 89],   Beta: [2, 10],  phi: [-45, 55],  mu: [1, 12], Omega: [-2, 1],  size: [0.06, 0.25], aspect: [1, 1.5] },
  top:   { proto: [0.60, 0.50, 0.90, 0.10], like: 'Commercial top, Tiger maurea',
           Alpha: [85, 88],   Beta: [7, 15],  phi: [-45, -24], mu: [1, 5],  Omega: [-2, 1],  size: [0.3, 0.85],  aspect: [0.5, 1] },
  egg:   { proto: [0.50, 0.60, 0.25, 0.40], like: 'Olive, Glory-of-the-sea cone',
           Alpha: [87, 88.5], Beta: [7, 12],  phi: [70, 80],   mu: [0, 2],  Omega: [0, 0],   size: [0.6, 0.86],  aspect: [0.15, 0.3] },
  body:  { proto: [0.90, 0.30, 0.10, 0.35], like: 'Whelk, Giant tun, Horse conch, Natica',
           Alpha: [82, 86],   Beta: [2, 42],  phi: [-56, 70],  mu: [0, 10], Omega: [0, 30],  size: [0.2, 0.85],  aspect: [0.35, 1.75] },
  coil:  { proto: [0.75, 0.55, 0.30, 0.90], like: 'Nautilus, Ammonite, Argonaut, Planorbis',
           Alpha: [80, 84],   Beta: [85, 90], phi: [0, 20],    mu: [0, 1],  Omega: [0, 5],   size: [0.4, 1],     aspect: [0.75, 1.8] },
};

export function featuresToShell(f) {
  // Step 1: 0–1 versions of each feature (ranges from the sound files copy recordings)
  const s = {
    loud:   lognorm(f.loudness, 0.002, 0.22),
    tonal:  norm(f.tonality, 0.74, 0.98),
    band:   lognorm(f.bandwidth, 1400, 5000),
    relDyn: norm(f.dynamics / (f.loudness || 1), 0.45, 1.3),
    peak:   norm(f.peakToMean, 2.2, 6.5),
    events: norm(f.eventfulness, 0.01, 0.17),
    noise:  lognorm(f.noisiness, 0.004, 0.036),
    high:   lognorm(f.highShare, 0.00008, 0.022),
    low:    norm(f.lowShare, 0.62, 1),
    flick:  norm(f.brightVar, 0.26, 1.15),
  };

  // Step 2: four qualities (each is the average of features that rise and fall together)
  const q = {
    heavy:   (s.loud + s.tonal + (1 - s.band)) / 3,      // loud, dark, droning
    spiky:   (s.relDyn + s.peak + (1 - s.events)) / 3,   // rare loud bursts over a quiet background
    hiss:    (s.noise + s.high + (1 - s.low)) / 3,       // high-frequency content vs. rumble
    flicker: s.flick,                                    // timbre keeps changing
  };

  // Step 3: nearest prototype wins
  const v = [q.heavy, q.spiky, q.hiss, q.flicker];
  const distance = t => Math.hypot(...TYPES[t].proto.map((p, i) => p - v[i]));
  const type = Object.keys(TYPES).reduce((a, b) => (distance(b) < distance(a) ? b : a));
  const T = TYPES[type];
  const at = (range, t) => lerp(range[0], range[1], push(t));   // place t inside a type's range

  // Step 4: shape, using the type's ranges
  const radius = 100;
  const ea = radius * at(T.size, s.loud);   // louder = bigger opening
  const shell = {
    radius,
    Alpha: at(T.Alpha, 1 - s.relDyn),       // jumpier = faster growth / more flare
    Beta:  at(T.Beta, s.band),              // wider band = wider cone
    phi:   at(T.phi, s.events),             // tilt of the opening
    mu:    at(T.mu, s.noise),               // noisier = more twisted opening
    Omega: at(T.Omega, s.flick),            // changing timbre = opening turned further
    ea,
    eb:    ea * at(T.aspect, s.tonal),      // shape of the opening
    ...bumps(q, s, ea),
  };

  return { shell, type, like: T.like, qualities: q, scaled: s };
}

// Step 5: bump style. Sizes are relative to the opening (ea) so bumps show on any size of shell.
function bumps(q, s, ea) {
  if (q.spiky > 0.65) {
    // bursts over quiet = a row of spikes in one spot on the opening (like Horse conch, Ostrich foot)
    const N = Math.round(lerp(5, 12, push(s.events)));
    return { N, W1: lerp(45, 15, push(q.hiss)), W2: (360 / N) * 0.25, L: ea * lerp(0.3, 0.8, push(q.spiky)), P: lerp(-90, 90, push(s.tonal)) };
  }
  if (q.hiss > 0.55) {
    // hiss = many thin ribs all the way around (like Wentletrap)
    const N = Math.round(lerp(14, 36, push(q.hiss)));
    return { N, W1: 3000, W2: (360 / N) * 0.2, L: ea * lerp(0.06, 0.18, push(s.loud)), P: 0 };
  }
  if (q.flicker > 0.45) {
    // changing timbre = a few broad swellings (like the varices on a murex)
    const N = Math.round(lerp(3, 7, push(q.flicker)));
    return { N, W1: lerp(90, 200, push(s.band)), W2: (360 / N) * 0.35, L: ea * lerp(0.15, 0.35, push(q.flicker)), P: lerp(-60, 60, push(s.events)) };
  }
  return { N: 0, W1: 0, W2: 0, L: 0, P: 0 };   // calm, even sound = smooth shell
}
