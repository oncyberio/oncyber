import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { describeDevices } from "../../games/runtime/src/devices.ts";
import {
    deviceResults,
    graphicsRecovery,
    gamepadScenario,
    phoneFrameScale,
    touchAdvice,
    touchGeometry,
} from "./devices.mjs";

const passed = () => ({ status: "passed", findings: [] });
const failed = (code) => ({
    status: "failed",
    findings: [{ code, message: "the action did not reach the game" }],
});
const jump = { jump: { gamepad: "button-a", touch: "button" } };
const press = { type: "action", action: "jump" };
const release = { ...press, value: 0 };
const log = { jump: { device: "gamepad", value: 0, count: 2 } };

test("device loss is advisory and an older build is never interrupted", async () => {
    const skipped = await graphicsRecovery({ evaluate: async () => null });
    assert.equal(skipped.status, "skipped");
    const check = await graphicsRecovery({
        evaluate: async () => ({ count: 0, api: "webgpu" }),
        waitForFunction: async () => {
            throw new Error("No more frames");
        },
    });
    assert.equal(check.status, "failed");
    const issue = { code: "GRAPHICS_RECOVERY", message: check.message };
    const result = deviceResults(
        describeDevices({ devices: ["phone"], runtime: { input: jump } }),
        { phone: { ...passed(), advice: [issue] } }
    );
    assert.deepEqual(result.blocking, []);
    assert.deepEqual(result.warnings, [issue]);
});

test("correct only an iframe sized twice by the emulated device scale", () => {
    const phone = { width: 412, height: 839 };
    const frame = { width: 157, height: 320, dpr: 2.625 };
    assert.equal(phoneFrameScale(phone, frame), 2.625);
    assert.equal(phoneFrameScale(phone, { ...phone, dpr: 2.625 }), 1);
    assert.equal(phoneFrameScale(phone, { ...frame, height: 839 }), 1);
});

test("a valid gamepad binding does not excuse another unknown one", () => {
    const described = describeDevices({
        devices: ["gamepad"],
        runtime: { input: { ...jump, use: { gamepad: "button-z" } } },
    });
    const { blocking } = deviceResults(described, { gamepad: passed() });
    assert.match(blocking[0].message, /GAMEPAD_BINDING_UNKNOWN/);
});

test("a passive or release-only scenario never demonstrates gamepad support", () => {
    for (const steps of [[{ type: "assert" }], [release]]) {
        const findings = gamepadScenario(steps, new Set(["jump"]), log);
        assert.equal(findings[0].code, "GAMEPAD_NO_ACTION");
    }
});

test("each nonzero action must drive the pad and reach the gamepad controls", () => {
    const steps = [press, release];
    const pressed = new Set(["jump"]);
    for (const findings of [
        gamepadScenario(steps, new Set(), log),
        gamepadScenario(steps, pressed, undefined),
        gamepadScenario(steps, pressed, {
            jump: { device: "touch", count: 2 },
        }),
        gamepadScenario(steps, pressed, {
            jump: { device: "gamepad", count: 0 },
        }),
    ]) {
        assert.equal(findings[0].code, "GAMEPAD_INPUT_MISSING");
        assert.match(findings[0].message, /jump/);
    }
    assert.deepEqual(gamepadScenario(steps, pressed, log), []);

    const axis = { type: "action", action: "lookX", value: -0.5 };
    const missing = gamepadScenario([...steps, axis], pressed, log);
    assert.match(missing[0].message, /lookX/);
    assert.doesNotMatch(missing[0].message, /jump/);
    pressed.add("lookX");
    assert.deepEqual(
        gamepadScenario([...steps, axis], pressed, {
            ...log,
            lookX: { device: "gamepad", value: -0.5, count: 1 },
        }),
        []
    );
});

test("both claimed profiles must pass their browser visits", () => {
    const described = describeDevices(
        { devices: ["phone", "gamepad"], runtime: { input: jump } },
        ["jump"]
    );
    const result = deviceResults(described, {
        phone: failed("CONTROL_DEAD"),
        gamepad: failed("PROFILE_CRASHED"),
    });
    assert.deepEqual(
        result.blocking.map((f) => f.code),
        ["PHONE_FAILED", "GAMEPAD_FAILED"]
    );
    assert.match(result.blocking[1].message, /PROFILE_CRASHED/);
});

test("a claimed controller needs a valid binding even on a passive visit", () => {
    for (const input of [{}, { jump: { gamepad: "button-z" } }]) {
        const described = describeDevices({
            devices: ["gamepad"],
            runtime: { input },
        });
        const result = deviceResults(described, {
            phone: passed(),
            gamepad: passed(),
        });
        assert.equal(result.report.profiles.gamepad.status, "failed");
        assert.equal(result.blocking[0].code, "GAMEPAD_FAILED");
        assert.match(result.blocking[0].message, /NO_GAMEPAD_BINDINGS/);
    }
});

test("skipping a claimed gamepad visit cannot qualify a release", () => {
    const described = describeDevices({
        devices: ["desktop", "gamepad"],
        runtime: { input: jump },
    });
    const { blocking } = deviceResults(described, { phone: passed() });
    assert.equal(blocking[0].code, "GAMEPAD_FAILED");
    assert.match(blocking[0].message, /no report/);
});

test("a successful browser report cannot hide a missing scenario binding", () => {
    const input = { ...jump, interact: { keyboard: ["KeyE"] } };
    const described = describeDevices(
        { devices: ["gamepad"], runtime: { input } },
        ["jump", "interact"]
    );
    const result = deviceResults(described, {
        phone: passed(),
        gamepad: passed(),
    });
    assert.match(
        result.blocking[0].message,
        /GAMEPAD_ACTIONS_UNREACHABLE.*interact/
    );
});

test("unclaimed profiles are advice even when bindings or visits fail", () => {
    const described = describeDevices({
        devices: ["desktop"],
        runtime: { input: { ...jump, use: { gamepad: "button-z" } } },
    });
    const result = deviceResults(described, {
        phone: failed("NO_TOUCH_CONTROLS"),
        gamepad: failed("CONTROL_DEAD"),
    });
    assert.deepEqual(result.blocking, []);
    assert.equal(result.report.profiles.gamepad.claimed, false);
    assert.equal(result.report.notes[0].code, "GAMEPAD_BINDING_UNKNOWN");
    assert.match(result.lines.join("\n"), /gamepad\s+failed \(not claimed/);
    assert.deepEqual(
        deviceResults(described, { phone: passed() }).blocking,
        []
    );
});

/** What the check reads in the game's frame on a phone, 412 x 839 px. */
const seen = (boxes, { hud = [], width = 412, height = 839 } = {}) => {
    const box = ([x, y, size, round = true]) => ({
        x,
        y,
        width: size,
        height: size,
        shown: true,
        round,
    });
    const { stick, ...buttons } = boxes;
    return {
        viewport: { width, height },
        stickZone: stick ? { ...box(stick), round: false } : null,
        stickBase: stick ? box(stick) : null,
        hud: hud.map(([name, x, y, w, h]) => ({
            name,
            box: { x, y, width: w, height: h, shown: true, round: false },
        })),
        buttons: Object.entries(buttons).map(([action, one]) => ({
            action,
            box: box(one),
        })),
    };
};
const codes = (list) => list.map((f) => f.code);

test("round buttons in an arc may come closer than their squares do", () => {
    // Across the corner of a big one: 7 by 9 px of their squares, not of them.
    const arc = { shoot: [320, 745, 82], through: [264, 688, 64] };
    assert.deepEqual(touchGeometry(seen(arc)), []);
    const square = { shoot: [320, 745, 82, false], through: [264, 688, 64] };
    assert.deepEqual(codes(touchGeometry(seen(square))), [
        "TOUCH_CONTROLS_OVERLAP",
    ]);
    const close = { shoot: [320, 745, 82], through: [284, 708, 64] };
    assert.deepEqual(codes(touchGeometry(seen(close))), [
        "TOUCH_CONTROLS_OVERLAP",
    ]);
});

test("a jump or run button has a name and something to see, on the phone controller too", () => {
    const findings = (mark) => {
        const controls = seen({ jump: [318, 745, 72] });
        Object.assign(controls.buttons[0], { label: "Jump", mark });
        return codes(touchGeometry(controls));
    };
    const plain = { name: "Jump", drawn: true, pad: false };
    const pad = { name: "Cross, Jump", drawn: true, pad: true };
    assert.deepEqual([...findings(plain), ...findings(pad)], []);
    for (const mark of [
        { ...plain, name: "Cross, Jump" },
        { ...plain, name: null },
        { ...plain, drawn: false },
        { ...pad, name: "Cross" },
        { ...pad, drawn: false },
    ])
        assert.deepEqual(findings(mark), ["TOUCH_MOVEMENT_LABEL"]);
});

test("controls far up the screen are out of a resting thumb's reach", () => {
    const high = { stick: [22, 567, 88], go: [318, 583, 72] };
    const advice = touchAdvice(seen(high));
    assert.deepEqual(codes(advice), [
        "TOUCH_CONTROLS_HIGH",
        "TOUCH_CONTROLS_HIGH",
    ]);
    assert.match(advice[0].message, /stick is 184 px/);
    // The lowest button counts: others may stand in an arc above it.
    const low = {
        stick: [22, 729, 88],
        go: [318, 745, 72],
        up: [318, 560, 56],
    };
    assert.deepEqual(touchAdvice(seen(low)), []);
    // On its side there is less of it.
    const side = { stick: [22, 412 - 88 - 105, 88] };
    assert.deepEqual(
        codes(touchAdvice(seen(side, { width: 839, height: 412 }))),
        ["TOUCH_CONTROLS_HIGH"]
    );
});

test("a menu button belongs to its own panel, and still has to be large enough and clear other HUD", () => {
    const controls = seen(
        { interact: [150, 90, 44] },
        {
            hud: [
                ["menu", 120, 60, 180, 140],
                ["score", 140, 65, 100, 50],
            ],
        }
    );
    const button = controls.buttons[0];
    Object.assign(button, { direct: true, owner: "menu" });
    const advice = touchAdvice(controls);
    assert.deepEqual(codes(advice), ["TOUCH_CONTROLS_COVER"]);
    assert.match(advice[0].message, /"score"/);
    button.box.height = 29;
    assert.deepEqual(codes(touchGeometry(controls)), ["TOUCH_TARGET_SMALL"]);
});

test("a control on top of the game's own HUD is named", () => {
    const advice = touchAdvice(
        seen(
            { stick: [22, 729, 88], go: [318, 745, 72] },
            {
                hud: [
                    ["score", 160, 20, 90, 40],
                    ["goal", 90, 780, 240, 40],
                ],
            }
        )
    );
    assert.deepEqual(codes(advice), [
        "TOUCH_CONTROLS_COVER",
        "TOUCH_CONTROLS_COVER",
    ]);
    assert.match(advice[0].message, /stick lies on .*"goal"/);
});

test("advice about a phone warns a game that claims one, and never fails it", () => {
    const advice = [{ code: "TOUCH_CONTROLS_HIGH", message: "up there" }];
    const result = (devices) =>
        deviceResults(describeDevices({ devices, runtime: { input: jump } }), {
            phone: { ...passed(), advice },
        });
    assert.deepEqual(result(["phone"]).warnings, advice);
    assert.deepEqual(result(["phone"]).blocking, []);
    assert.deepEqual(result(["desktop"]).warnings, []);
});

for (const starter of ["empty-space", "cli/starter/experience"]) {
    test(`${starter} binds every scenario action to a controller`, () => {
        const read = (name) =>
            JSON.parse(
                readFileSync(
                    new URL(
                        `../../games/${starter}/${name}.json`,
                        import.meta.url
                    ),
                    "utf8"
                )
            );
        const { steps } = read("scenario");
        const actions = steps
            .filter((step) => step.type === "action")
            .map((step) => step.action);
        const described = describeDevices(read("game"), actions);
        assert.ok(described.declared.includes("gamepad"));
        assert.ok(
            steps.some((s) => s.type === "action" && (s.value ?? 1) !== 0)
        );
        for (const action of actions)
            assert.ok(described.gamepad.includes(action), action);
        const { blocking } = deviceResults(described, {
            phone: passed(),
            gamepad: passed(),
        });
        assert.deepEqual(blocking, []);
    });
}
