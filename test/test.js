// Run with: node test/test.js
require('../engine.js'); require('../patches.js');
const assert = require('assert');
const { Engine, TYPES } = Suzu, { demos, puzzles, record, moment } = SuzuPatches;
const osc = (out, k = {}, extra = []) => ({ mods: [{ id: 'o', type: 'osc', k }, { id: 'out', type: 'out', k: { vol: 0.5 } }, ...extra], wires: [['o', out, 'out', 'in']] });

// All four waves are in tune.
for (const w of ['sine', 'tri', 'saw', 'square']) for (const [tune, hz] of [[-12, 130.81], [0, 261.63], [9, 440], [12, 523.25]]) {
  const got = moment(record(osc(w, { tune }), 1), 0.5).hz;
  assert(Math.abs(got / hz - 1) < 0.01, `${w} at ${hz} Hz came out at ${got}`);
}
// The low pass really removes the highs.
const through = cut => ({ mods: [{ id: 'n', type: 'noise', k: {} }, { id: 'f', type: 'filter', k: { cut, res: 0 } }, { id: 'out', type: 'out', k: {} }], wires: [['n', 'white', 'f', 'in'], ['f', 'low', 'out', 'in']] });
assert(moment(record(through(200), 1), 0.5).bright < moment(record(through(5000), 1), 0.5).bright / 3);

// Wild settings and feedback loops never blow up.
const all = Object.keys(TYPES).map(type => ({ id: type, type, k: Object.fromEntries(TYPES[type].knobs.map(q => [q[0], q[3]])) }));
const loop = { mods: all, wires: [['noise', 'white', 'filter', 'in'], ['filter', 'band', 'filter', 'mod'], ['filter', 'low', 'delay', 'in'], ['delay', 'out', 'mix', 'a'], ['mix', 'out', 'fold', 'in'], ['fold', 'out', 'osc', 'fm'], ['osc', 'saw', 'mix', 'b'], ['delay', 'out', 'osc', 'pitch'], ['mix', 'out', 'out', 'in']] };
for (const v of record(loop, 3)) assert(Number.isFinite(v) && Math.abs(v) <= 1);

// Changing the patch keeps the state of modules that stay.
const e = new Engine(24000), a = osc('sine'); e.setPatch(a); e.render(new Float32Array(1000));
const before = e.byId.o; e.setPatch({ ...a, wires: [] }); assert.equal(e.byId.o, before);

// The examples make sound without clipping. An untouched puzzle is never solved.
for (const d of demos) { const x = record(d.patch, 4, [[0.2, 2, 0]]); let top = 0; for (const v of x) top = Math.max(top, Math.abs(v)); assert(top > 0.05 && top < 0.95, `${d.id}: ${top}`); }
for (const p of puzzles) assert.notEqual(p.check(p.patch), '', p.id);
console.log('All tests passed');
