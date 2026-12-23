import { IS_FIRST_PERSON } from "@3constants";
import Players from "@3factory/player";
import { noteWalking } from "@features/controller/pagePad";
import { createWorldPad } from "@features/controller/worldPad";
import { rumble } from "../../../../../../games/runtime/src/rumble";

const KEYS = ["KeyW", "KeyS", "KeyA", "KeyD", "ShiftLeft", "Space"] as const;
type Held = Partial<Record<(typeof KEYS)[number], boolean>>;

/** The walking keys a stick stands for: eight ways, as the phone's does. */
export function stickKeys(strafe: number, forward: number): Held {
    if (Math.hypot(strafe, forward) < 0.2) return {};
    // Past 22.5 degrees off an axis, both keys.
    const edge = Math.sin(Math.PI / 8) * Math.hypot(strafe, forward);
    return {
        KeyW: forward < -edge,
        KeyS: forward > edge,
        KeyA: strafe < -edge,
        KeyD: strafe > edge,
    };
}

/**
 * A controller in a gallery: the left stick holds the walking keys, the
 * right one looks round. It lets go only of keys it pressed itself, so the
 * keyboard keeps working beside it.
 */
export function createSpacePad() {
    const pad = createWorldPad();
    let mine: Held = {};
    let airborne = false;
    return {
        update(controls: any, seconds: number) {
            noteWalking();
            const input = pad.read(seconds);
            const keys = controls.playerState?.keyStates;
            if (!keys) return;
            const next: Held = {
                ...stickKeys(input.strafe, input.forward),
                ShiftLeft: input.run,
                Space: input.jump,
            };
            for (const key of KEYS) {
                if (next[key]) keys[key] = true;
                else if (mine[key]) keys[key] = false;
            }
            mine = next;
            const player = Players.main as any;
            if (
                player?.isSitting &&
                KEYS.some((key) => next[key] && key !== "ShiftLeft")
            )
                player.getUp();
            if (input.jump) void rumble("jump");
            const grounded = !!controls.playerState.playerOnFloor;
            // Only a jump lands: steps and ramps leave the floor for a moment.
            if (controls.playerState.isJumping) airborne = true;
            else if (airborne && grounded) {
                airborne = false;
                void rumble("land");
            }
            if ((!input.turn && !input.pitch) || player?.deactivated) return;
            const camera = controls.camera;
            if (!IS_FIRST_PERSON && camera.move) {
                // PlayerCamera.move takes pixels; its angles are degrees.
                const degrees = 180 / Math.PI;
                camera.move(
                    (-input.turn * degrees * 2) / camera.sensitivity.x,
                    (-input.pitch * degrees * 2) / camera.sensitivity.y
                );
                return;
            }
            controls.targetQuat ||= camera.quaternion.clone();
            controls.euler.setFromQuaternion(controls.targetQuat, "YXZ");
            controls.euler.y += input.turn;
            controls.euler.x = Math.max(
                -1.4,
                Math.min(1.4, controls.euler.x + input.pitch)
            );
            controls.targetQuat.setFromEuler(controls.euler);
            camera.quaternion.copy(controls.targetQuat);
            camera.updateMatrixWorld(true);
        },
    };
}
