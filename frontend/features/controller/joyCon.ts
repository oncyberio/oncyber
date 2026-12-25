import type { HandMotion } from "../../../games/runtime/src/padMotion";

/**
 * What a Joy-Con says over WebHID about how it moves. Pure bytes and
 * numbers, no browser. Its buttons, sticks and rumble are not read here:
 * the browser's own Gamepad API already gives those, with two Joy-Cons as
 * one controller. The driver this follows is tomayac/joy-con-webhid
 * (Apache 2.0); the axes are as Linux's hid-nintendo notes them.
 */
export const JOY_CON_FILTERS = [
    { vendorId: 0x057e, productId: 0x2006 },
    { vendorId: 0x057e, productId: 0x2007 },
];
export type Hand = "left" | "right";
export const joyConHand = (device: {
    vendorId: number;
    productId: number;
}): Hand | null =>
    device.vendorId !== 0x057e
        ? null
        : device.productId === 0x2006
        ? "left"
        : device.productId === 0x2007
        ? "right"
        : null;

/** The report with buttons, sticks and motion in it. */
export const MOTION_REPORT = 0x30;
/** What to send so that the Joy-Con sends it: full reports, sensors on. */
export const MOTION_SUBCOMMANDS = [
    [0x03, MOTION_REPORT],
    [0x40, 0x01],
] as const;
/** Report 1: a packet number, no rumble on either side, then the command. */
export const subcommandReport = (packet: number, command: readonly number[]) =>
    new Uint8Array([
        packet & 15,
        ...[0x00, 0x01, 0x40, 0x40, 0x00, 0x01, 0x40, 0x40],
        ...command,
    ]);

const IMU = 12;
const FRAME = 12;
const G = 1 / 4096;
/** Radians a second for one step of the gyroscope. */
const RATE = (1 / 14.247) * (Math.PI / 180);

type Vector = [x: number, y: number, z: number];
export interface MotionSample {
    /** In g. At rest it points up. */
    accel: Vector;
    /** In radians a second, by the right-hand rule. */
    gyro: Vector;
}

/**
 * The three moments of one report, averaged. Both hands on the same axes:
 * x to the front end, y to the left, z out of the buttons.
 */
export function motionSample(data: DataView, hand: Hand): MotionSample | null {
    if (data.byteLength < IMU + 3 * FRAME) return null;
    const read = (at: number) => {
        let sum = 0;
        for (let frame = 0; frame < 3; frame++)
            sum += data.getInt16(IMU + frame * FRAME + at, true);
        return sum / 3;
    };
    // The right one's sensor sits the other way up.
    const flip = hand === "right" ? -1 : 1;
    return {
        accel: [read(0) * G, read(2) * G * flip, read(4) * G * flip],
        gyro: [read(6) * RATE, read(8) * RATE * flip, read(10) * RATE * flip],
    };
}

const dot = (a: Vector, b: Vector) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vector, b: Vector): Vector => [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
];
const unit = (a: Vector): Vector => {
    const length = Math.hypot(...a);
    return length ? [a[0] / length, a[1] / length, a[2] / length] : a;
};

/** Slower than this and unmoved, the reading is the sensor's own error. */
const STILL_RATE = 0.12;
const STILL_G = 0.05;

/** One Joy-Con's motion over time. */
export function createMotion() {
    let up: Vector | null = null;
    let error: Vector = [0, 0, 0];
    return {
        add({ accel, gyro }: MotionSample, seconds: number): HandMotion {
            const dt = Math.max(0, Math.min(0.05, seconds));
            const pull = Math.hypot(...accel);
            up ??= unit(accel);
            // A gyroscope never reads quite 0. Learn by how much, at rest.
            if (
                Math.abs(pull - 1) < STILL_G &&
                Math.hypot(...gyro) < STILL_RATE
            )
                error = error.map(
                    (one, i) => one + (gyro[i] - one) * Math.min(1, dt * 2)
                ) as Vector;
            const rate = gyro.map((one, i) => one - error[i]) as Vector;
            // Up as the hand turns, drawn back to where gravity says it is
            // whenever the hand is not being swung.
            const turned = cross(up, rate);
            const trust = Math.abs(pull - 1) < 0.3 ? Math.min(1, dt * 3) : 0;
            const gravity = unit(accel);
            up = unit(
                up.map(
                    (one, i) =>
                        one + turned[i] * dt + (gravity[i] - one) * trust
                ) as Vector
            );
            // Pointing straight up or down there is no left: use its own.
            const level = Math.hypot(up[1], up[2]);
            const left: Vector =
                level > 0.2 ? unit([0, up[2], -up[1]]) : [0, 1, 0];
            return {
                turn: { x: -dot(rate, up) || 0, y: -dot(rate, left) || 0 },
                tilt: {
                    x: Math.atan2(up[1], up[2]),
                    y: Math.asin(Math.max(-1, Math.min(1, up[0]))),
                },
                swing: Math.abs(pull - 1) < 0.05 ? 0 : Math.abs(pull - 1),
            };
        },
    };
}
