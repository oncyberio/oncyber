import assert from "node:assert/strict";
import test from "node:test";
import { controlFor, keyLabel, padButtonFor } from "../src/uiControls.ts";

const input = {
    restart: { keyboard: ["KeyE", "KeyR"], gamepad: "button-x" },
    walk: { keyboard: ["KeyW"], gamepad: ["left-stick-up", "dpad-up"] },
    strafe: { keyboard: ["KeyD"], gamepad: "left-stick-right" },
    map: { keyboard: ["Tab"] },
    lookX: { gamepad: "right-stick-x" },
};

test("a key is named as it is printed", () => {
    assert.equal(keyLabel("KeyE"), "E");
    assert.equal(keyLabel("Digit3"), "3");
    assert.equal(keyLabel("ShiftLeft"), "Shift");
    assert.equal(keyLabel("ArrowUp"), "↑");
    assert.equal(keyLabel("Space"), "Space");
});

test("an action names the control of the device in hand", () => {
    assert.deepEqual(controlFor(input, "restart", "keyboard"), {
        kind: "key",
        label: "E",
    });
    // A mouse player presses keys too.
    assert.equal(controlFor(input, "restart", "mouse").label, "E");
    assert.deepEqual(controlFor(input, "restart", "gamepad"), {
        kind: "pad",
        button: "button-x",
    });
    assert.equal(controlFor(input, "restart", "touch"), null);
    // No button on a controller: nothing is drawn, never the wrong key.
    assert.equal(controlFor(input, "map", "gamepad"), null);
    assert.equal(controlFor(input, "toString", "keyboard"), null);
});

test("a stick direction is drawn as its stick", () => {
    assert.equal(padButtonFor(input.strafe), "left-stick");
    assert.equal(padButtonFor(input.lookX), "right-stick");
    // Walking bound to both is the stick's: the d-pad is the page's.
    assert.equal(padButtonFor(input.walk), "left-stick");
});
