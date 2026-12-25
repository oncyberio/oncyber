import { readPadState } from "../../../games/runtime/src/pad";
import { stickKeys } from "../../components/_3DExhibit-v2/three/camera/controls/spacePad";
import { worldInput } from "./worldPad";

jest.mock("@3constants", () => ({ IS_FIRST_PERSON: false }), {
    virtual: true,
});
jest.mock("@3factory/player", () => ({ __esModule: true, default: {} }), {
    virtual: true,
});

const pad = (axes: number[], pressed: number[] = []) =>
    readPadState({
        id: "",
        connected: true,
        axes,
        buttons: Array.from({ length: 17 }, (_, i) => ({
            pressed: pressed.includes(i),
            value: pressed.includes(i) ? 1 : 0,
        })),
    } as any);

test("the left stick walks, ahead negative, and the right one turns", () => {
    const ahead = worldInput(pad([0, -1, 0, 0]), 0.016);
    expect(ahead.forward).toBe(-1);
    expect(ahead.turn).toBe(0);
    const right = worldInput(pad([0, 0, 1, 0]), 0.016);
    expect(right.turn).toBeLessThan(0);
    // A stalled frame never whips the view round.
    expect(worldInput(pad([0, 0, 1, 0]), 5).turn).toBeCloseTo(-0.26);
});

test("A jumps only when nothing on the page waits for it; the trigger runs", () => {
    expect(worldInput(pad([0, 0, 0, 0], [0]), 0.016).jump).toBe(true);
    expect(worldInput(pad([0, 0, 0, 0], [0]), 0.016, false).jump).toBe(false);
    expect(worldInput(pad([0, 0, 0, 0], [7]), 0.016).run).toBe(true);
});

test("a gallery reads the stick as eight walking directions", () => {
    const held = (x: number, y: number) =>
        Object.entries(stickKeys(x, y))
            .filter(([, on]) => on)
            .map(([key]) => key);
    expect(held(0, 0)).toEqual([]);
    expect(held(0, -1)).toEqual(["KeyW"]);
    expect(held(0.2, -1)).toEqual(["KeyW"]);
    expect(held(0.7, 0.7)).toEqual(["KeyS", "KeyD"]);
});
