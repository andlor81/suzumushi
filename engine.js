// Suzumushi: the sound engine. Plain numbers in, plain numbers out, one sample at a time.
// No DOM in here. It runs in the page, in an AudioWorklet and in Node.
//
// Every cable carries one number per sample. By convention:
//   sound    -1 to 1
//   pitch    in octaves, 0 = middle C, 1 = one octave up
//   gate     0 or 1 (anything above 0.5 counts as on)
(function (root) {
const FAST = 2048, SLOW = 160, POINTS = 512;
const C4 = 261.6256, TAU = Math.PI * 2;
const clamp = (x, a, b) => x < a ? a : x > b ? b : x;

// Rounds off the corner of a saw or square so that it doesn't alias (polyBLEP).
const blep = (t, dt) => t < dt ? (t /= dt, t + t - t * t - 1) : t > 1 - dt ? (t = (t - 1) / dt, t * t + t + t + 1) : 0;

// knob: [key, label, min, max, start, curve, unit]. Curve 'exp' gives small values more room.
// out:  [key, label, kind]. Kind 'fast' is drawn as a wave, 'slow' as the last two seconds.
// make(sr) returns tick(i, o, k, c): inputs, outputs, knobs, and which inputs have a cable.
const TYPES = {
  keys: { name: 'Keyboard', only: true, ins: [], outs: [['pitch', 'pitch', 'slow'], ['gate', 'gate', 'slow']],
    knobs: [['glide', 'glide', 0, 0.5, 0, 'lin', 's']],
    about: 'Which key is down, and whether one is.',
    make(sr) {
      let p = 0;
      const tick = (i, o, k) => {
        p += (tick.pitch - p) * (k[0] < 0.002 ? 1 : 1 - Math.exp(-5 / (k[0] * sr)));
        o[0] = p; o[1] = tick.gate;
      };
      tick.pitch = 0; tick.gate = 0; return tick;
    } },
  seq: { name: 'Sequencer', wide: true, ins: [['clock', 'clock']], outs: [['pitch', 'pitch', 'slow'], ['gate', 'gate', 'slow']],
    knobs: [['bpm', 'tempo', 40, 240, 120, 'lin', 'bpm'],
      ...[0, 0, 12, 0, 3, 0, 7, 10].map((v, n) => ['s' + n, 'step ' + (n + 1), -12, 12, v, 'step', '']),
      ...[1, 1, 1, 0, 1, 1, 1, 0].map((v, n) => ['n' + n, 'on ' + (n + 1), 0, 1, v, 'step', ''])],
    about: 'Plays eight notes in a loop. A cable in "clock" replaces its own tempo.',
    make(sr) {
      let t = 0, was = 1; // starts as if the clock were high, so the first real edge counts
      const tick = (i, o, k, c) => {
        let high;
        if (c[0]) { high = i[0] > 0.5; if (high && !was) tick.step = (tick.step + 1) & 7; was = high; }
        else { t += k[0] / 30 / sr; if (t >= 1) { t -= 1; tick.step = (tick.step + 1) & 7; } high = t < 0.55; was = 1; }
        o[0] = k[1 + tick.step] / 12; o[1] = high && k[9 + tick.step] > 0.5 ? 1 : 0;
      };
      tick.step = 0; return tick;
    } },
  osc: { name: 'Oscillator', ins: [['pitch', 'pitch'], ['fm', 'bend']],
    outs: [['sine', 'sine', 'fast'], ['tri', 'triangle', 'fast'], ['saw', 'saw', 'fast'], ['square', 'square', 'fast']],
    knobs: [['tune', 'tune', -36, 36, 0, 'step', 'semitones'], ['fine', 'fine', -50, 50, 0, 'lin', 'cents'], ['bend', 'bend', 0, 4, 0.5, 'sq', 'oct'], ['width', 'width', 0.05, 0.95, 0.5, 'lin', '%']],
    about: 'A tone in four shapes. "bend" moves the pitch.',
    make(sr) {
      let p = 0;
      return (i, o, k) => {
        const f = clamp(C4 * Math.pow(2, i[0] + k[0] / 12 + k[1] / 1200 + i[1] * k[2]), 0.01, sr * 0.45), dt = f / sr, w = k[3];
        p += dt; if (p >= 1) p -= 1;
        o[0] = Math.sin(TAU * p);
        o[1] = 1 - 4 * Math.abs(((p + 0.25) % 1) - 0.5);
        o[2] = 2 * p - 1 - blep(p, dt);
        const q = p >= w ? p - w : p - w + 1;
        o[3] = (p < w ? 1 : -1) + blep(p, dt) - blep(q, dt);
      };
    } },
  noise: { name: 'Noise', ins: [['trig', 'catch']], outs: [['white', 'noise', 'fast'], ['hold', 'caught', 'slow']],
    knobs: [['range', 'range', 0, 2, 1, 'lin', '']],
    about: 'Pure chance. "catch" grabs one value and keeps it until the next pulse.',
    make() {
      let s = 0x2F6E2B1, was = 0, h = 0;
      return (i, o, k) => {
        s ^= s << 13; s ^= s >>> 17; s ^= s << 5;
        o[0] = s / 0x80000000;
        const on = i[0] > 0.5; if (on && !was) h = o[0]; was = on;
        o[1] = h * k[0];
      };
    } },
  lfo: { name: 'Slow wave', ins: [], outs: [['sine', 'sine', 'slow'], ['pulse', 'pulse', 'slow']],
    knobs: [['rate', 'rate', 0.05, 30, 2, 'exp', 'Hz']],
    about: 'Too slow to hear, made to move other things. "pulse" works as a gate or clock.',
    make(sr) { let p = 0; return (i, o, k) => { p += k[0] / sr; if (p >= 1) p -= 1; o[0] = Math.sin(TAU * p); o[1] = p < 0.5 ? 1 : 0; }; } },
  env: { name: 'Envelope', ins: [['gate', 'gate']], outs: [['env', 'shape', 'slow']],
    knobs: [['a', 'attack', 0.001, 3, 0.005, 'exp', 's'], ['d', 'decay', 0.005, 4, 0.25, 'exp', 's'], ['s', 'sustain', 0, 1, 0.5, 'lin', '%'], ['r', 'release', 0.005, 4, 0.25, 'exp', 's']],
    about: 'Turns a gate into a shape: up, down, hold, fade.',
    make(sr) {
      let v = 0, up = false, was = false;
      return (i, o, k) => {
        const on = i[0] > 0.5;
        if (on && !was) up = true; was = on;
        if (!on) { up = false; v -= v * (1 - Math.exp(-5 / (k[3] * sr))); }
        else if (up) { v += 1 / (k[0] * sr); if (v >= 1) { v = 1; up = false; } }
        else v += (k[2] - v) * (1 - Math.exp(-5 / (k[1] * sr)));
        o[0] = v;
      };
    } },
  filter: { name: 'Filter', ins: [['in', 'in'], ['mod', 'sweep']], outs: [['low', 'low', 'fast'], ['band', 'band', 'fast'], ['high', 'high', 'fast']],
    knobs: [['cut', 'cutoff', 30, 12000, 900, 'exp', 'Hz'], ['res', 'resonance', 0, 1, 0.3, 'lin', '%'], ['amt', 'sweep', 0, 6, 2, 'lin', 'oct']],
    about: 'Keeps the lows, a band, or the highs. "sweep" moves the cutoff.',
    make(sr) { // state variable filter, trapezoidal (Zavalishin, Simper)
      let a = 0, b = 0;
      return (i, o, k) => {
        const g = Math.tan(Math.PI * clamp(k[0] * Math.pow(2, i[1] * k[2]), 16, sr * 0.45) / sr), r = 2 - 1.97 * k[1];
        const h = (i[0] - (r + g) * a - b) / (1 + g * (g + r)), v = g * h + a, l = g * v + b;
        a = clamp(g * h + v, -8, 8); b = clamp(g * v + l, -8, 8);
        o[0] = l; o[1] = v; o[2] = h;
      };
    } },
  amp: { name: 'Amplifier', ins: [['in', 'in'], ['mod', 'control']], outs: [['out', 'out', 'fast']],
    knobs: [['level', 'level', 0, 2, 1, 'lin', '%']],
    about: 'Makes "in" as loud as "control" says. No cable there means fully open.',
    make: () => (i, o, k, c) => { o[0] = i[0] * k[0] * (c[1] ? Math.max(0, i[1]) : 1); } },
  mix: { name: 'Mixer', ins: [['a', 'in 1'], ['b', 'in 2'], ['c', 'in 3']], outs: [['out', 'out', 'fast']],
    knobs: [['a', '1', 0, 1, 0.5, 'lin', '%'], ['b', '2', 0, 1, 0.5, 'lin', '%'], ['c', '3', 0, 1, 0.5, 'lin', '%']],
    about: 'Adds up to three signals.',
    make: () => (i, o, k) => { o[0] = i[0] * k[0] + i[1] * k[1] + i[2] * k[2]; } },
  fold: { name: 'Folder', ins: [['in', 'in'], ['mod', 'more']], outs: [['out', 'out', 'fast']],
    knobs: [['amt', 'folds', 0.5, 8, 2, 'exp', '×']],
    about: 'Folds the peaks of a wave back down. Best with a sine.',
    make: () => (i, o, k) => { o[0] = Math.sin(i[0] * k[0] * (1 + Math.max(0, i[1])) * Math.PI / 2); } },
  delay: { name: 'Echo', ins: [['in', 'in']], outs: [['out', 'out', 'fast']],
    knobs: [['time', 'time', 0.001, 1, 0.3, 'exp', 's'], ['fb', 'repeat', 0, 0.995, 0.4, 'lin', '%'], ['mix', 'mix', 0, 1, 0.35, 'lin', '%']],
    about: 'Plays the sound again, a little darker each time.',
    make(sr) {
      const n = Math.ceil(sr * 1.05) + 4, buf = new Float32Array(n); let w = 0, last = 0;
      return (i, o, k) => {
        const at = w - Math.max(1, k[0] * sr) + n, j = Math.floor(at), f = at - j;
        const y = buf[j % n] * (1 - f) + buf[(j + 1) % n] * f, soft = (y + last) / 2; last = y;
        buf[w] = clamp(i[0] + soft * k[1], -4, 4); w = (w + 1) % n;
        o[0] = i[0] * (1 - k[2]) + y * k[2];
      };
    } },
  out: { name: 'Speaker', only: true, ins: [['in', 'in']], outs: [['out', 'sound', 'fast']],
    knobs: [['vol', 'volume', 0, 1, 0.4, 'sq', '%']],
    about: 'What arrives here is what you hear.',
    make() { let x = 0, y = 0; return (i, o, k) => { y = i[0] - x + 0.9995 * y; x = i[0]; o[0] = Math.tanh(y * k[0]); }; } },
};

// A patch is { mods: [{ id, type, k: { knob: value } }], wires: [[from id, out key, to id, in key]] }.
class Engine {
  constructor(sr) { this.sr = sr; this.mods = []; this.byId = {}; this.outs = []; this.n = 0; this.focus = ''; this.held = { pitch: 0, gate: 0 }; }

  // Modules that stay keep their state, so a change doesn't interrupt the sound.
  setPatch(patch) {
    const old = this.byId; this.byId = {};
    const mods = patch.mods.filter(m => TYPES[m.type]).map(m => {
      const T = TYPES[m.type], keep = old[m.id] && old[m.id].type === m.type ? old[m.id] : null;
      const x = keep || { id: m.id, type: m.type, tick: T.make(this.sr), i: new Float64Array(T.ins.length), o: new Float64Array(T.outs.length), k: null,
        rings: T.outs.map(() => ({ fast: new Float32Array(FAST), slow: new Float32Array(SLOW) })) };
      x.goal = T.knobs.map(([key, , lo, hi, start]) => { const v = m.k && Number(m.k[key]); return Number.isFinite(v) ? clamp(v, lo, hi) : start; });
      x.stepped = T.knobs.map(q => q[5] === 'step');
      if (!x.k) x.k = x.goal.slice();
      x.src = T.ins.map(() => null); x.c = T.ins.map(() => 0);
      return this.byId[m.id] = x;
    });
    for (const [from, out, to, inn] of patch.wires) {
      const a = this.byId[from], b = this.byId[to]; if (!a || !b) continue;
      const s = TYPES[a.type].outs.findIndex(q => q[0] === out), d = TYPES[b.type].ins.findIndex(q => q[0] === inn);
      if (s >= 0 && d >= 0) { b.src[d] = [a, s]; b.c[d] = 1; }
    }
    // Sources first. In a loop, someone has to go first and gets the previous sample.
    const order = [], seen = new Set();
    const visit = m => { if (seen.has(m)) return; seen.add(m); for (const s of m.src) if (s) visit(s[0]); order.push(m); };
    mods.forEach(visit); this.mods = order;
    this.outs = mods.flatMap(m => TYPES[m.type].outs.map((q, n) => ({ key: m.id + '.' + q[0], ring: m.rings[n] })));
    this.speaker = mods.find(m => m.type === 'out'); this.key(this.held.pitch, this.held.gate);
  }

  key(pitch, gate) { this.held = { pitch, gate }; for (const m of this.mods) if (m.type === 'keys') { m.tick.pitch = pitch; m.tick.gate = gate; } }

  render(out) {
    const mods = this.mods, slowEvery = Math.floor(this.sr * 2 / SLOW);
    for (let s = 0; s < out.length; s++) {
      if ((this.n & 31) === 0) for (const m of mods) for (let j = 0; j < m.k.length; j++) m.k[j] = m.stepped[j] ? m.goal[j] : m.k[j] + (m.goal[j] - m.k[j]) * 0.12;
      const f = this.n & FAST - 1, slow = this.n % slowEvery === 0 ? Math.floor(this.n / slowEvery) % SLOW : -1;
      for (const m of mods) {
        for (let j = 0; j < m.src.length; j++) { const q = m.src[j]; m.i[j] = q ? q[0].o[q[1]] : 0; }
        m.tick(m.i, m.o, m.k, m.c);
        for (let j = 0; j < m.o.length; j++) { const v = m.o[j]; m.rings[j].fast[f] = v; if (slow >= 0) m.rings[j].slow[slow] = v; }
      }
      out[s] = this.speaker ? this.speaker.o[0] : 0;
      this.n++;
    }
  }

  // Everything the page needs to draw: each output as a wave and as a slow curve.
  scopes() {
    const N = this.outs.length, fast = new Float32Array(N * POINTS), slow = new Float32Array(N * SLOW), full = new Float32Array(FAST), step = {};
    const every = Math.floor(this.sr * 2 / SLOW), at = this.n === 0 ? 0 : Math.floor((this.n - 1) / every) + 1;
    this.outs.forEach(({ key, ring }, j) => {
      for (let p = 0; p < POINTS; p++) fast[j * POINTS + p] = ring.fast[(this.n + p * 4) & FAST - 1];
      for (let p = 0; p < SLOW; p++) slow[j * SLOW + p] = ring.slow[(at + p) % SLOW];
      if (key === this.focus) for (let p = 0; p < FAST; p++) full[p] = ring.fast[(this.n + p) & FAST - 1];
    });
    for (const m of this.mods) if (m.type === 'seq') step[m.id] = m.tick.step;
    return { keys: this.outs.map(o => o.key), focus: this.focus, fast, slow, full, step };
  }
}

root.Suzu = { Engine, TYPES, FAST, SLOW, POINTS, C4, clamp };

// Inside an AudioWorklet, this file also registers the processor.
if (typeof registerProcessor === 'function') registerProcessor('suzumushi', class extends AudioWorkletProcessor {
  constructor() {
    super(); this.e = new Engine(sampleRate); this.count = 0;
    this.port.onmessage = ({ data }) => { if (data.patch) this.e.setPatch(data.patch); if (data.key) this.e.key(...data.key); if (data.focus !== undefined) this.e.focus = data.focus; };
  }
  process(_, [chans]) {
    this.e.render(chans[0]); for (let c = 1; c < chans.length; c++) chans[c].set(chans[0]);
    if ((this.count += chans[0].length) >= sampleRate / 30) { this.count = 0; this.port.postMessage(this.e.scopes()); }
    return true;
  }
});
})(globalThis);
