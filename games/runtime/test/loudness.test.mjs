// How loud a game is, against the standard's own numbers (ITU-R BS.1770),
// and what is done about it. What a browser makes of it is measured in
// loudness-browser.test.mjs.
import assert from "node:assert/strict";
import test from "node:test";
import {
    BLOCK_SECONDS,
    MAX_BOOST_DB,
    MAX_CUT_DB,
    TARGET_LUFS,
    WEIGHTING,
    ceilingCurve,
    createLoudness,
    lufs,
    trimFor,
} from "../src/loudness.ts";

const RATE = 48000;
/** A biquad as the Web Audio specification computes it: [b, a]. */
function webAudio({ type, frequency, gain, Q }) {
    const w = (2 * Math.PI * frequency) / RATE;
    const cos = Math.cos(w);
    if (type === "highpass") {
        const alpha = Math.sin(w) / (2 * 10 ** (Q / 20));
        return [
            [(1 + cos) / 2, -(1 + cos), (1 + cos) / 2],
            [1 + alpha, -2 * cos, 1 - alpha],
        ];
    }
    const A = 10 ** (gain / 40);
    const side = 2 * Math.sqrt(A) * (Math.sin(w) / 2) * Math.SQRT2;
    return [
        [
            A * (A + 1 + (A - 1) * cos + side),
            -2 * A * (A - 1 + (A + 1) * cos),
            A * (A + 1 + (A - 1) * cos - side),
        ],
        [
            A + 1 - (A - 1) * cos + side,
            2 * (A - 1 - (A + 1) * cos),
            A + 1 - (A - 1) * cos - side,
        ],
    ];
}
/** The standard's two filters, as its tables give them at 48 kHz. */
const STANDARD = [
    [
        [1.53512485958697, -2.69169618940638, 1.19839281085285],
        [1, -1.69065929318241, 0.73248077421585],
    ],
    [
        [1, -2, 1],
        [1, -1.99004745483398, 0.99007225036621],
    ],
];
/** What filters do to a tone, in decibels. */
function response(filters, hz) {
    const w = (2 * Math.PI * hz) / RATE;
    const size = (c) =>
        Math.hypot(
            c[0] + c[1] * Math.cos(w) + c[2] * Math.cos(2 * w),
            c[1] * Math.sin(w) + c[2] * Math.sin(2 * w)
        );
    return filters.reduce(
        (sum, [b, a]) => sum + 20 * Math.log10(size(b) / size(a)),
        0
    );
}

test("the weighting is the standard's, at every pitch", () => {
    const ours = WEIGHTING.map(webAudio);
    for (const hz of [25, 40, 80, 200, 500, 997, 1500, 2000, 4000, 9000, 16000])
        assert.ok(
            Math.abs(response(ours, hz) - response(STANDARD, hz)) < 0.15,
            `${hz} Hz: ${response(ours, hz)} for ${response(STANDARD, hz)}`
        );
});

test("a full-scale tone in one ear is -3 LUFS, as the standard says", () => {
    const power = 0.5 * 10 ** (response(WEIGHTING.map(webAudio), 997) / 10);
    assert.ok(Math.abs(lufs(power) - -3.01) < 0.1, `${lufs(power)}`);
});

const powerAt = (loudness) => 10 ** ((loudness + 0.691) / 10);

test("silence and long quiet parts do not make a game quiet", () => {
    const meter = createLoudness();
    assert.equal(meter.integrated(), null);
    for (let i = 0; i < 100; i++) meter.look(powerAt(-20));
    for (let i = 0; i < 1000; i++) meter.look(0);
    for (let i = 0; i < 1000; i++) meter.look(powerAt(-80));
    assert.equal(meter.looks, 100);
    // A menu 25 under the game, five times as long.
    for (let i = 0; i < 500; i++) meter.look(powerAt(-45));
    assert.ok(Math.abs(meter.integrated() - -20) < 0.1);
    // Loud and soft parts count by their power.
    for (let i = 0; i < 100; i++) meter.look(powerAt(-26));
    assert.ok(Math.abs(meter.integrated() - -22) < 0.2);
});

test("a loud game comes down, a quiet one up, and no further than is good", () => {
    assert.equal(trimFor(-14, 100, TARGET_LUFS), -10);
    assert.equal(trimFor(-30, 100, TARGET_LUFS), 6);
    assert.equal(trimFor(-60, 100, TARGET_LUFS), MAX_BOOST_DB);
    assert.equal(trimFor(3, 100, TARGET_LUFS), -MAX_CUT_DB);
    // Down after half a second, up only once it is sure.
    assert.equal(trimFor(-14, 5, TARGET_LUFS), -10);
    assert.equal(trimFor(-30, 5, TARGET_LUFS), 0);
    assert.equal(trimFor(null, 0, TARGET_LUFS), 0);
    assert.ok(BLOCK_SECONDS === 0.4);
});

test("the ceiling leaves sound alone, and nothing passes it", () => {
    const curve = ceilingCurve(2001);
    curve.forEach((y, i) => {
        const x = i / 1000 - 1;
        if (Math.abs(x) <= 0.75) assert.ok(Math.abs(y - x) < 1e-6);
        // 1 dB under full scale is 0.891.
        assert.ok(Math.abs(y) <= 0.85);
        assert.ok(i === 0 || y >= curve[i - 1]);
    });
});
