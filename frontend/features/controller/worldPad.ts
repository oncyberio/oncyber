import {
    activePad,
    readPadState,
    type PadReading,
} from "../../../games/runtime/src/pad";
import { padJumps, padWalks } from "./pagePad";

/** Full tilt turns this fast, in radians a second; looking up is slower. */
export const PAD_TURN_RATE = 2.6;
export const PAD_PITCH_RATE = 1.5;

export interface WorldPadInput {
    /** Right positive, -1..1. */
    strafe: number;
    /** Back positive, as the keyboard reads, -1..1. */
    forward: number;
    /** Radians to add to the camera's yaw and pitch this frame. */
    turn: number;
    pitch: number;
    run: boolean;
    /** Went down this frame. */
    jump: boolean;
}
const STILL: WorldPadInput = Object.freeze({
    strafe: 0,
    forward: 0,
    turn: 0,
    pitch: 0,
    run: false,
    jump: false,
});

/** Slow near the middle for aiming, quick at the edge. */
const look = (value: number) => Math.sign(value) * value * value;

export function worldInput(
    pad: PadReading,
    seconds: number,
    jumps = true
): WorldPadInput {
    const dt = Math.max(
        0,
        Math.min(Number.isFinite(seconds) ? seconds : 0, 0.1)
    );
    return {
        strafe: pad.left.x,
        forward: -pad.left.y || 0,
        turn: -look(pad.right.x) * PAD_TURN_RATE * dt || 0,
        pitch: look(pad.right.y) * PAD_PITCH_RATE * dt || 0,
        run: pad.rightTrigger > 0.3 || pad.buttons["left-stick-press"].pressed,
        jump: jumps && pad.buttons["button-a"].down,
    };
}

/** Walking by controller in a world this page draws. Read once a frame. */
export function createWorldPad() {
    let previous: PadReading | undefined;
    return {
        read(seconds: number): WorldPadInput {
            const pad = activePad();
            if (!pad) {
                previous = undefined;
                return STILL;
            }
            const reading = readPadState(pad, previous);
            // The first look at a pad is never a press.
            const first = !previous;
            previous = reading;
            if (!padWalks()) return STILL;
            return worldInput(reading, seconds, !first && padJumps());
        },
    };
}
