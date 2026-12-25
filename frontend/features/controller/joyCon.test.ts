import {
    createMotion,
    joyConHand,
    motionSample,
    subcommandReport,
    type Hand,
} from "./joyCon";

/** A report as a Joy-Con sends it: g and degrees a second on its own axes. */
function report(accel: number[], gyro: number[]) {
    const data = new DataView(new ArrayBuffer(48));
    for (let frame = 0; frame < 3; frame++)
        [...accel.map((g) => g * 4096), ...gyro.map((d) => d * 14.247)].forEach(
            (value, i) =>
                data.setInt16(12 + frame * 12 + i * 2, Math.round(value), true)
        );
    return data;
}
const run = (hand: Hand, accel: number[], gyro: number[], times = 1) => {
    const motion = createMotion();
    let last;
    for (let i = 0; i < times; i++)
        last = motion.add(motionSample(report(accel, gyro), hand)!, 0.015);
    return last!;
};

test("only Joy-Cons are taken for Joy-Cons", () => {
    expect(joyConHand({ vendorId: 0x057e, productId: 0x2006 })).toBe("left");
    expect(joyConHand({ vendorId: 0x057e, productId: 0x2007 })).toBe("right");
    expect(joyConHand({ vendorId: 0x057e, productId: 0x2009 })).toBeNull();
    expect(joyConHand({ vendorId: 0x054c, productId: 0x2006 })).toBeNull();
});

test("a command goes out with both motors at rest", () => {
    expect([...subcommandReport(17, [0x40, 1])]).toEqual([
        1, 0, 1, 0x40, 0x40, 0, 1, 0x40, 0x40, 0x40, 1,
    ]);
});

test("a short report is not motion", () => {
    expect(motionSample(new DataView(new ArrayBuffer(11)), "left")).toBeNull();
});

test("turning right and pointing up are positive in either hand", () => {
    // Flat in the hand, buttons up. Left turns are positive about "up", and
    // tipping the front down is positive about "left".
    const left = run("left", [0, 0, 1], [0, -90, -180]);
    expect(left.turn.x).toBeCloseTo(Math.PI, 1);
    expect(left.turn.y).toBeCloseTo(Math.PI / 2, 1);
    // The right one's sensor has those two axes the other way round.
    const right = run("right", [0, 0, -1], [0, 90, 180]);
    expect(right.turn.x).toBeCloseTo(left.turn.x, 3);
    expect(right.turn.y).toBeCloseTo(left.turn.y, 3);
});

test("rolled on its side, a turn to the right is still to the right", () => {
    // Rolled right: the left side is up, so world up is its own y.
    const hand = run("left", [0, 1, 0], [0, -90, 0]);
    expect(hand.turn.x).toBeCloseTo(Math.PI / 2, 1);
    expect(hand.turn.y).toBeCloseTo(0, 1);
    expect(hand.tilt.x).toBeCloseTo(Math.PI / 2, 1);
});

test("held still it reads still, whatever the sensor's own error", () => {
    const hand = run("left", [0, 0, 1], [1.5, -2, 1], 400);
    expect(Math.hypot(hand.turn.x, hand.turn.y)).toBeLessThan(0.003);
    expect(hand.swing).toBe(0);
});

test("a swing is felt, and pointing at the ceiling stays a number", () => {
    expect(run("right", [2, 0, -1], [0, 0, 0]).swing).toBeGreaterThan(1);
    const up = run("left", [1, 0, 0], [30, 30, 30], 50);
    for (const value of [up.turn.x, up.turn.y, up.tilt.x, up.tilt.y])
        expect(Number.isFinite(value)).toBe(true);
    expect(up.tilt.y).toBeGreaterThan(0.8);
});
