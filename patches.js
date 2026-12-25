// Example patches and puzzles for Suzumushi.
(function (root) {
const { Engine, TYPES, C4 } = root.Suzu;
const mod = (id, type, k = {}) => ({ id, type, k });
const wires = text => text.trim().split('\n').map(l => { const [a, b] = l.split('>').map(s => s.trim().split('.')); return [...a, ...b]; });
const steps = (notes, on) => Object.fromEntries(notes.flatMap((v, i) => [['s' + i, v], ['n' + i, on[i]]]));

const demos = [
{ id: 'night', name: 'Night train', text: 'A sequencer line with a filter that opens on every note. Turn the cutoff while it plays.', patch: {
  mods: [mod('seq', 'seq', { bpm: 122, ...steps([-12, 0, -12, 3, -12, 7, 5, -2], [1, 1, 0, 1, 1, 1, 1, 1]) }), mod('osc', 'osc', { tune: -12 }), mod('env', 'env', { a: 0.002, d: 0.22, s: 0.12, r: 0.12 }), mod('filter', 'filter', { cut: 230, res: 0.78, amt: 3.6 }), mod('amp', 'amp'), mod('echo', 'delay', { time: 0.369, fb: 0.45, mix: 0.3 }), mod('out', 'out', { vol: 0.5 })],
  wires: wires(`seq.pitch > osc.pitch
    seq.gate > env.gate
    osc.saw > filter.in
    env.env > filter.mod
    filter.low > amp.in
    env.env > amp.mod
    amp.out > echo.in
    echo.out > out.in`) } },
{ id: 'voice', name: 'First synthesizer', text: 'The classic voice: oscillator, filter, envelope, amplifier. Play it on the keyboard below.', patch: {
  mods: [mod('keys', 'keys'), mod('osc', 'osc'), mod('env', 'env', { a: 0.01, d: 0.5, s: 0.45, r: 0.4 }), mod('filter', 'filter', { cut: 600, res: 0.35, amt: 2.5 }), mod('amp', 'amp'), mod('out', 'out', { vol: 0.5 })],
  wires: wires(`keys.pitch > osc.pitch
    keys.gate > env.gate
    osc.saw > filter.in
    env.env > filter.mod
    filter.low > amp.in
    env.env > amp.mod
    amp.out > out.in`) } },
{ id: 'cricket', name: 'Bell cricket', text: 'The suzumushi itself: a high sine, trembling fast, breathing slowly.', patch: {
  mods: [mod('breath', 'lfo', { rate: 0.55 }), mod('env', 'env', { a: 0.35, d: 0.6, s: 0.5, r: 0.45 }), mod('wings', 'lfo', { rate: 24 }), mod('flutter', 'env', { a: 0.006, d: 0.02, s: 0.6, r: 0.03 }), mod('bell', 'osc', { tune: 36, bend: 0.03 }), mod('amp1', 'amp'), mod('amp2', 'amp', { level: 0.8 }), mod('echo', 'delay', { time: 0.09, fb: 0.3, mix: 0.3 }), mod('out', 'out', { vol: 0.55 })],
  wires: wires(`breath.pulse > env.gate
    wings.pulse > flutter.gate
    wings.sine > bell.fm
    bell.sine > amp1.in
    flutter.env > amp1.mod
    amp1.out > amp2.in
    env.env > amp2.mod
    amp2.out > echo.in
    echo.out > out.in`) } },
{ id: 'drone', name: 'Slow machine', text: 'Two oscillators, slightly apart, through a folder that never quite repeats.', patch: {
  mods: [mod('one', 'osc', { tune: -24 }), mod('two', 'osc', { tune: -17, fine: 6 }), mod('slow', 'lfo', { rate: 0.09 }), mod('slower', 'lfo', { rate: 0.06 }), mod('mix', 'mix', { a: 0.6, b: 0.35, c: 0 }), mod('fold', 'fold', { amt: 1.6 }), mod('filter', 'filter', { cut: 500, res: 0.5, amt: 1.8 }), mod('echo', 'delay', { time: 0.61, fb: 0.6, mix: 0.4 }), mod('out', 'out', { vol: 0.45 })],
  wires: wires(`one.sine > mix.a
    two.tri > mix.b
    mix.out > fold.in
    slow.sine > fold.mod
    fold.out > filter.in
    slower.sine > filter.mod
    filter.low > echo.in
    echo.out > out.in`) } },
{ id: 'robot', name: 'Talkative robot', text: 'Chance, caught eight times a second, decides the melody.', patch: {
  mods: [mod('clock', 'lfo', { rate: 7 }), mod('noise', 'noise', { range: 1.2 }), mod('osc', 'osc', { tune: 3, width: 0.3 }), mod('filter', 'filter', { cut: 1100, res: 0.85, amt: 2 }), mod('env', 'env', { a: 0.002, d: 0.09, s: 0.1, r: 0.05 }), mod('amp', 'amp'), mod('out', 'out', { vol: 0.42 })],
  wires: wires(`clock.pulse > noise.trig
    noise.hold > osc.pitch
    noise.hold > filter.mod
    osc.square > filter.in
    clock.pulse > env.gate
    filter.band > amp.in
    env.env > amp.mod
    amp.out > out.in`) } },
];

// ------------------------------------------------------------- listening
const SR = 24000, WIN = 2048;
const sum = a => a.reduce((x, y) => x + y, 0);

// Plays a patch without speakers. notes: [[from second, to second, pitch in octaves]]
function record(patch, seconds, notes = []) {
  const e = new Engine(SR), out = new Float32Array(SR * seconds), block = new Float32Array(120);
  e.setPatch(patch);
  for (let n = 0; n < out.length; n += 120) {
    const t = n / SR, on = notes.find(q => t >= q[0] && t < q[1]);
    if (on) e.key(on[2], 1); else e.key(e.held.pitch, 0);
    e.render(block); out.set(block, n);
  }
  return out;
}
function spectrum(x, at) {
  const re = new Float64Array(WIN), im = new Float64Array(WIN);
  for (let n = 0, j = 0; n < WIN; n++) {
    re[j] = (x[at + n] || 0) * (0.5 - 0.5 * Math.cos(2 * Math.PI * n / WIN));
    let b = WIN >> 1; while (j & b) { j ^= b; b >>= 1; } j |= b;
  }
  for (let len = 2; len <= WIN; len <<= 1) for (let s = 0; s < WIN; s += len) for (let k = 0; k < len / 2; k++) {
    const a = -2 * Math.PI * k / len, c = Math.cos(a), d = Math.sin(a), p = s + k, q = p + len / 2;
    const tr = re[q] * c - im[q] * d, ti = re[q] * d + im[q] * c;
    re[q] = re[p] - tr; im[q] = im[p] - ti; re[p] += tr; im[p] += ti;
  }
  return Array.from({ length: WIN / 2 }, (_, i) => Math.hypot(re[i], im[i]));
}
// Loudness, pitch in Hz (0 if there is none) and brightness of a short moment.
function moment(x, t) {
  const at = Math.floor(t * SR), w = x.subarray(at, at + WIN), rms = Math.sqrt(sum(Array.from(w, v => v * v)) / WIN);
  if (rms < 0.002) return { t, rms, hz: 0, clear: 0, bright: 0 };
  const half = WIN / 2, r = [];
  for (let lag = 8; lag <= 480; lag++) {
    let s = 0, a = 0, b = 0;
    for (let n = 0; n < half; n++) { s += w[n] * w[n + lag]; a += w[n] * w[n]; b += w[n + lag] * w[n + lag]; }
    r[lag] = s / Math.sqrt(a * b + 1e-12);
  }
  let fell = 8; while (fell < 480 && r[fell] > 0.4) fell++; // skip the peak around lag 0
  let best = 0; for (let l = fell; l < 480; l++) best = Math.max(best, r[l]);
  let lag = 0; for (let l = fell + 1; l < 480; l++) if (r[l] > best * 0.93 && r[l] >= r[l - 1] && r[l] >= r[l + 1]) { lag = l; break; }
  const d = lag ? (r[lag - 1] - r[lag + 1]) / (2 * (r[lag - 1] - 2 * r[lag] + r[lag + 1]) || 1) : 0;
  const S = spectrum(x, at), bright = sum(S.map((v, i) => v * i)) / (sum(S) || 1) * SR / WIN;
  return { t, rms, hz: lag && best > 0.7 ? SR / (lag + d) : 0, clear: best, bright };
}
const moments = (x, from, to, by = 0.05) => { const o = []; for (let t = from; t + WIN / SR <= to; t += by) o.push(moment(x, t)); return o; };
const has = (patch, ...types) => patch.mods.find(m => types.includes(m.type));
const span = a => Math.max(...a) / Math.max(1e-9, Math.min(...a));
// How often a curve turns around, ignoring wobbles below 15% of its range.
function turns(a) {
  const lo = Math.min(...a), hi = Math.max(...a), q = (hi - lo) * 0.15; let n = 0, dir = 0, ref = a[0];
  for (const v of a) { if (dir >= 0 && v < ref - q) { if (dir) n++; dir = -1; ref = v; } else if (dir <= 0 && v > ref + q) { if (dir) n++; dir = 1; ref = v; } else if (dir > 0 ? v > ref : dir < 0 ? v < ref : false) ref = v; }
  return n;
}
const SILENT = 'The speaker is silent.';

// Each check returns '' for solved, or what I heard instead.
const base = () => ({ mods: [mod('keys', 'keys'), mod('out', 'out', { vol: 0.5 })], wires: [] });
const puzzles = [
{ id: 'p1', name: 'Concert pitch', brief: 'Make a steady tone at 440 Hz, the A that orchestras tune to. No keys needed.',
  hint: 'Without a cable in "pitch", an oscillator plays middle C. A is nine semitones higher.',
  check(patch) {
    const m = moments(record(patch, 1.5), 0.3, 1.4);
    if (m.some(q => q.rms < 0.01)) return SILENT;
    const hz = m.map(q => q.hz), mid = hz[hz.length >> 1];
    if (hz.some(h => !h) || span(hz) > 1.02) return 'I hear something, but not one steady tone.';
    return Math.abs(mid / 440 - 1) < 0.01 ? '' : `I hear a steady tone at ${mid.toFixed(0)} Hz.`;
  } },
{ id: 'p2', name: 'Siren', brief: 'The pitch glides up and down, again and again, without a gap. No keys needed.',
  hint: 'Something slow has to move the pitch. The "bend" knob decides how far.',
  check(patch) {
    const m = moments(record(patch, 5), 0.3, 5, 0.04);
    if (m.some(q => q.rms < 0.01)) return m.every(q => q.rms < 0.01) ? SILENT : 'There are gaps in the sound.';
    const hz = m.map(q => q.hz).filter(Boolean);
    if (hz.length < m.length * 0.6) return 'I can hardly hear a pitch in there. Is the bend too wild?';
    const s = [...hz].sort((a, b) => a - b), range = s[Math.floor(s.length * 0.95)] / s[Math.floor(s.length * 0.05)];
    if (range < 1.25) return `The pitch only moves by ${(12 * Math.log2(range)).toFixed(1)} semitones. Make it at least 4.`;
    const still = hz.filter((h, i) => i && Math.abs(12 * Math.log2(h / hz[i - 1])) < 0.03).length;
    if (still > hz.length * 0.35) return 'The pitch jumps and then rests. A siren glides.';
    return turns(hz.map(Math.log2)) >= 3 ? '' : 'The pitch should turn around at least three times in five seconds.';
  } },
{ id: 'p3', name: 'Pluck', brief: 'Press a key and the note fades to silence by itself, even while the key stays down.',
  hint: 'An envelope goes up and down once. Which level does it hold while the key is down?',
  check(patch) {
    const x = record(patch, 3, [[0.5, 2.8, 0]]), loud = (a, b) => Math.max(...moments(x, a, b, 0.03).map(q => q.rms));
    const before = loud(0.1, 0.5), start = loud(0.5, 0.85), end = loud(2.2, 2.75);
    if (start < 0.01) return 'I pressed middle C and heard nothing.';
    if (before > start * 0.05) return 'There is already sound before I press a key.';
    return end < start * 0.05 ? '' : 'I held the key for two seconds and the note was still there.';
  } },
{ id: 'p4', name: 'Power chord', brief: 'One key plays two notes: the key itself and the fifth above it, seven semitones higher.',
  hint: 'One output can feed many cables. An input takes only one, so you need something to add the two tones.',
  check(patch) {
    for (const p of [0, -0.5]) {
      const x = record(patch, 1.4, [[0.1, 1.4, p]]), S = spectrum(x, Math.floor(0.7 * SR)), top = Math.max(...S), f = C4 * Math.pow(2, p);
      if (top < 0.5) return 'I pressed a key and heard nothing.';
      const at = h => { const b = Math.round(h * WIN / SR); return Math.max(S[b - 1], S[b], S[b + 1]) / top; };
      const [a, b] = [at(f), at(f * Math.pow(2, 7 / 12))];
      if (a < 0.12 || b < 0.12) return a < 0.12 && b < 0.12 ? `I pressed a key at ${f.toFixed(0)} Hz, but neither that note nor its fifth came out.` : `For the key at ${f.toFixed(0)} Hz, the ${a < 0.12 ? 'note itself' : 'fifth'} is missing.`;
      if (Math.max(at(f * 1.25), at(f * 0.8)) > Math.min(a, b) * 0.4) return 'There is a lot more in there than two notes.';
    }
    return '';
  } },
{ id: 'p5', name: 'Wah', brief: 'Hold a key. The note stays the same, but its colour goes from dark to bright and back, over and over.',
  hint: 'A sine has no colour to change. Start with a wave that is rich in overtones.',
  check(patch) {
    const m = moments(record(patch, 4.5, [[0.1, 4.5, 0]]), 0.5, 4.5, 0.05);
    if (m.every(q => q.rms < 0.01)) return 'I held a key and heard nothing.';
    if (m.some(q => q.rms < 0.003)) return 'The sound disappears in between.';
    const hz = m.map(q => q.hz).filter(Boolean);
    if (hz.length < m.length * 0.7 || hz.filter(h => Math.abs(Math.log2(h / hz[0]) - Math.round(Math.log2(h / hz[0]))) < 0.03).length < hz.length * 0.9) return 'The note itself should stay the same.';
    const b = m.map(q => q.bright);
    if (span(b) < 1.6) return 'The colour hardly changes.';
    return turns(b) >= 3 ? '' : 'The colour should go back and forth, at least twice in four seconds.';
  } },
{ id: 'p6', name: 'Wind', brief: 'Wind without a melody: it swells from dull to sharp and back, slowly. No keys needed.',
  hint: 'Wind has no pitch. Which module makes sound without one?',
  check(patch) {
    const m = moments(record(patch, 12), 0.5, 12, 0.1);
    if (m.every(q => q.rms < 0.005)) return SILENT;
    if (m.some(q => q.rms < 0.001)) return 'The wind stops completely in between.';
    if (m.filter(q => q.clear > 0.85).length > m.length * 0.3) return 'I hear a tone in there. Wind has no clear pitch.';
    const b = m.map(q => q.bright).map((_, i, a) => { const w = a.slice(Math.max(0, i - 3), i + 4); return sum(w) / w.length; });
    if (span(b) < 1.4) return 'It sounds the same all the time.';
    const t = turns(b); return t < 1 ? 'It should swell and calm down again within ten seconds or so.' : t > 14 ? 'That is too hectic for wind. Go slower.' : '';
  } },
{ id: 'p7', name: 'Robot', brief: 'A melody of random notes that jumps from one to the next in a steady rhythm. No keys and no Sequencer.',
  hint: 'The Noise module can catch a value and hold it. It only needs to be told when.',
  check(patch) {
    if (has(patch, 'seq')) return 'This one has to work without the Sequencer.';
    const m = moments(record(patch, 6), 0.2, 6, 0.03).filter(q => q.hz && q.rms > 0.004);
    if (m.length < 40) return 'I hear too little sound with a clear pitch.';
    const st = m.map(q => 12 * Math.log2(q.hz / C4)), notes = []; let same = 0;
    for (let i = 1; i < st.length; i++) if (Math.abs(st[i] - st[i - 1]) < 0.25) { same++; if (!notes.some(n => Math.abs(n - st[i]) < 0.4)) notes.push(st[i]); }
    if (notes.length < 5) return `I only heard ${notes.length} different note${notes.length === 1 ? '' : 's'} in six seconds.`;
    return same / st.length > 0.45 ? '' : 'The pitch never rests. Each note should hold until the next one.';
  } },
{ id: 'p8', name: 'Ghost string', brief: 'Press a key and hear a plucked string with a clear pitch. But no Oscillator, no Slow wave and no Sequencer.',
  hint: 'A very short burst of noise, repeated hundreds of times a second, isn\'t noise any more. The keyboard doesn\'t have to change the pitch.',
  check(patch) {
    const bad = has(patch, 'osc', 'lfo', 'seq'); if (bad) return `The ${TYPES[bad.type].name} is not allowed here.`;
    const x = record(patch, 4, [[0.5, 1, 0]]), at = t => moment(x, t), a = at(0.7), quiet = moments(x, 0.1, 0.5, 0.05);
    const top = Math.max(...moments(x, 0.5, 1).map(q => q.rms));
    if (top < 0.005) return 'I pressed a key and heard nothing.';
    if (quiet.some(q => q.rms > top * 0.05)) return 'There is already sound before I press a key.';
    if (!a.hz || a.clear < 0.8) return 'I hear something, but it has no clear pitch yet.';
    return at(3.8).rms < top * 0.2 ? '' : 'It should die away like a string, within about three seconds.';
  } },
];
for (const p of puzzles) p.patch = base();
root.SuzuPatches = { demos, puzzles, record, moments, moment };
})(globalThis);
