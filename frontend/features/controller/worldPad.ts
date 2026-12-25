import {
    activePad,
    lookStick,
    readPadState,
    type PadReading,
} from "../../../games/runtime/src/pad";
import { worldButton } from "./controllerStore";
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
const RUN = ["right-trigger", "left-stick-press"];
const STILL: WorldPadInput = Object.freeze({
    strafe: 0,
    forward: 0,
    turn: 0,
    pitch: 0,
    run: false,
    jump: false,
});

/**
 * Walking sideways brings the camera gently round behind the visitor, as
 * third-person games do, until they steer it themselves.
 */
export const PAD_FOLLOW_RATE = 0.6;
const FOLLOW_AFTER_LOOK = 1.2;
const follow = ({ x, y }: { x: number; y: number }) => {
    const length = Math.hypot(x, y);
    // Not when walking towards the camera: it would swing for ever.
    return length ? x * (1 - Math.max(0, -y / length)) : 0;
};

export function worldInput(
    pad: PadReading,
    seconds: number,
    jumps = true,
    /** Seconds since the visitor last turned the camera. */
    sinceLook = 0
): WorldPadInput {
    const dt = Math.max(
        0,
        Math.min(Number.isFinite(seconds) ? seconds : 0, 0.1)
    );
    const look = lookStick(pad.right);
    const trailing =
        sinceLook > FOLLOW_AFTER_LOOK
            ? Math.min(1, sinceLook - FOLLOW_AFTER_LOOK) * PAD_FOLLOW_RATE
            : 0;
    return {
        strafe: pad.left.x,
        forward: -pad.left.y || 0,
        turn: -(look.x * PAD_TURN_RATE + follow(pad.left) * trailing) * dt || 0,
        pitch: look.y * PAD_PITCH_RATE * dt || 0,
        run: RUN.some((name) => pad.buttons[worldButton(name)].value > 0.3),
        jump: jumps && pad.buttons[worldButton("button-a")].down,
    };
}

/** Walking by controller in a world this page draws. Read once a frame. */
export function createWorldPad() {
    let previous: PadReading | undefined;
    let sinceLook = 0;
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
            sinceLook =
                reading.right.x || reading.right.y ? 0 : sinceLook + seconds;
            return worldInput(
                reading,
                seconds,
                !first && padJumps(),
                sinceLook
            );
        },
    };
}
