# <img src="favicon.svg" width="32" alt=""> Suzumushi

**[Play it in your browser](https://andlor81.github.io/suzumushi/)**

A modular synthesizer. Wire modules with virtual cables, turn the knobs, and see the live waveform at every output. The name (鈴虫) is Japanese for the bell cricket.

It comes with five example patches and eight sound puzzles. The puzzle check plays your patch silently and tells you what it heard.

## Run it locally

There is no build step and nothing to install.

```
python3 -m http.server
```

Then open http://localhost:8000. Opening the file directly also works in most browsers, but the sound then runs on a slower fallback.

## Files

| File | What it does |
|---|---|
| `engine.js` | The sound engine. No DOM, so it runs in the page, in an AudioWorklet and in Node |
| `patches.js` | Examples, puzzles and the listening checks |
| `index.html` | The interface |
| `test/test.js` | Tests. Run them with `node test/test.js` |

## Modules

| Module | In | Out | What it does |
|---|---|---|---|
| Keyboard | none | pitch, gate | Which key is down, and whether one is. |
| Sequencer | clock | pitch, gate | Plays eight notes in a loop. A cable in "clock" replaces its own tempo. |
| Oscillator | pitch, bend | sine, triangle, saw, square | A tone in four shapes. "bend" moves the pitch. |
| Noise | catch | noise, caught | Pure chance. "catch" grabs one value and keeps it until the next pulse. |
| Slow wave | none | sine, pulse | Too slow to hear, made to move other things. "pulse" works as a gate or clock. |
| Envelope | gate | shape | Turns a gate into a shape: up, down, hold, fade. |
| Filter | in, sweep | low, band, high | Keeps the lows, a band, or the highs. "sweep" moves the cutoff. |
| Amplifier | in, control | out | Makes "in" as loud as "control" says. No cable there means fully open. |
| Mixer | in 1, in 2, in 3 | out | Adds up to three signals. |
| Folder | in, more | out | Folds the peaks of a wave back down. Best with a sine. |
| Echo | in | out | Plays the sound again, a little darker each time. |
| Speaker | in | sound | What arrives here is what you hear. |

## How the engine works

Every cable carries one number per sample, so any output fits any input:

- **Sound** swings between -1 and 1.
- **Pitch** is in octaves. 0 is middle C, 1 is one octave higher.
- **Gate** is 0 or 1. Anything above 0.5 counts as on.

A module is a function `tick(i, o, k, c)` that is called once per sample with its inputs, outputs, knobs, and which inputs have a cable. Modules run in order from source to speaker. If you wire a loop, one of its cables carries the previous sample.

To add a module, add an entry to `TYPES` in `engine.js`. The interface builds itself from it.

## More from the same workshop

- [Tanuki-8](https://andlor81.github.io/tanuki-8/): a tiny 8-bit computer with an assembler and a debugger that runs backwards
- [Arinko](https://andlor81.github.io/arinko/): an ant colony where three simple rules turn into roads
- [Nandemo](https://andlor81.github.io/nandemo/): logic puzzles with Nando, a gate with a red nose

## Credits

Written by Claude (Anthropic).
