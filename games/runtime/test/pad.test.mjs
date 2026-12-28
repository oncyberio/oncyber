import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
    CONTROL_TEMPLATES,
    guessKind,
    suggestControls,
} from "../src/controlTemplates.ts";
import {
    describeDevices,
    dpadSpare,
    gamepadMap,
    PAD_BUTTONS,
    parseGamepad,
    scanControls,
} from "../src/devices.ts";
import {
    buttonLabel,
    connectedPads,
    lastDevice,
    lookStick,
    nintendoButtons,
    padFamily,
    readPadState,
    setLookInverted,
    shapeStick,
} from "../src/pad.ts";
import { padGlyph } from "../src/padGlyphs.ts";
import {
    createHold,
    holdGlyph,
    holdOf,
    HOLD_MS,
    setHold,
} from "../src/padHold.ts";
import { readPadEffects } from "../src/padEffects.ts";
import { readPadMotion, watchPadMotion } from "../src/padMotion.ts";
import { padPicture } from "../src/padPicture.ts";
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
        ms: 2500,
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
    // A pause on any other button is one the player won't look for.
    const pausing = (gamepad) =>
        codes({
            devices: ["desktop", "gamepad"],
            runtime: {
                input: {
                    jump: { gamepad: "button-a" },
                    pause: { keyboard: ["KeyP"], gamepad },
                },
            },
        });
    assert.deepEqual(pausing("button-select"), ["CONTROLLER_PAUSE"]);
    assert.deepEqual(pausing("button-start"), ["CONTROLLER_START"]);
    // On the keyboard alone it is right, and no button is suggested.
    assert.deepEqual(pausing(undefined), []);
    assert.deepEqual(
        suggestControls({ pause: { keyboard: ["KeyP"] } }, "sports"),
        []
    );
});

test("stick up looks up, straight pushes stay straight, and it can be inverted", () => {
    const up = lookStick({ x: 0, y: 1 });
    assert.deepEqual(up, { x: 0, y: 1 });
    // A sideways push that strays a little doesn't tilt the view.
    assert.equal(lookStick({ x: 0.9, y: 0.14 }).y, 0);
    // A diagonal is as strong as the push, and small pushes are gentle.
    const diagonal = lookStick({ x: 0.7071, y: 0.7071 });
    assert.ok(Math.abs(Math.hypot(diagonal.x, diagonal.y) - 1) < 0.01);
    assert.ok(lookStick({ x: 0.3, y: 0 }).x < 0.2);
    setLookInverted(true);
    assert.equal(lookStick({ x: 0, y: 1 }).y, -1);
    setLookInverted(false);
    assert.deepEqual(lookStick({ x: NaN, y: undefined }), { x: 0, y: 0 });
});

test("the page has d-pad down unless an action needs the d-pad", () => {
    const walk = { up: { gamepad: ["left-stick-up", "dpad-up"] } };
    assert.equal(dpadSpare(walk), true);
    assert.equal(gamepadMap(walk, true)[0].sources.length, 1);
    assert.equal(gamepadMap(walk)[0].sources.length, 2);
    assert.equal(dpadSpare({ ...walk, item: { gamepad: "dpad-down" } }), false);
    // Lanes tapped on the d-pad keep it, whatever else plays them.
    assert.equal(
        dpadSpare({ lane: { gamepad: ["dpad-down", "left-bumper"] } }),
        false
    );
    // The other directions are the game's to use beside the page's down.
    const next = { ...walk, next: { gamepad: "dpad-right" } };
    assert.equal(dpadSpare(next), true);
    assert.deepEqual(
        gamepadMap(next, true).map((one) => [one.action, one.sources.length]),
        [
            ["up", 1],
            ["next", 1],
        ]
    );
    assert.equal(dpadSpare({}), true);
});

test("a button is drawn as it looks on the pad in hand", () => {
    assert.match(padGlyph("button-a", "playstation"), /aria-label="Cross"/);
    assert.match(padGlyph("button-a", "xbox"), />A<\/text>/);
    assert.match(padGlyph("right-trigger", "playstation"), />R2</);
    for (const name of [...PAD_BUTTONS, "left-stick", "right-stick", "dpad"])
        assert.match(padGlyph(name, "generic"), /^<svg .*<\/svg>$/, name);
    assert.ok(!padGlyph('x"><b>', "xbox").includes("<b>"));
});

test("advice: keys written into the interface, unknown actions, a raw look stick", () => {
    const input = {
        restart: { keyboard: ["KeyE"], gamepad: "button-x" },
        lookY: { gamepad: "right-stick-y" },
    };
    const codes = (text, bindings = input) =>
        scanControls([{ path: "src/ui.html", text }], bindings).map(
            (one) => one.code
        );
    assert.deepEqual(codes("<button><kbd>E</kbd>Again</button>"), [
        "UI_KEY_FIXED",
    ]);
    assert.deepEqual(codes('say("Press E to try again")'), ["UI_KEY_FIXED"]);
    assert.deepEqual(codes('say("Press Start when ready, press on")'), []);
    assert.deepEqual(
        codes('<button data-control="restart">Again</button>'),
        []
    );
    assert.deepEqual(codes('<button data-control="agian">Again</button>'), [
        "UI_CONTROL_UNKNOWN",
    ]);
    assert.deepEqual(codes("pitch -= input.lookY * dt"), ["CONTROLLER_LOOK"]);
    assert.deepEqual(
        codes("const look = lookStick({ x: input.lookX, y: input.lookY });"),
        []
    );
    // A game with no controller support hears CONTROLLER_MISSING instead.
    assert.deepEqual(codes("<kbd>E</kbd>", { a: { keyboard: ["KeyE"] } }), []);
});

test("a hold takes its whole second, in one go, once", () => {
    const hold = createHold();
    assert.equal(hold.step(true, 0).progress, 0);
    assert.equal(hold.step(true, 500).progress, 0.5);
    // Let go early: nothing happens, and it starts from nothing.
    assert.deepEqual(hold.step(false, 600), {
        progress: 0,
        done: false,
        held: false,
        short: true,
    });
    hold.step(true, 700);
    assert.equal(hold.step(true, 1600).done, false);
    assert.equal(hold.step(true, 1700).done, true);
    const after = hold.step(true, 3000);
    assert.ok(after.held && !after.done);
    assert.equal(hold.step(false, 3100).short, false);
    // A press that belonged to a menu never turns into a hold.
    hold.step(true, 4000, 1000, true);
    assert.equal(hold.step(true, 6000).done, false);
    hold.step(false, 6100);
    // With no length it is a plain press.
    assert.equal(hold.step(true, 7000, 0).done, true);
    // Carried on into a longer hold, it stays spent.
    assert.equal(hold.step(true, 9000, 1000).done, false);
});

test("game.json's hold, and a game changing it for a while", () => {
    assert.equal(holdOf("back", { hold: true }), HOLD_MS);
    assert.equal(holdOf("back", { hold: 700 }), 700);
    assert.equal(holdOf("back", {}), 0);
    setHold("back", 0);
    assert.equal(holdOf("back", { hold: true }), 0);
    setHold("back");
    assert.equal(holdOf("back", { hold: true }), HOLD_MS);
    assert.match(
        holdGlyph("button-b", "back", "playstation"),
        /data-hold="back"/
    );
    assert.match(
        holdGlyph("right-trigger", "back", "xbox"),
        /<rect[^>]*oncyber-hold/
    );
    assert.ok(!holdGlyph("button-b", '"><b>', "xbox").includes("<b>"));
});

test("a button that leaves is suggested with a hold, and advised without one", () => {
    const [leave] = suggestControls({ leave: { keyboard: ["KeyE"] } }, null);
    assert.equal(leave.hold, HOLD_MS);
    const codes = (input) =>
        describeDevices({ devices: ["desktop", "gamepad"], runtime: { input } })
            .findings.map((one) => one.code)
            .filter((code) => code === "CONTROLLER_LEAVE");
    const gamepad = "button-b";
    assert.deepEqual(codes({ exitRide: { gamepad } }), ["CONTROLLER_LEAVE"]);
    assert.deepEqual(codes({ leave: { gamepad, hold: 1000 } }), []);
    assert.deepEqual(codes({ leaves: { gamepad }, back: { gamepad } }), []);
});

const JOY_CONS = "Joy-Con L+R (STANDARD GAMEPAD Vendor: 057e Product: 200e)";

test("Joy-Cons are known, joined or one alone", () => {
    assert.equal(padFamily(JOY_CONS), "joy-con");
    assert.equal(
        padFamily("Joy-Con (L) (STANDARD GAMEPAD Vendor: 057e Product: 2006)"),
        "joy-con-left"
    );
    assert.equal(padFamily("57e-2007-Joy-Con (R)"), "joy-con-right");
    assert.equal(padFamily("Joy-Con (L/R) Extended Gamepad"), "joy-con");
    assert.equal(
        padFamily(
            "Pro Controller (STANDARD GAMEPAD Vendor: 057e Product: 2009)"
        ),
        "switch"
    );
});

test("A confirms on a Nintendo pad, and rumble still reaches it", () => {
    const actuator = { playEffect() {} };
    // The browser's first button is the bottom one, B.
    const raw = pad(["button-a"], undefined, {
        id: JOY_CONS,
        index: 2,
        vibrationActuator: actuator,
    });
    const reading = readPadState(nintendoButtons(raw));
    assert.equal(reading.family, "joy-con");
    assert.equal(reading.buttons["button-a"].pressed, false);
    assert.equal(reading.buttons["button-b"].pressed, true);
    assert.equal(buttonLabel("button-b", "joy-con"), "B");
    assert.equal(buttonLabel("button-a", "joy-con"), "A");
    assert.equal(nintendoButtons(raw).vibrationActuator, actuator);
    assert.equal(nintendoButtons(raw).index, 2);
    // Everyone else's stay as they are.
    const other = pad(["button-a"]);
    assert.equal(nintendoButtons(other), other);
    Object.defineProperty(globalThis.navigator, "getGamepads", {
        configurable: true,
        value: () => [raw, null],
    });
    assert.equal(connectedPads()[0].buttons[1].pressed, true);
    delete globalThis.navigator.getGamepads;
});

test("every Nintendo pad has its picture, with each button once", () => {
    for (const family of ["joy-con", "switch"]) {
        const drawn = [
            ...padPicture(family).matchAll(/data-pad-button="([^"]+)"/g),
        ].map((one) => one[1]);
        assert.deepEqual(drawn.sort(), [...PAD_BUTTONS].sort(), family);
    }
    for (const family of ["joy-con-left", "joy-con-right"]) {
        const drawn = [
            ...padPicture(family).matchAll(/data-pad-button="([^"]+)"/g),
        ].map((one) => one[1]);
        assert.equal(new Set(drawn).size, drawn.length, family);
        for (const name of ["button-a", "left-bumper", "button-start"])
            assert.ok(drawn.includes(name), `${family} ${name}`);
        // Which of the four, not a letter on its side.
        assert.match(padGlyph("button-a", family), /cx="19" cy="12"[^>]*fill/);
    }
    assert.match(padGlyph("button-start", "joy-con"), />\+</);
});

test("motion is asked for, made safe, and forgotten when it stops", () => {
    assert.deepEqual(readPadMotion({ right: "x", left: null }), {});
    const hand = readPadMotion({
        right: { turn: { x: 900, y: NaN }, tilt: {}, swing: -3 },
    }).right;
    assert.deepEqual(hand, {
        turn: { x: 40, y: 0 },
        tilt: { x: 0, y: 0 },
        swing: 0,
    });
    const sent = [];
    let hear;
    const parent = { postMessage: (message) => sent.push(message) };
    const win = {
        parent,
        addEventListener: (_, listener) => (hear = listener),
        removeEventListener: () => (hear = undefined),
    };
    const motion = watchPadMotion(win);
    assert.equal(sent[0].on, true);
    assert.deepEqual(motion.read(), {});
    const data = {
        type: sent[0].type,
        right: { turn: { x: 1, y: 2 }, tilt: { x: 0, y: 0 }, swing: 0 },
    };
    hear({ source: {}, data });
    assert.deepEqual(motion.read(), {}, "only its own page is heard");
    hear({ source: parent, data });
    assert.equal(motion.read().right.turn.y, 2);
    motion.stop();
    assert.equal(sent.at(-1).on, false);
    assert.deepEqual(motion.read(), {});
    assert.equal(hear, undefined);
    // Outside a page there is nobody to ask.
    const alone = { addEventListener() {} };
    alone.parent = alone;
    assert.deepEqual(watchPadMotion(alone).read(), {});
});

test("a key press that a controller's press became is still the controller", () => {
    const page = new EventTarget();
    globalThis.window = page;
    const button = { pressed: true, value: 1 };
    const pad = { id: "", index: 0, connected: true, buttons: [button] };
    Object.defineProperty(globalThis.navigator, "getGamepads", {
        configurable: true,
        value: () => [{ ...pad, axes: [] }],
    });
    try {
        lastDevice();
        const press = () => page.dispatchEvent(new Event("pointerdown"));
        const key = () => page.dispatchEvent(new Event("keydown"));
        press();
        key();
        assert.equal(
            lastDevice(),
            "mouse",
            "no keyboard while a button is down"
        );
        button.pressed = false;
        button.value = 0;
        key();
        assert.equal(lastDevice(), "keyboard");
        page.dispatchEvent(new Event("click"));
        assert.equal(lastDevice(), "keyboard", "a key can activate a menu");
        page.dispatchEvent(
            Object.assign(new Event("click"), { pointerType: "touch" })
        );
        assert.equal(
            lastDevice(),
            "touch",
            "a tap can reach the game without pointerdown after using the pad"
        );
    } finally {
        delete globalThis.window;
        delete globalThis.navigator.getGamepads;
    }
});
