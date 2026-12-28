// A hiss under a game: noise that never stops, whatever plays over it.
import assert from "node:assert/strict";
import test from "node:test";
import { createHissMeter } from "../src/hiss.ts";

const RATE = 48000;
const SIZE = { short: 2048, long: 16384 };
let seed = 7;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

/**
 * What an analyser says of a sound: `power(hz, look)` for every step of
 * pitch, and noise as noise is, never twice the same.
 */
const spectrum = (size, look, power, noisy) =>
    Float32Array.from({ length: size / 2 }, (_, i) => {
        const p = power((i * RATE) / size, look, size);
        return 10 * Math.log10(p * (noisy ? -Math.log(rnd()) : 1) + 1e-13);
    });
function listen(power, { looks = 40, noisy = true } = {}) {
    const meter = createHissMeter({ rate: RATE, ...SIZE });
    const said = [];
    for (let n = 0; n < looks; n++) {
        const look = (size) => spectrum(size, n, power, noisy);
        meter.look(look(SIZE.short), look(SIZE.long));
        said.push(meter.level());
    }
    return said;
}
/** Noise of so many decibels in all, as an analyser spreads it. */
const noise = (db) => (_hz, _look, size) =>
    (10 ** ((db - 8.2) / 10) * 2) / size;

test("noise that never stops is a hiss, as loud as it is", () => {
    const said = listen(noise(-40));
    assert.equal(said[10], null, "it has not listened for long enough");
    // A third of it lies where a hiss is heard: 5 dB less than all of it.
    assert.ok(Math.abs(said.at(-1) + 45) <= 2, `${said.at(-1)} dB`);
});

test("a hiss under a tune is still heard, and one nobody hears is not", () => {
    // Notes, and the moments between them where the hiss is left alone.
    const tune = (hz, look, size) =>
        (look % 5 < 3 && hz % 220 < 12 ? 1e-5 : 0) + noise(-40)(hz, look, size);
    assert.ok(Math.abs(listen(tune).at(-1) + 45) <= 2);
    assert.equal(listen(noise(-60)).at(-1), null);
});

test("what stops is not a hiss: drums, voices, silence", () => {
    const drums = (hz, look, size) =>
        look % 5 < 2 ? noise(-20)(hz, look, size) : 0;
    assert.equal(listen(drums).at(-1), null);
    assert.equal(listen(() => 0).at(-1), null);
});

test("a chord that is held has gaps between its tones", () => {
    const chord = (hz, _look, size) =>
        hz % 220 < 6 || size === SIZE.short ? 1e-6 : 1e-11;
    assert.equal(listen(chord, { noisy: false }).at(-1), null);
});
