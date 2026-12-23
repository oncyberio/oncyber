import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
    CONTROL_TEMPLATES,
    guessKind,
    suggestControls,
} from "../src/controlTemplates.ts";
import { describeDevices, PAD_BUTTONS, parseGamepad } from "../src/devices.ts";
import {
    buttonLabel,
    padFamily,
    readPadState,
    shapeStick,
} from "../src/pad.ts";
import { readPadEffects } from "../src/padEffects.ts";
import { nextBox, padDirection, REPEAT_DELAY_MS } from "../src/padMenu.ts";
import {
    actuatorCall,
    HAPTICS,
    normalizeEffect,
    rumble,
    rumblePattern,
    setHapticsEnabled,
    pauseRumble,
} from "../src/rumble.ts";

const pad = (pressed = [], axes = [0, 0, 0, 0], more = {}) => ({
    id: "Wireless Controller (Vendor: 054c)",
    connected: true,
    axes,
    buttons: Array.from({ length: 17 }, (_, i) => ({
        pressed: pressed.includes(PAD_BUTTONS[i]),
        value: pressed.includes(PAD_BUTTONS[i]) ? 1 : 0,
    })),
    ...more,
});

test("sticks have a dead zone, reach full tilt and read up as positive", () => {
    assert.deepEqual(shapeStick(0.1, 0.05), { x: 0, y: 0 });
    const up = shapeStick(0, -1);
    assert.equal(up.y, 1);
    const diagonal = shapeStick(1, 1);
    assert.ok(Math.hypot(diagonal.x, diagonal.y) <= 1.001);
});

test("a button goes down once and up once, also when the pad is unplugged", () => {
    const first = readPadState(pad(["button-a"]));
    assert.equal(first.buttons["button-a"].down, true);
    const held = readPadState(pad(["button-a"]), first);
    assert.equal(held.buttons["button-a"].down, false);
    const gone = readPadState(null, held);
    assert.equal(gone.connected, false);
    assert.equal(gone.buttons["button-a"].up, true);
});

test("buttons are named for the pad in hand", () => {
    assert.equal(padFamily(pad().id), "playstation");
    assert.equal(padFamily("Xbox 360 Controller (XInput)"), "xbox");
    assert.equal(padFamily("odd stick"), "generic");
    assert.equal(padFamily(), "generic");
    assert.equal(buttonLabel("button-a", "playstation"), "Cross");
    assert.equal(buttonLabel("button-a", "xbox"), "A");
});

test("an effect is made safe, and uses trigger motors only where they exist", () => {
    assert.deepEqual(normalizeEffect({ weak: 4, strong: NaN, ms: 99999 }), {
        weak: 1,
        strong: 0,
        ms: 5000,
        leftTrigger: 0,
        rightTrigger: 0,
    });
    const effect = normalizeEffect("charge");
    const playEffect = () => {};
    assert.equal(
        actuatorCall(
            {
                vibrationActuator: {
                    playEffect,
                    effects: ["dual-rumble", "trigger-rumble"],
                },
            },
            effect
        ).type,
        "trigger-rumble"
    );
    // Safari lists no effects.
    assert.equal(
        actuatorCall({ vibrationActuator: { playEffect } }, effect).type,
        "dual-rumble"
    );
    assert.equal(actuatorCall({}, effect), null);
    for (const name of Object.keys(HAPTICS))
        assert.ok(normalizeEffect(name).ms <= 500, name);
});

test("rumble never throws, and stays off when switched off or paused", async () => {
    const played = [];
    const own = pad([], undefined, {
        vibrationActuator: {
            playEffect: (type) => {
                played.push(type);
                return Promise.reject(new Error("busy"));
            },
        },
    });
    await rumble("hit", { pad: own });
    assert.equal(played.length, 1);
    setHapticsEnabled(false, false);
    await rumble("hit", { pad: own });
    setHapticsEnabled(true, false);
    pauseRumble(true);
    await rumble("hit", { pad: own });
    pauseRumble(false);
    assert.equal(played.length, 1);
    await rumble("hit"); // no pad at all
    const pattern = rumblePattern([{ at: 0, weak: 1 }], { loop: 100 });
    pattern.stop();
    pattern.stop();
});

test("trigger feel from a message is made safe", () => {
    assert.deepEqual(
        readPadEffects({ left: { kind: "boom" }, light: "red" }),
        {}
    );
    assert.deepEqual(
        readPadEffects({
            right: { kind: "click", from: 0.9, to: 0.1, strength: 9 },
            light: "#ff8800",
        }),
        {
            right: { kind: "click", from: 0.9, to: 0.9, strength: 1 },
            light: "#ff8800",
        }
    );
    assert.deepEqual(readPadEffects(null), {});
});

test("focus goes to the nearest control that way", () => {
    const box = (left, top) => ({ left, top, width: 10, height: 10 });
    const from = box(0, 0);
    const boxes = [from, box(20, 0), box(12, 30), box(0, 50)];
    assert.equal(nextBox(from, boxes, "right"), 1);
    assert.equal(nextBox(from, boxes, "down"), 3);
    assert.equal(nextBox(from, boxes, "left"), -1);
});

test("a held direction repeats after a wait", () => {
    const state = {};
    const down = readPadState(pad(["dpad-down"]));
    assert.equal(padDirection(down, 0, state), "down");
    assert.equal(padDirection(down, 100, state), null);
    assert.equal(padDirection(down, REPEAT_DELAY_MS + 1, state), "down");
    assert.equal(padDirection(readPadState(pad()), 900, state), null);
    const stick = readPadState(pad([], [1, 0, 0, 0]));
    assert.equal(padDirection(stick, 0, {}), "right");
    assert.equal(padDirection(stick, 0, {}, false), null);
});

test("every button on the sheet is a real one, and Start is never on it", () => {
    for (const [kind, { roles }] of Object.entries(CONTROL_TEMPLATES))
        for (const { pad: names, haptic, does } of roles) {
            for (const name of names) {
                assert.ok(parseGamepad(name), `${kind}: ${name}`);
                assert.notEqual(name, "button-start");
            }
            assert.ok(!haptic || HAPTICS[haptic], `${kind}: ${does}`);
        }
});

test("docs/games/controls-sheet.md says what the data says", () => {
    const page = readFileSync(
        new URL("../../../docs/games/controls-sheet.md", import.meta.url),
        "utf8"
    );
    for (const [kind, { label, roles }] of Object.entries(CONTROL_TEMPLATES)) {
        const from = page.indexOf(`## ${label}\n`);
        assert.ok(from >= 0, label);
        const section = page.slice(from, page.indexOf("\n## ", from + 4));
        assert.ok(section.includes(`\`--kind ${kind}\``), kind);
        for (const { does } of roles)
            assert.ok(section.includes(does), `${kind}: ${does}`);
    }
});

test("a layout follows the kind of game and leaves bound buttons alone", () => {
    assert.equal(guessKind({ name: "Street Soccer" }), "football");
    assert.equal(guessKind({ name: "Zzz" }), null);
    const input = {
        forward: { keyboard: ["KeyW"] },
        brake: { keyboard: ["KeyS"] },
        horn: { keyboard: ["KeyH"] },
        flip: { keyboard: ["KeyF"], gamepad: "button-y" },
        wibble: { keyboard: ["KeyB"] },
    };
    const byName = Object.fromEntries(
        suggestControls(input, "racing").map((one) => [one.action, one])
    );
    assert.deepEqual(byName.forward.gamepad, ["right-trigger"]);
    assert.deepEqual(byName.brake.gamepad, ["left-trigger"]);
    assert.equal(byName.flip, undefined);
    assert.equal(byName.horn.sure, false, "its usual button is taken");
    assert.equal(byName.wibble.sure, false);
    const used = Object.values(byName).flatMap((one) => one.gamepad);
    assert.equal(new Set(used).size, used.length);
    assert.ok(!used.includes("button-start") && !used.includes("button-y"));
});

test("missing and partial controller support are advice", () => {
    const codes = (manifest) =>
        describeDevices(manifest)
            .findings.map((one) => one.code)
            .filter((code) => code.startsWith("CONTROLLER_"));
    const jump = { keyboard: ["Space"] };
    assert.deepEqual(
        codes({ devices: ["desktop"], runtime: { input: { jump } } }),
        ["CONTROLLER_MISSING"]
    );
    assert.deepEqual(
        codes({
            devices: ["desktop", "gamepad"],
            runtime: {
                input: {
                    jump,
                    turnLeft: { keyboard: ["ArrowLeft"] },
                    menu: { gamepad: "button-start" },
                },
            },
        }),
        ["CONTROLLER_PARTIAL", "CONTROLLER_START"]
    );
});
